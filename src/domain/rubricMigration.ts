import type {
  Classroom,
  DualEvaluationResult,
  EvaluationActionHistoryEntry,
  EvaluationSession,
  ParsedRosterRow,
  Rubric,
  RubricCriterion,
  RubricCriterionSection,
  Student,
  StudentAuditEntry,
  StudentEvaluation,
} from '../types.ts';
import {
  INFORMATIVE_BOOK_PRESENTATION_RUBRIC_ID,
  LEGACY_BOOK_PRESENTATION_RUBRIC,
  LEGACY_BOOK_PRESENTATION_RUBRIC_ID,
  LEGACY_V3_INFORMATIVE_BOOK_RUBRIC,
  LEGACY_V3_LITERARY_BOOK_RUBRIC,
  LITERARY_BOOK_PRESENTATION_RUBRIC_ID,
} from '../data/bookPresentationRubric.ts';
import {
  OUTPUT_ID_BOOK,
  OUTPUT_ID_SPEAKING,
  evaluateOutputCriterion,
  evaluateRubric,
  evaluateRubricSheet,
  evaluateSingleCriterionPoints,
  extractGroupScoreSheet,
  extractScoreSheet,
  extractStudentScoreSheets,
  getCriterionLevelPercentage as scoringGetCriterionLevelPercentage,
  isDualBookSpeakingRubricProfile,
  isValidScoreValue,
  resolveCriterionLevelRatio as scoringResolveCriterionLevelRatio,
  resolveCriterionSection,
  validateRubricScoringProfile,
  writeIndividualScoreSheetToEvaluation,
  writeScoreSheetToGroup,
} from '../scoring/index.ts';

export const MAX_STUDENT_AUDIT_LOG_ENTRIES = 50;
export const MAX_UNDO_HISTORY_ENTRIES = 30;
export const MAX_NOTE_LENGTH = 1000;
export const MAX_SESSION_TITLE_LENGTH = 120;

let entitySequenceCounter = 0;

/**
 * Generates a collision-proof entity ID combining timestamp, a monotonic counter,
 * and random entropy so rapid bulk operations in the same millisecond never collide.
 */
export function createUniqueEntityId(prefix: string): string {
  entitySequenceCounter = (entitySequenceCounter + 1) % 1000000;
  const randomSuffix = Math.floor(Math.random() * 46656)
    .toString(36)
    .padStart(3, '0');
  return `${prefix}-${Date.now()}-${entitySequenceCounter}-${randomSuffix}`;
}

/**
 * Prepends a new audit log entry to a student's audit history while bounding the array
 * to `maxEntries` (default 50) so local storage never bloats unboundedly.
 */
export function appendStudentAuditLog(
  existingLog: StudentAuditEntry[] | undefined,
  newEntry: StudentAuditEntry,
  maxEntries = MAX_STUDENT_AUDIT_LOG_ENTRIES
): StudentAuditEntry[] {
  const safeExisting = Array.isArray(existingLog) ? existingLog : [];
  return [newEntry, ...safeExisting].slice(0, Math.max(1, maxEntries));
}

/**
 * Sanitizes observation notes or text inputs by stripping null bytes and non-printable
 * control characters (while preserving newlines, tabs, and all Turkish characters) and capping length.
 */
export function sanitizeObservationText(
  text: string,
  maxLength = MAX_NOTE_LENGTH
): string {
  return String(text ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '')
    .slice(0, Math.max(1, maxLength));
}

/**
 * Sanitizes an arbitrary title into a safe, bounded download filename slug (preserving Turkish letters).
 */
