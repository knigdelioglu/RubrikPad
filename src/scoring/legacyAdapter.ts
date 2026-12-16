import type {
  DualEvaluationResult,
  StudentEvaluation,
  StudentGroup,
} from '../types.ts';
import type { CriterionScoreEntry, CriterionScoreSheet } from './types.ts';

/**
 * Checks whether a score value is a valid assigned number
 * (0 is valid; null/undefined/NaN/Infinity is unscored).
 */
export function isValidLegacyScoreValue(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

/**
 * Sanitizes a raw CriterionScoreSheet so only finite, non-negative entries survive.
 */
export function sanitizeScoreSheet(
  raw: CriterionScoreSheet | undefined
): CriterionScoreSheet {
  const sheet: CriterionScoreSheet = {};
  if (!raw || typeof raw !== 'object') return sheet;

  for (const [criterionId, entry] of Object.entries(raw)) {
    if (!entry || typeof entry !== 'object') continue;
    if (entry.kind === 'direct' && isValidLegacyScoreValue(entry.points)) {
      sheet[criterionId] = { kind: 'direct', points: entry.points };
    } else if (
      entry.kind === 'level' &&
      isValidLegacyScoreValue(entry.levelPoints)
    ) {
      sheet[criterionId] = { kind: 'level', levelPoints: entry.levelPoints };
    }
  }
  return sheet;
}

/**
 * Boundary adapter: hydrates a canonical CriterionScoreSheet from legacy paired maps
 * (`criterionScores` + `directCriterionScores`). Direct point overrides deterministically
 * take precedence over rubric level points.
 */
export function hydrateScoreSheetFromLegacy(
  criterionScores?: Record<string, number | null | undefined>,
  directCriterionScores?: Record<string, number | null | undefined>
): CriterionScoreSheet {
  const sheet: CriterionScoreSheet = {};

  if (criterionScores) {
    for (const [criterionId, val] of Object.entries(criterionScores)) {
      if (isValidLegacyScoreValue(val)) {
        sheet[criterionId] = { kind: 'level', levelPoints: val };
      }
    }
  }

  if (directCriterionScores) {
    for (const [criterionId, val] of Object.entries(directCriterionScores)) {
      if (isValidLegacyScoreValue(val)) {
        sheet[criterionId] = { kind: 'direct', points: val };
      }
    }
  }

  return sheet;
}

/**
 * Boundary adapter: serializes a canonical CriterionScoreSheet back into legacy paired maps
 * (`criterionScores` + `directCriterionScores`) so v1/v2/v3 backups and persistence schemas
 * remain 100% lossless and unambiguous.
 */
export function serializeScoreSheetToLegacyMaps(sheet: CriterionScoreSheet): {
  criterionScores: Record<string, number | null>;
  directCriterionScores: Record<string, number | null>;
} {
  const criterionScores: Record<string, number | null> = {};
  const directCriterionScores: Record<string, number | null> = {};

  for (const [criterionId, entry] of Object.entries(sheet)) {
    if (entry.kind === 'direct') {
      directCriterionScores[criterionId] = entry.points;
    } else {
      criterionScores[criterionId] = entry.levelPoints;
    }
  }

  return { criterionScores, directCriterionScores };
}

/**
 * Reads a student's canonical individual CriterionScoreSheet.
 * Prefers `evaluation.scoreSheet` when present; falls back to legacy paired maps for
 * historical records that predate canonical `scoreSheet`.
 */
export function readIndividualScoreSheet(
  evaluation: StudentEvaluation | undefined
): CriterionScoreSheet {
  if (!evaluation) return {};
  if (evaluation.scoreSheet) {
    return sanitizeScoreSheet(evaluation.scoreSheet);
  }
  return hydrateScoreSheetFromLegacy(
    evaluation.criterionScores,
    evaluation.directCriterionScores
  );
}

/**
 * Reads a student's canonical reflected group CriterionScoreSheet.
 * Prefers `evaluation.groupScoreSheet` when present; falls back to legacy
 * `groupCriterionScores` / `groupDirectScores`.
 */
export function readMemberGroupScoreSheet(
  evaluation: StudentEvaluation | undefined
): CriterionScoreSheet {
  if (!evaluation) return {};
  if (evaluation.groupScoreSheet) {
    return sanitizeScoreSheet(evaluation.groupScoreSheet);
  }
  return hydrateScoreSheetFromLegacy(
    evaluation.groupCriterionScores,
    evaluation.groupDirectScores
  );
}

/**
 * Reads a group's canonical CriterionScoreSheet.
 * Prefers `group.scoreSheet` when present; falls back to legacy paired maps.
 */
export function readGroupScoreSheet(
  group: StudentGroup | null | undefined
): CriterionScoreSheet {
  if (!group) return {};
  if (group.scoreSheet) {
    return sanitizeScoreSheet(group.scoreSheet);
  }
  return hydrateScoreSheetFromLegacy(
    group.criterionScores,
    group.directCriterionScores
  );
}

/**
 * Strips any stale legacy derived score cache fields from a StudentEvaluation copy.
 * Live state MUST NOT persist derived copies — all derived scores are computed on demand
 * from CriterionScoreSheet via scoringEngine.
 */
function stripDerivedEvaluationCacheFields(
  evaluation: StudentEvaluation
): StudentEvaluation {
  const next = { ...evaluation };
  delete next.bookPresentationScore;
  delete next.speakingExamScore;
  delete next.contentScoreOutOf70;
  delete next.groupBookPresentationScore;
  delete next.groupSpeakingExamScore;
  delete next.groupContentScoreOutOf70;
  return next;
}

/**
 * Strips any stale legacy derived score cache fields from a StudentGroup copy.
 */
function stripDerivedGroupCacheFields(group: StudentGroup): StudentGroup {
  const next = { ...group };
  delete next.groupBookPresentationScore;
  delete next.groupSpeakingExamScore;
  delete next.groupContentScoreOutOf70;
  return next;
}

/**
 * Writes a canonical individual CriterionScoreSheet onto a StudentEvaluation,
 * syncing legacy paired maps strictly at this boundary adapter and ensuring zero
 * derived score copies remain in live state.
 */
export function writeIndividualScoreSheetToEvaluation(
  existing: StudentEvaluation | undefined,
  studentId: string,
  nextSheet: CriterionScoreSheet,
  options: {
    timestampIso: string;
    activeScoreSource?: 'individual' | 'group';
    preserveGroupSheet?: boolean;
  }
): StudentEvaluation {
  const cleanSheet = sanitizeScoreSheet(nextSheet);
  const { criterionScores, directCriterionScores } =
    serializeScoreSheetToLegacyMaps(cleanSheet);
  const existingGroupSheet =
    options.preserveGroupSheet === false
      ? undefined
      : existing?.groupScoreSheet
      ? sanitizeScoreSheet(existing.groupScoreSheet)
      : existing?.groupCriterionScores || existing?.groupDirectScores
      ? readMemberGroupScoreSheet(existing)
      : undefined;

  const base: StudentEvaluation = {
    ...(existing ? stripDerivedEvaluationCacheFields(existing) : {}),
    studentId,
    scoreSheet: cleanSheet,
    ...(existingGroupSheet ? { groupScoreSheet: existingGroupSheet } : {}),
    criterionScores,
    directCriterionScores,
    activeScoreSource: options.activeScoreSource ?? 'individual',
    note: existing?.note || '',
    tags: existing?.tags || [],
    updatedAt: options.timestampIso,
    evaluatedViaGroup: existing?.evaluatedViaGroup,
  };

  if (options.preserveGroupSheet === false) {
    delete base.groupScoreSheet;
    delete base.groupCriterionScores;
    delete base.groupDirectScores;
  }

  return base;
}

/**
 * Writes a canonical CriterionScoreSheet onto a StudentGroup,
 * syncing legacy paired maps strictly at this boundary and removing derived score copies.
 */
export function writeScoreSheetToGroup(
  group: StudentGroup,
  nextSheet: CriterionScoreSheet,
  extra?: Partial<Pick<StudentGroup, 'groupNote' | 'lastAppliedAt' | 'classId' | 'studentIds' | 'name'>>
): StudentGroup {
  const cleanSheet = sanitizeScoreSheet(nextSheet);
  const { criterionScores, directCriterionScores } =
    serializeScoreSheetToLegacyMaps(cleanSheet);

  return {
    ...stripDerivedGroupCacheFields(group),
    ...(extra || {}),
    scoreSheet: cleanSheet,
    criterionScores,
    directCriterionScores:
      Object.keys(directCriterionScores).length > 0
        ? directCriterionScores
        : undefined,
  };
}

/**
 * Writes a group's canonical CriterionScoreSheet onto a member StudentEvaluation's
 * `groupScoreSheet`, preserving the member's individual `scoreSheet` untouched and
 * storing zero derived score copies.
 */
export function writeGroupScoreSheetToMemberEvaluation(
  existing: StudentEvaluation | undefined,
  studentId: string,
  group: StudentGroup,
  groupSheet: CriterionScoreSheet,
  options: {
    timestampIso: string;
    activeScoreSource?: 'individual' | 'group';
  }
): StudentEvaluation {
  const preservedIndividualSheet = readIndividualScoreSheet(existing);
  const {
    criterionScores: preservedIndividualScores,
    directCriterionScores: preservedIndividualDirect,
  } = serializeScoreSheetToLegacyMaps(preservedIndividualSheet);

  const cleanGroupSheet = sanitizeScoreSheet(groupSheet);
  const {
    criterionScores: nextGroupScores,
    directCriterionScores: nextGroupDirect,
  } = serializeScoreSheetToLegacyMaps(cleanGroupSheet);

  const existingNote = existing?.note ? existing.note.trim() : '';
  const groupNoteClean = group.groupNote ? group.groupNote.trim() : '';

  const existingTags = existing?.tags || [];
  const nextTags = existingTags.includes('Grup Çalışması')
    ? existingTags
    : [...existingTags, 'Grup Çalışması'];

  return {
    ...(existing ? stripDerivedEvaluationCacheFields(existing) : {}),
    studentId,
    scoreSheet: preservedIndividualSheet,
    groupScoreSheet: cleanGroupSheet,
    criterionScores: preservedIndividualScores,
    directCriterionScores:
      Object.keys(preservedIndividualDirect).length > 0
        ? preservedIndividualDirect
        : undefined,
    groupCriterionScores: nextGroupScores,
    groupDirectScores:
      Object.keys(nextGroupDirect).length > 0 ? nextGroupDirect : undefined,
    groupNote: groupNoteClean,
    groupId: group.id,
    activeScoreSource: options.activeScoreSource ?? 'group',
    note: existingNote,
    tags: nextTags,
    updatedAt: options.timestampIso,
    evaluatedViaGroup: group.name,
  };
}

/**
 * Clears reflected group scores on a StudentEvaluation while preserving 100% of
 * their canonical individual `scoreSheet` and individual observation note.
 */
export function clearGroupScoreSheetOnMemberEvaluation(
  existing: StudentEvaluation,
  assignedGroupId: string | undefined,
  timestampIso: string
): StudentEvaluation {
  const preservedIndividualSheet = readIndividualScoreSheet(existing);
  const { criterionScores, directCriterionScores } =
    serializeScoreSheetToLegacyMaps(preservedIndividualSheet);

  const cleaned = stripDerivedEvaluationCacheFields(existing);
  return {
    ...cleaned,
    scoreSheet: preservedIndividualSheet,
    groupScoreSheet: {},
    criterionScores,
    directCriterionScores:
      Object.keys(directCriterionScores).length > 0
        ? directCriterionScores
        : undefined,
    groupCriterionScores: {},
    groupDirectScores: undefined,
    groupNote: '',
    groupId: assignedGroupId,
    evaluatedViaGroup: undefined,
    activeScoreSource: 'individual',
    tags: (existing.tags || []).filter((t) => t !== 'Grup Çalışması'),
    updatedAt: timestampIso,
  };
}

/**
 * Resets a student's canonical individual & group score sheets cleanly (used by reset action).
 */
export function resetEvaluationScoreSheets(
  existing: StudentEvaluation,
  studentId: string,
  timestampIso: string
): StudentEvaluation {
  const cleaned = stripDerivedEvaluationCacheFields(existing);
  return {
    ...cleaned,
    studentId,
    scoreSheet: {},
    groupScoreSheet: undefined,
    criterionScores: {},
    directCriterionScores: {},
    groupCriterionScores: undefined,
    groupDirectScores: undefined,
    activeScoreSource: 'individual',
    updatedAt: timestampIso,
  };
}

/**
 * Normalizes a StudentEvaluation at the persistence/migration boundary so canonical
 * `scoreSheet` / `groupScoreSheet` are hydrated without mutating legacy backup fields.
 */
export function hydrateEvaluationRecordAtBoundary(
  evaluation: StudentEvaluation
): StudentEvaluation {
  const individualSheet = readIndividualScoreSheet(evaluation);
  const groupSheet = readMemberGroupScoreSheet(evaluation);
  const hasGroup = Object.keys(groupSheet).length > 0;
  return {
    ...evaluation,
    scoreSheet: individualSheet,
    ...(hasGroup ? { groupScoreSheet: groupSheet } : {}),
  };
}

/**
 * Normalizes a StudentGroup at the persistence/migration boundary so canonical
 * `scoreSheet` is hydrated without mutating legacy backup fields.
 */
export function hydrateGroupRecordAtBoundary(
  group: StudentGroup
): StudentGroup {
  return {
    ...group,
    scoreSheet: readGroupScoreSheet(group),
  };
}

/**
 * Extracts a single criterion's legacy score entry values for thin presentation adapters.
 */
export function getLegacyCriterionValuesFromSheet(
  sheet: CriterionScoreSheet,
  criterionId: string
): {
  levelPoints: number | null;
  directPoints: number | null;
  entry: CriterionScoreEntry | undefined;
} {
  const entry = sheet[criterionId];
  if (!entry) {
    return { levelPoints: null, directPoints: null, entry: undefined };
  }
  if (entry.kind === 'direct') {
    return { levelPoints: null, directPoints: entry.points, entry };
  }
  return { levelPoints: entry.levelPoints, directPoints: null, entry };
}

/**
 * @deprecated Boundary adapter projection ONLY — do NOT sync these derived values
 * into live session state. Compute derived scores on demand via `evaluateRubricSheet`.
 */
export function deriveIndividualDualCacheFields(
  dualResult: DualEvaluationResult | undefined
): Pick<
  StudentEvaluation,
  'bookPresentationScore' | 'speakingExamScore' | 'contentScoreOutOf70'
> {
  if (!dualResult) {
    return {
      bookPresentationScore: undefined,
      speakingExamScore: undefined,
      contentScoreOutOf70: undefined,
    };
  }
  return {
    bookPresentationScore: dualResult.finalBookPresentationScoreOutOf100,
    speakingExamScore: dualResult.finalSpeakingScoreOutOf100,
    contentScoreOutOf70: dualResult.finalContentScoreOutOf70,
  };
}

/**
 * @deprecated Boundary adapter projection ONLY — do NOT sync these derived values
 * into live session state. Compute derived scores on demand via `evaluateRubricSheet`.
 */
export function deriveGroupDualCacheFields(
  dualResult: DualEvaluationResult | undefined
): {
  groupBookPresentationScore: number | null | undefined;
  groupSpeakingExamScore: number | null | undefined;
  groupContentScoreOutOf70: number | null | undefined;
} {
  if (!dualResult) {
    return {
      groupBookPresentationScore: undefined,
      groupSpeakingExamScore: undefined,
      groupContentScoreOutOf70: undefined,
    };
  }
  return {
    groupBookPresentationScore: dualResult.finalBookPresentationScoreOutOf100,
    groupSpeakingExamScore: dualResult.finalSpeakingScoreOutOf100,
    groupContentScoreOutOf70: dualResult.finalContentScoreOutOf70,
  };
}
