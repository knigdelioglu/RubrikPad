import type {
  Classroom,
  EvaluationSession,
  Rubric,
  RubricCriterion,
  RubricLevel,
  Student,
  StudentEvaluation,
  StudentGroup,
} from '../types.ts';
import {
  freezeRubricSnapshot,
  isScoreAssigned,
  splitTurkishFullName,
} from '../domain/rubricMigration.ts';
import {
  INFORMATIVE_BOOK_PRESENTATION_RUBRIC_ID,
  LEGACY_BOOK_PRESENTATION_RUBRIC,
  LEGACY_BOOK_PRESENTATION_RUBRIC_ID,
  LEGACY_V3_INFORMATIVE_BOOK_RUBRIC,
  LEGACY_V3_LITERARY_BOOK_RUBRIC,
  LITERARY_BOOK_PRESENTATION_RUBRIC_ID,
} from '../data/bookPresentationRubric.ts';
import type { AppDataState } from './types.ts';
import {
  hydrateEvaluationRecordAtBoundary,
  hydrateGroupRecordAtBoundary,
} from '../scoring/index.ts';

/**
 * Pure schema migration boundary converting v1/v2 records into normalized v3/v4 structures:
 * 1. Splits student fullName into firstName and lastName.
 * 2. Adds 0-point "Gözlenmedi (0)" level to legacy rubrics missing a zero level and populates maxPoints/required.
 * 3. Freezes `rubricSnapshot` on every session so later catalog edits never alter historical scores.
 * 4. Separates legacy group evaluations (`evaluatedViaGroup`) into `groupCriterionScores` and `groupNote`.
 */
export function migrateV2ToV3(raw: Partial<AppDataState>): AppDataState {
  const rawClassrooms = Array.isArray(raw.classrooms) ? raw.classrooms : [];
  const rawStudents = Array.isArray(raw.students) ? raw.students : [];
  const rawRubrics = Array.isArray(raw.rubrics) ? raw.rubrics : [];
  const rawSessions = Array.isArray(raw.sessions) ? raw.sessions : [];

  const classrooms: Classroom[] = rawClassrooms.map((c) => ({
    id: c.id,
    name: c.name,
    gradeLevel: c.gradeLevel || 'Belirtilmedi',
    subject: c.subject || 'Genel',
    academicYear: c.academicYear || '2026-2027',
  }));

  const students: Student[] = rawStudents.map((s) => {
    const split = splitTurkishFullName(s.fullName || '');
    const firstName = s.firstName?.trim() || split.firstName;
    const lastName = s.lastName?.trim() || split.lastName;
    const fullName =
      firstName && lastName
        ? `${firstName} ${lastName}`
        : s.fullName?.trim() || firstName || lastName;
    return {
      ...s,
      firstName,
      lastName,
      fullName,
      archived: Boolean(s.archived),
      auditLog: Array.isArray(s.auditLog) ? s.auditLog : [],
    };
  });

  const normalizeCriterion = (c: RubricCriterion): RubricCriterion => {
    const existingLevels: RubricLevel[] = Array.isArray(c.levels)
      ? c.levels.map((l) => ({ ...l }))
      : [];
    const hasZeroLevel = existingLevels.some((l) => l.points === 0);
    const levelsWithZero = hasZeroLevel
      ? existingLevels
      : [
          {
            level: 0,
            label: 'Gözlenmedi (0)',
            points: 0,
            description: 'Bu ölçüt için gözlemlenebilir performans sergilenmedi.',
          },
          ...existingLevels,
        ];
    levelsWithZero.sort((a, b) => a.points - b.points);

    return {
      ...c,
      maxPoints:
        typeof c.maxPoints === 'number' && c.maxPoints > 0
          ? c.maxPoints
          : c.weight,
      required: c.required !== false,
      levels: levelsWithZero,
    };
  };

  const rubrics: Rubric[] = rawRubrics.map((r) => ({
    ...r,
    version: typeof r.version === 'number' ? Math.max(r.version, 3) : 3,
    criteria: (r.criteria || []).map(normalizeCriterion),
  }));

  const rubricsById: Record<string, Rubric> = {};
  for (const r of rubrics) {
    rubricsById[r.id] = r;
  }

  const sessions: EvaluationSession[] = rawSessions.map((ses) => {
    const matchingRubric = rubricsById[ses.rubricId];
    let snapshot: Rubric | undefined;
    if (ses.rubricSnapshot && ses.rubricSnapshot.id === ses.rubricId) {
      snapshot = {
        ...ses.rubricSnapshot,
        criteria: (ses.rubricSnapshot.criteria || []).map(normalizeCriterion),
      };
    } else if (matchingRubric) {
      snapshot = freezeRubricSnapshot(matchingRubric);
    } else if (ses.rubricId === LEGACY_BOOK_PRESENTATION_RUBRIC_ID) {
      snapshot = freezeRubricSnapshot(LEGACY_BOOK_PRESENTATION_RUBRIC);
    } else if (ses.rubricId === LITERARY_BOOK_PRESENTATION_RUBRIC_ID) {
      snapshot = freezeRubricSnapshot(LEGACY_V3_LITERARY_BOOK_RUBRIC);
    } else if (ses.rubricId === INFORMATIVE_BOOK_PRESENTATION_RUBRIC_ID) {
      snapshot = freezeRubricSnapshot(LEGACY_V3_INFORMATIVE_BOOK_RUBRIC);
    }

    const classIds =
      Array.isArray(ses.classIds) && ses.classIds.length > 0
        ? ses.classIds
        : [ses.classId];

    const groups: StudentGroup[] = (ses.groups || []).map((g) =>
      hydrateGroupRecordAtBoundary({
        ...g,
        studentIds: Array.isArray(g.studentIds) ? g.studentIds : [],
        criterionScores: g.criterionScores || {},
        groupNote: g.groupNote || '',
      })
    );

    const groupByStudentId: Record<string, StudentGroup> = {};
    for (const grp of groups) {
      for (const sid of grp.studentIds) {
        groupByStudentId[sid] = grp;
      }
    }

    const migratedEvaluations: Record<string, StudentEvaluation> = {};
    for (const [stuId, rawEv] of Object.entries(ses.evaluations || {})) {
      if (!rawEv) continue;
      const memberGroup = groupByStudentId[stuId];
      const hasExplicitGroupScores =
        rawEv.groupCriterionScores &&
        Object.keys(rawEv.groupCriterionScores).length > 0;

      const nextIndividualScores = { ...(rawEv.criterionScores || {}) };
      let nextGroupScores = hasExplicitGroupScores
        ? { ...rawEv.groupCriterionScores }
        : undefined;
      let nextGroupNote = rawEv.groupNote;
      const nextGroupId = rawEv.groupId || memberGroup?.id;
      let nextActiveSource = rawEv.activeScoreSource;

      if (!hasExplicitGroupScores && (rawEv.evaluatedViaGroup || memberGroup)) {
        const grpScores = memberGroup?.criterionScores || {};
        const groupHasScored = Object.values(grpScores).some((v) =>
          isScoreAssigned(v)
        );
        if (groupHasScored) {
          nextGroupScores = { ...grpScores };
          nextGroupNote = nextGroupNote || memberGroup?.groupNote || '';
        } else if (rawEv.evaluatedViaGroup) {
          nextGroupScores = { ...(rawEv.criterionScores || {}) };
        }

        if (rawEv.evaluatedViaGroup && !nextActiveSource) {
          nextActiveSource = 'group';
        }
      }

      migratedEvaluations[stuId] = hydrateEvaluationRecordAtBoundary({
        ...rawEv,
        studentId: rawEv.studentId || stuId,
        criterionScores: nextIndividualScores,
        groupCriterionScores: nextGroupScores,
        groupNote: nextGroupNote,
        groupId: nextGroupId,
        activeScoreSource: nextActiveSource || 'individual',
        note: rawEv.note || '',
        tags: Array.isArray(rawEv.tags) ? rawEv.tags : [],
        updatedAt: rawEv.updatedAt || new Date().toISOString(),
      });
    }

    return {
      ...ses,
      classIds,
      rubricSnapshot: snapshot,
      groups,
      evaluations: migratedEvaluations,
      undoHistory: Array.isArray(ses.undoHistory) ? ses.undoHistory : [],
    };
  });

  return {
    classrooms,
    students,
    rubrics,
    sessions,
  };
}