export function sanitizeExportFilename(
  rawTitle: string,
  fallback = 'rapor'
): string {
  const cleaned = String(rawTitle ?? '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^a-z0-9ğüşıöç]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

/**
 * Checks whether a score value is a valid assigned score (0 is valid; null/undefined/NaN/Infinity is unscored).
 */
export function isScoreAssigned(val: unknown): val is number {
  return isValidScoreValue(val);
}

/**
 * Deep-clones a rubric to freeze its criteria, weights, and maxPoints inside a session.
 */
export function freezeRubricSnapshot(rubric: Rubric): Rubric {
  return JSON.parse(JSON.stringify(rubric));
}

/**
 * Detects whether a book presentation session without an explicit `rubricSnapshot`
 * was recorded using the legacy 7-criterion v3 rubric (`edebi-1..7` or `bilgi-1..7`),
 * ensuring historical v3 sessions are never retroactively recalculated under the 10-criterion v4 rubric.
 */
export function inferLegacyBookRubricSnapshotIfNeeded(
  session: EvaluationSession | null | undefined
): Rubric | null {
  if (!session) return null;
  if (session.rubricSnapshot && session.rubricSnapshot.id === session.rubricId) {
    return session.rubricSnapshot;
  }
  if (
    session.rubricId !== LITERARY_BOOK_PRESENTATION_RUBRIC_ID &&
    session.rubricId !== INFORMATIVE_BOOK_PRESENTATION_RUBRIC_ID
  ) {
    return null;
  }

  const allCriterionKeys = new Set<string>();
  let hasDualScoreFields = false;

  for (const ev of Object.values(session.evaluations || {})) {
    if (!ev) continue;
    if (
      ev.bookPresentationScore !== undefined ||
      ev.speakingExamScore !== undefined ||
      ev.contentScoreOutOf70 !== undefined ||
      ev.groupBookPresentationScore !== undefined ||
      ev.groupSpeakingExamScore !== undefined ||
      ev.groupContentScoreOutOf70 !== undefined
    ) {
      hasDualScoreFields = true;
    }
    for (const k of Object.keys(ev.scoreSheet || {})) allCriterionKeys.add(k);
    for (const k of Object.keys(ev.groupScoreSheet || {})) allCriterionKeys.add(k);
    for (const k of Object.keys(ev.criterionScores || {})) allCriterionKeys.add(k);
    for (const k of Object.keys(ev.directCriterionScores || {})) allCriterionKeys.add(k);
    for (const k of Object.keys(ev.groupCriterionScores || {})) allCriterionKeys.add(k);
    for (const k of Object.keys(ev.groupDirectScores || {})) allCriterionKeys.add(k);
  }

  for (const grp of session.groups || []) {
    if (!grp) continue;
    if (
      grp.groupBookPresentationScore !== undefined ||
      grp.groupSpeakingExamScore !== undefined ||
      grp.groupContentScoreOutOf70 !== undefined
    ) {
      hasDualScoreFields = true;
    }
    for (const k of Object.keys(grp.scoreSheet || {})) allCriterionKeys.add(k);
    for (const k of Object.keys(grp.criterionScores || {})) allCriterionKeys.add(k);
    for (const k of Object.keys(grp.directCriterionScores || {})) allCriterionKeys.add(k);
  }

  const hasV4OnlyKey = Array.from(allCriterionKeys).some(
    (k) =>
      k.includes('-konusma-') ||
      k.endsWith('-8') ||
      k.endsWith('-9') ||
      k.endsWith('-10')
  );
  if (hasV4OnlyKey || hasDualScoreFields) {
    return null;
  }

  const hasLegacyNamedV3Criteria =
    allCriterionKeys.has('edebi-5') ||
    allCriterionKeys.has('edebi-6') ||
    allCriterionKeys.has('edebi-7') ||
    allCriterionKeys.has('bilgi-5') ||
    allCriterionKeys.has('bilgi-6') ||
    allCriterionKeys.has('bilgi-7');

  const isCompletedHistoricalV3 =
    session.status === 'completed' && allCriterionKeys.size > 0;

  if (hasLegacyNamedV3Criteria || isCompletedHistoricalV3) {
    return freezeRubricSnapshot(
      session.rubricId === LITERARY_BOOK_PRESENTATION_RUBRIC_ID
        ? LEGACY_V3_LITERARY_BOOK_RUBRIC
        : LEGACY_V3_INFORMATIVE_BOOK_RUBRIC
    );
  }

  return null;
}

/**
 * Resolves the authoritative rubric for a session: prefers the frozen snapshot so
 * editing a rubric template later never alters historical session grades.
 * Returns null if the rubric does not exist (never silently falls back to an unrelated rubric).
 */
export function getEffectiveSessionRubric(
  session: EvaluationSession | null | undefined,
  rubricsById: Record<string, Rubric>
): Rubric | null {
  if (!session) return null;
  if (session.rubricSnapshot && session.rubricSnapshot.id === session.rubricId) {
    return session.rubricSnapshot;
  }
  const inferredLegacy = inferLegacyBookRubricSnapshotIfNeeded(session);
  if (inferredLegacy) {
    return inferredLegacy;
  }
  if (rubricsById[session.rubricId]) {
    return rubricsById[session.rubricId];
  }
  if (session.rubricId === LEGACY_BOOK_PRESENTATION_RUBRIC_ID) {
    return freezeRubricSnapshot(LEGACY_BOOK_PRESENTATION_RUBRIC);
  }
  return null;
}

/**
 * Checks whether a rubric uses the composite dual evaluation system.
 */
export function isDualBookSpeakingRubric(
  rubric: Rubric | null | undefined
): boolean {
  return isDualBookSpeakingRubricProfile(rubric);
}

/**
 * Resolves which section ('content' | 'speaking') a criterion belongs to in a dual rubric.
 */
export function getCriterionSection(
  criterion: RubricCriterion,
  index?: number,
  rubric?: Rubric | null
): RubricCriterionSection | null {
  return resolveCriterionSection(criterion, index, rubric);
}

/**
 * Validates a rubric before saving (P1 #1), delegating profile & weight checks
 * to the declarative `validateRubricScoringProfile`.
 */
export function validateRubric(rubric: Rubric): {
  isValid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (!rubric.title || !rubric.title.trim()) {
    errors.push('Rubrik başlığı boş bırakılamaz.');
  }

  if (!Array.isArray(rubric.criteria) || rubric.criteria.length === 0) {
    errors.push('En az bir değerlendirme ölçütü eklenmelidir.');
    return { isValid: false, errors };
  }

  rubric.criteria.forEach((crit, idx) => {
    const labelPrefix = `${idx + 1}. Ölçüt`;
    if (!crit.title || !crit.title.trim()) {
      errors.push(`${labelPrefix}: Başlık boş olamaz.`);
    }
    const weight = Number(crit.weight);
    const pts = Number(crit.maxPoints ?? crit.weight);

    if (Number.isNaN(weight) || weight <= 0) {
      errors.push(`${labelPrefix}: Ağırlık 0'dan büyük olmalıdır.`);
    }

    if (Number.isNaN(pts) || pts <= 0) {
      errors.push(`${labelPrefix}: Kriter puanı 0'dan büyük olmalıdır.`);
    }

    if (!Array.isArray(crit.levels) || crit.levels.length < 2) {
      errors.push(`${labelPrefix}: En az 2 performans düzeyi tanımlanmalıdır.`);
    } else {
      for (let i = 0; i < crit.levels.length; i++) {
        const lvl = crit.levels[i];
        if (!lvl.label || !lvl.label.trim()) {
          errors.push(`${labelPrefix} (${i + 1}. Düzey): Düzey etiketi boş olamaz.`);
        }
        if (typeof lvl.points !== 'number' || Number.isNaN(lvl.points) || lvl.points < 0) {
          errors.push(`${labelPrefix} (${i + 1}. Düzey): Puan negatif olamaz.`);
        }
        if (i > 0 && lvl.points < crit.levels[i - 1].points) {
          errors.push(
            `${labelPrefix}: Performans düzeyi puanları küçükten büyüğe sıralı olmalıdır.`
          );
        }
      }
    }
  });

  errors.push(...validateRubricScoringProfile(rubric));

  return {
    isValid: errors.length === 0,
    errors,
  };
}

/**
 * Upgrades compatible v7 book sessions to v8 while retaining every original score and an undo snapshot.
 */
export function migrateSpeakingScoringSession(
  session: EvaluationSession,
  rubricsById: Record<string, Rubric>
): EvaluationSession {
  const previous = getEffectiveSessionRubric(session, rubricsById);
  if (
    !previous ||
    ![
      LITERARY_BOOK_PRESENTATION_RUBRIC_ID,
      INFORMATIVE_BOOK_PRESENTATION_RUBRIC_ID,
    ].includes(previous.id) ||
    previous.scoringMode !== 'dual_weighted_book_and_speaking' ||
    previous.version !== 7 ||
    previous.criteria.length !== 10 ||
    !previous.criteria
      .slice(4)
      .every(
        (c, i) =>
          getCriterionSection(c, i + 4, previous) === 'speaking' &&
          (c.maxPoints ?? c.weight) === [20, 20, 20, 20, 10, 10][i]
      )
  ) {
    return session;
  }

  const rubric = { ...freezeRubricSnapshot(previous), version: 8 };
  const evaluations = Object.fromEntries(
    Object.entries(session.evaluations).map(([id, evaluation]) => {
      const { individualSheet, groupSheet } =
        extractStudentScoreSheets(evaluation);
      const nextEval = writeIndividualScoreSheetToEvaluation(
        evaluation,
        evaluation.studentId || id,
        individualSheet,
        {
          timestampIso: evaluation.updatedAt,
          activeScoreSource: evaluation.activeScoreSource,
          preserveGroupSheet: true,
        }
      );
      if (Object.keys(groupSheet).length > 0) {
        nextEval.groupScoreSheet = groupSheet;
      }
      return [id, nextEval];
    })
  );
  const groups = session.groups.map((group) =>
    writeScoreSheetToGroup(group, extractGroupScoreSheet(group))
  );
  const nextUndoEntry: EvaluationActionHistoryEntry = {
    id: createUniqueEntityId('undo'),
    timestamp: new Date().toISOString(),
    scope: 'session',
    description: 'Konuşma puanlama sistemi güncellemesi',
    previousEvaluations: JSON.parse(JSON.stringify(session.evaluations)),
    previousGroups: JSON.parse(JSON.stringify(session.groups)),
    previousRubricId: session.rubricId,
    previousRubricSnapshot: JSON.parse(JSON.stringify(previous)),
  };
  return {
    ...session,
    rubricSnapshot: rubric,
    evaluations,
    groups,
    undoHistory: [nextUndoEntry, ...(session.undoHistory || [])].slice(
      0,
      MAX_UNDO_HISTORY_ENTRIES
    ),
  };
}

/**
 * Thin scoring convenience wrappers delegating to `src/scoring/`.
 */
export function resolveCriterionLevelRatio(
  criterion: RubricCriterion,
  selectedLevelPts: number
): number {
  return scoringResolveCriterionLevelRatio(criterion, selectedLevelPts);
}

export function getCriterionLevelPercentage(
  criterion: RubricCriterion,
  selectedLevelPts: number
): number {
  return scoringGetCriterionLevelPercentage(criterion, selectedLevelPts);
}

export function getCriterionEarnedPoints(
  criterion: RubricCriterion,
  selectedLevelPts: number | null | undefined,
  directPts?: number | null | undefined
): number | null {
  return evaluateSingleCriterionPoints(criterion, selectedLevelPts, directPts);
}

export function getWeightedDualReportCriterion(
  rubric: Rubric,
  index: number,
  report: 'book' | 'speaking',
  scores: Record<string, number | null | undefined>,
  directScores?: Record<string, number | null | undefined>
): { maximum: number; earned: number | null } | null {
  if (!isDualBookSpeakingRubric(rubric)) return null;
  const outputId = report === 'book' ? OUTPUT_ID_BOOK : OUTPUT_ID_SPEAKING;
  const sheet = extractScoreSheet(scores, directScores);
  const res = evaluateOutputCriterion(rubric, index, outputId, sheet);
  if (!res) return null;
  return { maximum: res.maximum, earned: res.earned };
}

export function calculateDualBookSpeakingScore(
  rubric: Rubric,
  criterionScores: Record<string, number | null | undefined>,
  directCriterionScores?: Record<string, number | null | undefined>
): DualEvaluationResult {
  const evaluated = evaluateRubric(rubric, criterionScores, directCriterionScores);
  if (evaluated.dualResult) {
    return evaluated.dualResult;
  }
  return {
    isDualRubric: true,
    contentEarnedPoints: 0,
    contentScoreOutOf70: 0,
    contentMaxPoints: 70,
    contentCompletedCount: 0,
    completedContentCount: 0,
    contentTotalCount: 0,
    totalContentCount: 0,
    isContentComplete: false,
    finalContentScoreOutOf70: null,
    speakingEarnedPoints: 0,
    speakingScoreOutOf100: 0,
    speakingMaxPoints: 100,
    speakingCompletedCount: 0,
    completedSpeakingCount: 0,
    speakingTotalCount: 0,
    totalSpeakingCount: 0,
    isSpeakingComplete: false,
    finalSpeakingScoreOutOf100: null,
    provisionalSpeakingScoreOutOf100: 0,
    speakingPerformanceLabel: 'Değerlendirilmedi',
    speakingContributionOutOf30: 0,
    isBookPresentationComplete: false,
    finalBookPresentationScoreOutOf100: null,
    provisionalBookPresentationScoreOutOf100: 0,
    bookPresentationPerformanceLabel: 'Değerlendirilmedi',
  };
}

export function calculateWeightedScore(
  rubric: Rubric,
  criterionScores: Record<string, number | null | undefined>,
  directCriterionScores?: Record<string, number | null | undefined>
): {
  scoreOutOf100: number;
  finalScoreOutOf100: number | null;
  provisionalScoreOutOf100: number;
  rawPoints: number;
  maxRawPoints: number;
  completedCriteriaCount: number;
  totalCriteriaCount: number;
  isComplete: boolean;
  performanceBand:
    | 'Ornek'
    | 'Yetkin'
    | 'Gelismekte'
    | 'DestekGerekli'
    | 'Kismi'
    | 'Baslanmadi';
  performanceLabel: string;
  dualResult?: DualEvaluationResult;
} {
  const res = evaluateRubric(rubric, criterionScores, directCriterionScores);
  return {
    scoreOutOf100: res.scoreOutOf100,
    finalScoreOutOf100: res.finalScoreOutOf100,
    provisionalScoreOutOf100: res.provisionalScoreOutOf100,
    rawPoints: res.rawPoints,
    maxRawPoints: res.maxRawPoints,
    completedCriteriaCount: res.completedCriteriaCount,
    totalCriteriaCount: res.totalCriteriaCount,
    isComplete: res.isComplete,
    performanceBand: res.performanceBand,
    performanceLabel: res.performanceLabel,
    ...(res.dualResult ? { dualResult: res.dualResult } : {}),
  };
}

export function getStudentEvaluationBreakdown(
  rubric: Rubric,
  evaluation: StudentEvaluation | undefined
) {
  const { individualSheet, groupSheet } = extractStudentScoreSheets(evaluation);
  const individualRes = evaluateRubricSheet(rubric, individualSheet);
  const groupRes = evaluateRubricSheet(rubric, groupSheet);

  const individualCalc = {
    scoreOutOf100: individualRes.scoreOutOf100,
    finalScoreOutOf100: individualRes.finalScoreOutOf100,
    provisionalScoreOutOf100: individualRes.provisionalScoreOutOf100,
    rawPoints: individualRes.rawPoints,
    maxRawPoints: individualRes.maxRawPoints,
    completedCriteriaCount: individualRes.completedCriteriaCount,
    totalCriteriaCount: individualRes.totalCriteriaCount,
    isComplete: individualRes.isComplete,
    performanceBand: individualRes.performanceBand,
    performanceLabel: individualRes.performanceLabel,
    outputs: individualRes.outputs,
    ...(individualRes.dualResult ? { dualResult: individualRes.dualResult } : {}),
  };

  const groupCalc = {
    scoreOutOf100: groupRes.scoreOutOf100,
    finalScoreOutOf100: groupRes.finalScoreOutOf100,
    provisionalScoreOutOf100: groupRes.provisionalScoreOutOf100,
    rawPoints: groupRes.rawPoints,
    maxRawPoints: groupRes.maxRawPoints,
    completedCriteriaCount: groupRes.completedCriteriaCount,
    totalCriteriaCount: groupRes.totalCriteriaCount,
    isComplete: groupRes.isComplete,
    performanceBand: groupRes.performanceBand,
    performanceLabel: groupRes.performanceLabel,
    outputs: groupRes.outputs,
    ...(groupRes.dualResult ? { dualResult: groupRes.dualResult } : {}),
  };

  const preferGroup =
    evaluation?.activeScoreSource === 'group' ||
    (individualCalc.completedCriteriaCount === 0 &&
      groupCalc.completedCriteriaCount > 0);

  const effectiveCalc = preferGroup ? groupCalc : individualCalc;

  return {
    individualCalc,
    groupCalc,
    effectiveCalc,
    activeSource: preferGroup ? ('group' as const) : ('individual' as const),
  };
}

/**
 * Splits a full Turkish name into firstName (given names) and lastName (family surname).
 */
export function splitTurkishFullName(rawFullName: string): {
  firstName: string;
  lastName: string;
  fullName: string;
} {
  const cleaned = rawFullName.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { firstName: '', lastName: '', fullName: '' };
  }
  const parts = cleaned.split(' ');
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '', fullName: parts[0] };
  }
  const lastName = parts[parts.length - 1];
  const firstName = parts.slice(0, -1).join(' ');
  return {
    firstName,
    lastName,
    fullName: `${firstName} ${lastName}`,
  };
}