/**
 * Normalizes and migrates loaded state so every session has a frozen rubricSnapshot
 * and every student has firstName and lastName populated.
 */
export function normalizeAndMigrateState(raw: AppDataState): AppDataState {
  return migrateV2ToV3(raw);
}

const SYNTHETIC_CLASSROOM_IDS = new Set(['cls-7a', 'cls-8b', 'cls-6c']);
const SYNTHETIC_STUDENT_IDS = new Set([
  'stu-101',
  'stu-102',
  'stu-103',
  'stu-104',
  'stu-105',
  'stu-106',
  'stu-107',
  'stu-108',
  'stu-201',
  'stu-202',
  'stu-203',
  'stu-204',
  'stu-205',
  'stu-301',
  'stu-302',
  'stu-303',
  'stu-304',
]);
const SYNTHETIC_RUBRIC_IDS = new Set([
  'rub-lab',
  'rub-pres',
  'rub-group',
  'rub-stem-8',
]);
const SYNTHETIC_SESSION_IDS = new Set([
  'ses-hist-1',
  'ses-hist-2',
  'ses-active-3',
]);

export function stripSyntheticSeedEntities(state: AppDataState): {
  cleaned: AppDataState;
  hadSynthetic: boolean;
} {
  const classrooms = (state.classrooms || []).filter(
    (c) => !SYNTHETIC_CLASSROOM_IDS.has(c.id)
  );
  const students = (state.students || []).filter(
    (s) =>
      !SYNTHETIC_STUDENT_IDS.has(s.id) &&
      !SYNTHETIC_CLASSROOM_IDS.has(s.classId)
  );
  const rubrics = (state.rubrics || []).filter(
    (r) => !SYNTHETIC_RUBRIC_IDS.has(r.id)
  );
  const sessions = (state.sessions || []).filter(
    (ses) =>
      !SYNTHETIC_SESSION_IDS.has(ses.id) &&
      !SYNTHETIC_CLASSROOM_IDS.has(ses.classId) &&
      !SYNTHETIC_RUBRIC_IDS.has(ses.rubricId)
  );

  const hadSynthetic =
    classrooms.length !== (state.classrooms || []).length ||
    students.length !== (state.students || []).length ||
    rubrics.length !== (state.rubrics || []).length ||
    sessions.length !== (state.sessions || []).length;

  return {
    cleaned: { classrooms, students, rubrics, sessions },
    hadSynthetic,
  };
}