function stripTrailingRosterGenderAndStatusTokens(rawName: string): string {
  const words = rawName
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

  const isTrailingMetaWord = (w: string): boolean => {
    const cleaned = w.replace(/^[(\[]+|[.):,\-\]]+$/g, '').trim();
    if (!cleaned) return true;
    const norm = cleaned
      .toLocaleUpperCase('tr-TR')
      .replace(/İ/g, 'I')
      .replace(/İ/g, 'I')
      .replace(/Ş/g, 'S')
      .replace(/Ç/g, 'C')
      .replace(/Ğ/g, 'G')
      .replace(/Ö/g, 'O')
      .replace(/Ü/g, 'U');
    return (
      norm === 'K' ||
      norm === 'E' ||
      norm === 'KIZ' ||
      norm === 'ERKEK' ||
      norm === 'KADIN' ||
      norm === 'BAY' ||
      norm === 'BAYAN' ||
      norm === 'YAT' ||
      norm === 'YATILI' ||
      norm === 'YATILILIK' ||
      norm === 'GUND' ||
      norm === 'GUNDUZLU' ||
      norm === 'PARALI' ||
      norm === 'PARASIZ' ||
      norm === 'PANSIYON' ||
      norm === 'PANSIYONLU' ||
      norm === 'BURSLU' ||
      norm === 'ORGUN' ||
      norm === 'KAYITLI' ||
      norm === 'DEVAMLI' ||
      norm === 'DEVAMSIZ' ||
      norm === 'MISAFIR' ||
      norm === 'NAKIL'
    );
  };

  while (words.length > 1 && isTrailingMetaWord(words[words.length - 1])) {
    words.pop();
  }

  return words.join(' ').trim();
}

/**
 * Parses OCR or raw pasted classroom roster lines into structured, validated student records.
 */
export function parseStudentRosterText(
  rawText: string,
  existingNumbers: Set<string> = new Set()
): ParsedRosterRow[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 1);

  const results: ParsedRosterRow[] = [];
  const seenInBatch = new Set<string>();

  for (const line of lines) {
    const matchSeqAndNum = line.match(
      /^(?:Sıra[:.]?\s*)?\d{1,3}(?:\s*[-–—:.\t|)]+\s*|\s+)(?:No[:.]?\s*)?(\d{1,6})(?:\s*[-–—:.\t|)]+\s*|\s+)([A-Za-zÇĞİÖŞÜçğıöşü].+)$/i
    );
    const matchWithNum = line.match(
      /^(?:No[:.]?\s*)?(\d{1,6})(?:\s*[-–—:.\t|)]+\s*|\s+)([A-Za-zÇĞİÖŞÜçğıöşü].+)$/i
    );

    let studentNumber = '';
    let rawName = '';

    if (matchSeqAndNum) {
      studentNumber = matchSeqAndNum[1].trim();
      rawName = stripTrailingRosterGenderAndStatusTokens(matchSeqAndNum[2]);
    } else if (matchWithNum) {
      studentNumber = matchWithNum[1].trim();
      rawName = stripTrailingRosterGenderAndStatusTokens(matchWithNum[2]);
    } else {
      rawName = stripTrailingRosterGenderAndStatusTokens(
        line.replace(/^[*•-]\s*/, '')
      );
    }

    const { firstName, lastName, fullName } = splitTurkishFullName(rawName);
    const validationErrors: string[] = [];

    if (!studentNumber) {
      validationErrors.push('Okul numarası eksik');
    } else if (!/^\d+$/.test(studentNumber)) {
      validationErrors.push('Okul numarası yalnızca rakam olmalıdır');
    } else if (
      existingNumbers.has(studentNumber) ||
      seenInBatch.has(studentNumber)
    ) {
      validationErrors.push('Mükerrer okul numarası');
    }

    if (!firstName || firstName.length < 2) {
      validationErrors.push('Öğrenci adı eksik');
    }
    if (!lastName || lastName.length < 2) {
      validationErrors.push('Öğrenci soyadı eksik');
    }

    if (studentNumber) {
      seenInBatch.add(studentNumber);
    }

    results.push({
      studentNumber,
      firstName,
      lastName,
      fullName,
      isValid: validationErrors.length === 0,
      validationErrors,
    });
  }

  return results;
}

/**
 * Validates adding or updating a student in a classroom (P0 #7 & P1 #4).
 */
export function validateStudentRecord(
  input: { studentNumber: string; firstName: string; lastName: string },
  classStudents: Student[],
  editingStudentId?: string
): { isValid: boolean; error?: string } {
  const num = input.studentNumber.trim();
  const first = input.firstName.trim();
  const last = input.lastName.trim();

  if (!num) {
    return { isValid: false, error: 'Okul numarası zorunludur.' };
  }
  if (!/^\d{1,8}$/.test(num)) {
    return { isValid: false, error: 'Okul numarası yalnızca rakamlardan oluşmalıdır.' };
  }
  if (first.length < 2) {
    return { isValid: false, error: 'Öğrenci adı en az 2 karakter olmalıdır.' };
  }
  if (last.length < 2) {
    return { isValid: false, error: 'Öğrenci soyadı en az 2 karakter olmalıdır.' };
  }

  const duplicate = classStudents.find(
    (s) => !s.archived && s.studentNumber === num && s.id !== editingStudentId
  );
  if (duplicate) {
    return {
      isValid: false,
      error: `#${num} okul numarası bu sınıfta zaten ${duplicate.fullName} adına kayıtlı.`,
    };
  }

  return { isValid: true };
}

/**
 * Checks whether a student has historical evaluation records or group memberships (P0 #7).
 */
export function checkStudentDeletionImpact(
  studentId: string,
  sessions: EvaluationSession[]
): {
  hasHistory: boolean;
  sessionCount: number;
  groupCount: number;
} {
  let sessionCount = 0;
  let groupCount = 0;

  for (const ses of sessions) {
    const ev = ses.evaluations[studentId];
    if (ev) {
      const { individualHasScores, groupHasScores } =
        extractStudentScoreSheets(ev);
      const hasAnyScore =
        individualHasScores ||
        groupHasScores ||
        Boolean(ev.note?.trim()) ||
        Boolean(ev.groupNote?.trim()) ||
        (Array.isArray(ev.tags) && ev.tags.length > 0);
      if (hasAnyScore) {
        sessionCount += 1;
      }
    }
    for (const grp of ses.groups) {
      if (grp.studentIds.includes(studentId)) {
        const groupHasEvaluation =
          Object.keys(extractGroupScoreSheet(grp)).length > 0 ||
          Boolean(grp.groupNote?.trim());
        if (groupHasEvaluation) {
          groupCount += 1;
        }
      }
    }
  }

  return {
    hasHistory: sessionCount > 0 || groupCount > 0,
    sessionCount,
    groupCount,
  };
}

/**
 * Checks whether a rubric is referenced in sessions and whether it can be safely deleted (P0 #7).
 */
export function checkRubricDeletionImpact(
  rubricId: string,
  allRubrics: Rubric[],
  sessions: EvaluationSession[]
): {
  canDelete: boolean;
  usedInSessionsCount: number;
  reason?: string;
} {
  if (allRubrics.length <= 1) {
    return {
      canDelete: false,
      usedInSessionsCount: 0,
      reason: 'En az bir rubrik şablonu sistemde kalmalıdır.',
    };
  }
  const usedInSessionsCount = sessions.filter((s) => s.rubricId === rubricId).length;
  return {
    canDelete: true,
    usedInSessionsCount,
  };
}

/**
 * Normalizes classroom branch inputs (e.g., "a", "11-A" -> "A") without Caps Lock.
 */
export function normalizeClassroomBranchInput(rawInput: string): string {
  return String(rawInput ?? '')
    .replace(/[^a-zA-ZÇĞİÖŞÜçğıöşü]/g, '')
    .toLocaleUpperCase('tr-TR')
    .slice(0, 10);
}

/**
 * Validates creating or updating a classroom record.
 */
export function validateClassroomRecord(
  input: {
    name: string;
    gradeLevel?: string;
    subject?: string;
    academicYear?: string;
    branchOnly?: boolean;
  },
  allClassrooms: Classroom[],
  editingClassroomId?: string
): { isValid: boolean; error?: string } {
  const trimmedName = (input.name || '').trim();
  if (trimmedName.length < 1) {
    return {
      isValid: false,
      error: 'Lütfen şube harfini girin (Örn: A, B).',
    };
  }
  if (input.branchOnly && !/^[A-ZÇĞİÖŞÜ]+$/.test(trimmedName)) {
    return {
      isValid: false,
      error: 'Şube adına yalnızca harf (A, B, C gibi) girilmelidir.',
    };
  }
  if (trimmedName.length > 80) {
    return {
      isValid: false,
      error: 'Sınıf / şube adı en fazla 80 karakter olabilir.',
    };
  }
  const normalizedTarget = trimmedName.toLocaleLowerCase('tr-TR');
  const normalizedGrade = (input.gradeLevel || '')
    .trim()
    .toLocaleLowerCase('tr-TR');
  const duplicate = allClassrooms.find((c) => {
    if (c.id === editingClassroomId) return false;
    const sameName =
      c.name.trim().toLocaleLowerCase('tr-TR') === normalizedTarget;
    if (!sameName) return false;
    if (!normalizedGrade || !c.gradeLevel) return true;
    return c.gradeLevel.trim().toLocaleLowerCase('tr-TR') === normalizedGrade;
  });
  if (duplicate) {
    return {
      isValid: false,
      error:
        duplicate.gradeLevel && input.gradeLevel
          ? `${duplicate.gradeLevel} düzeyinde "${duplicate.name}" şubesi zaten kayıtlı.`
          : `"${duplicate.name}" adında bir sınıf zaten kayıtlı.`,
    };
  }
  return { isValid: true };
}

/**
 * Checks whether a classroom has associated students or evaluation sessions before deletion.
 */
export function checkClassroomDeletionImpact(
  classroomId: string,
  allClassrooms: Classroom[],
  students: Student[],
  sessions: EvaluationSession[]
): {
  canDelete: boolean;
  studentCount: number;
  sessionCount: number;
  reason?: string;
} {
  const studentCount = students.filter((s) => s.classId === classroomId).length;
  const sessionCount = sessions.filter(
    (s) =>
      s.classId === classroomId ||
      (Array.isArray(s.classIds) && s.classIds.includes(classroomId))
  ).length;

  if (allClassrooms.length <= 1) {
    return {
      canDelete: false,
      studentCount,
      sessionCount,
      reason: 'Sistemde en az bir sınıf tanımlı kalmalıdır.',
    };
  }

  if (studentCount > 0 || sessionCount > 0) {
    return {
      canDelete: false,
      studentCount,
      sessionCount,
      reason: `Bu sınıfa bağlı ${studentCount} öğrenci ve ${sessionCount} değerlendirme oturumu bulunduğu için veri bütünlüğünü korumak amacıyla sınıf silinemez.`,
    };
  }

  return {
    canDelete: true,
    studentCount: 0,
    sessionCount: 0,
  };
}
