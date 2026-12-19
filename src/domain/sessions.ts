import type {
  Classroom,
  EvaluationActionHistoryEntry,
  EvaluationSession,
  Rubric,
  RubricCriterion,
  Student,
  StudentEvaluation,
} from '../types.ts';
import {
  applyScoreSheetEdit,
  evaluateRubricSheet,
  extractGroupScoreSheet,
  extractScoreSheet,
  extractStudentScoreSheets,
  mergeIndividualWithGroupSheet,
  writeIndividualScoreSheetToEvaluation,
  writeScoreSheetToGroup,
} from '../scoring/index.ts';
import {
  MAX_NOTE_LENGTH,
  MAX_UNDO_HISTORY_ENTRIES,
  calculateWeightedScore,
  createUniqueEntityId,
  freezeRubricSnapshot,
  getStudentEvaluationBreakdown,
  isScoreAssigned,
  sanitizeObservationText,
} from './rubricMigration.ts';

export type IndividualCriterionEditAction =
  | {
      type: 'level';
      criterionId: string;
      points: number;
    }
  | {
      type: 'direct';
      criterionId: string;
      directPoints: number | null;
    }
  | {
      type: 'clear';
      criterionId: string;
    };

/**
 * Applies a single-criterion edit (normal rubric level, precision direct integer score, or clear)
 * to a student's evaluation via canonical CriterionScoreSheet.
 */
export function applyIndividualCriterionEdit(
  rubric: Rubric,
  existing: StudentEvaluation | undefined,
  studentId: string,
  action: IndividualCriterionEditAction,
  timestampIso = new Date().toISOString()
): {
  updatedEvaluation: StudentEvaluation;
  prevCalc: ReturnType<typeof getStudentEvaluationBreakdown>['effectiveCalc'];
  newCalc: ReturnType<typeof getStudentEvaluationBreakdown>['effectiveCalc'];
  transitionedFromGroup: boolean;
} {
  const breakdown = getStudentEvaluationBreakdown(rubric, existing);
  const prevCalc = breakdown.effectiveCalc;
  const seedFromGroup = breakdown.activeSource === 'group';

  const { individualSheet, groupSheet } = extractStudentScoreSheets(existing);
  const baseSheet = seedFromGroup
    ? mergeIndividualWithGroupSheet(individualSheet, groupSheet)
    : individualSheet;

  const nextSheet = applyScoreSheetEdit(baseSheet, action);
  const nextEvalRes = evaluateRubricSheet(rubric, nextSheet);
  const newCalc = {
    scoreOutOf100: nextEvalRes.scoreOutOf100,
    finalScoreOutOf100: nextEvalRes.finalScoreOutOf100,
    provisionalScoreOutOf100: nextEvalRes.provisionalScoreOutOf100,
    rawPoints: nextEvalRes.rawPoints,
    maxRawPoints: nextEvalRes.maxRawPoints,
    completedCriteriaCount: nextEvalRes.completedCriteriaCount,
    totalCriteriaCount: nextEvalRes.totalCriteriaCount,
    isComplete: nextEvalRes.isComplete,
    performanceBand: nextEvalRes.performanceBand,
    performanceLabel: nextEvalRes.performanceLabel,
    outputs: nextEvalRes.outputs,
    ...(nextEvalRes.dualResult ? { dualResult: nextEvalRes.dualResult } : {}),
  };

  const updatedEvaluation = writeIndividualScoreSheetToEvaluation(
    existing,
    studentId,
    nextSheet,
    {
      timestampIso,
      activeScoreSource: 'individual',
    }
  );

  return {
    updatedEvaluation,
    prevCalc,
    newCalc,
    transitionedFromGroup: seedFromGroup,
  };
}

/**
 * Determines whether auto-advance to the next pending student/group should trigger:
 * Strictly triggers ONLY when transitioning from incomplete to complete.
 */
export function shouldTriggerAutoAdvance(
  wasCompleteBefore: boolean,
  isCompleteAfter: boolean,
  autoAdvanceEnabled: boolean
): boolean {
  return !wasCompleteBefore && isCompleteAfter && autoAdvanceEnabled;
}

/**
 * Applies a specific criterion score to a list of students in bulk via canonical CriterionScoreSheet.
 */
export function applyCriterionScoreToStudents(
  currentEvaluations: Record<string, StudentEvaluation>,
  studentIds: string[],
  criterionId: string,
  points: number,
  timestampIso: string,
  onlyUnscored = false,
  _rubric?: Rubric
): Record<string, StudentEvaluation> {
  const updated: Record<string, StudentEvaluation> = { ...currentEvaluations };

  for (const studentId of studentIds) {
    const existing = updated[studentId];
    const { individualSheet } = extractStudentScoreSheets(existing);
    if (onlyUnscored && individualSheet[criterionId] !== undefined) {
      continue;
    }

    const nextSheet = applyScoreSheetEdit(individualSheet, {
      type: 'level',
      criterionId,
      points,
    });

    updated[studentId] = writeIndividualScoreSheetToEvaluation(
      existing,
      studentId,
      nextSheet,
      {
        timestampIso,
        activeScoreSource: 'individual',
      }
    );
  }

  return updated;
}

export interface CriterionCombinationCandidate {
  criterionScores: Record<string, number>;
  directCriterionScores: Record<string, number>;
  finalScoreOutOf100: number;
  zeroCount: number;
  partialCount: number;
  fullCount: number;
}

export type DistributeScopeMode = 'current' | 'all' | 'unscored' | 'selected';

export const DEFAULT_DISTRIBUTE_SCOPE_MODE: DistributeScopeMode = 'current';

export interface DistributeScopeResolution {
  onlyUnscored: boolean;
  targetStudentIds?: string[];
  targetCount: number;
  validationError: string | null;
  requiresStudentPicker?: boolean;
}

export function resolveDistributeScopeTarget(params: {
  scope: DistributeScopeMode;
  currentStudentId?: string | null;
  selectedStudentIds: string[];
  classStudentsCount: number;
  pendingStudentsCount: number;
}): DistributeScopeResolution {
  const {
    scope,
    currentStudentId,
    selectedStudentIds,
    classStudentsCount,
    pendingStudentsCount,
  } = params;

  if (scope === 'current') {
    if (!currentStudentId) {
      return {
        onlyUnscored: false,
        targetCount: 0,
        validationError: 'Dağıtım yapılacak geçerli bir öğrenci seçili değil.',
      };
    }
    return {
      onlyUnscored: false,
      targetStudentIds: [currentStudentId],
      targetCount: 1,
      validationError: null,
    };
  }

  if (scope === 'selected') {
    if (selectedStudentIds.length === 0) {
      return {
        onlyUnscored: false,
        targetStudentIds: [],
        targetCount: 0,
        validationError:
          'Lütfen sınıf listesinden en az 1 öğrenci seçin (tik atın).',
        requiresStudentPicker: true,
      };
    }
    return {
      onlyUnscored: false,
      targetStudentIds: selectedStudentIds,
      targetCount: selectedStudentIds.length,
      validationError: null,
    };
  }

  const isUnscored = scope === 'unscored';
  const effectiveCount = isUnscored ? pendingStudentsCount : classStudentsCount;
  if (effectiveCount === 0) {
    return {
      onlyUnscored: isUnscored,
      targetCount: 0,
      validationError: isUnscored
        ? 'Bu şubede puanlanmamış öğrenci kalmadı.'
        : 'Bu şubede dağıtım yapılacak öğrenci bulunmuyor.',
    };
  }

  return {
    onlyUnscored: isUnscored,
    targetCount: effectiveCount,
    validationError: null,
  };
}

export interface DistributeTargetScoreOptions {
  onlyUnscored?: boolean;
  targetStudentIds?: string[];
  timestampIso?: string;
  seed?: number;
}

export interface DistributedStudentScoreResult {
  updatedEvaluations: Record<string, StudentEvaluation>;
  appliedStudentIds: string[];
  skippedStudentIds: string[];
  targetScoreOutOf100: number;
  distinctCombinationCount: number;
}

/**
 * Generates a pool of varied criterion score combinations that achieve `targetScoreOutOf100`.
 */
export function generateVariedCriterionCombinationsForTarget(
  rubric: Rubric,
  targetScoreOutOf100: number,
  maxCombinations = 48
): CriterionCombinationCandidate[] {
  const criteria = rubric.criteria || [];
  const n = criteria.length;
  if (n === 0) return [];

  const clampedTarget = Math.min(
    100,
    Math.max(0, Math.round(Number(targetScoreOutOf100) || 0))
  );

  const critMeta = criteria.map((c) => {
    const sortedPts = Array.from(
      new Set((c.levels || []).map((l) => l.points))
    ).sort((a, b) => a - b);
    const minLvl = sortedPts[0] ?? 0;
    const maxLvl = sortedPts[sortedPts.length - 1] ?? 2;
    const midTarget = maxLvl / 2;
    const partialLevels = sortedPts.filter((p) => p > minLvl && p < maxLvl);
    let halfLvl = minLvl;
    if (partialLevels.length > 0) {
      halfLvl = partialLevels.reduce((best, curr) =>
        Math.abs(curr - midTarget) < Math.abs(best - midTarget) ? curr : best
      );
    }
    const maxDirectPts =
      typeof c.maxPoints === 'number' && c.maxPoints > 0
        ? c.maxPoints
        : c.weight;
    return {
      criterion: c,
      id: c.id,
      sortedPts,
      minLvl,
      halfLvl,
      maxLvl,
      partialLevels,
      nonZeroPts: sortedPts.filter((p) => p > 0),
      maxDirectPts,
    };
  });

  if (clampedTarget === 100) {
    const scores: Record<string, number> = {};
    for (const m of critMeta) scores[m.id] = m.maxLvl;
    return [
      {
        criterionScores: scores,
        directCriterionScores: {},
        finalScoreOutOf100: 100,
        zeroCount: 0,
        partialCount: 0,
        fullCount: n,
      },
    ];
  }

  if (clampedTarget === 0) {
    const scores: Record<string, number> = {};
    for (const m of critMeta) scores[m.id] = m.minLvl;
    return [
      {
        criterionScores: scores,
        directCriterionScores: {},
        finalScoreOutOf100: 0,
        zeroCount: n,
        partialCount: 0,
        fullCount: 0,
      },
    ];
  }

  const seenKeys = new Set<string>();
  const exactCandidates: Array<
    CriterionCombinationCandidate & { dualSpeakingDiff: number }
  > = [];
  const nearCandidates: Array<
    CriterionCombinationCandidate & {
      scoreDiff: number;
      dualSpeakingDiff: number;
    }
  > = [];

  const evaluateChoiceArray = (choicePts: number[]) => {
    const key = choicePts.join(',');
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    const scores: Record<string, number> = {};
    let zeroCount = 0;
    let partialCount = 0;
    let fullCount = 0;

    for (let i = 0; i < n; i++) {
      const pts = choicePts[i];
      scores[critMeta[i].id] = pts;
      if (pts <= critMeta[i].minLvl) {
        zeroCount += 1;
      } else if (pts >= critMeta[i].maxLvl) {
        fullCount += 1;
      } else {
        partialCount += 1;
      }
    }

    const calc = calculateWeightedScore(rubric, scores);
    if (!calc.isComplete || calc.finalScoreOutOf100 === null) return;

    const finalScore = calc.finalScoreOutOf100;
    const scoreDiff = Math.abs(finalScore - clampedTarget);
    const dualSpeakingDiff = calc.dualResult
      ? Math.abs(
          (calc.dualResult.finalSpeakingScoreOutOf100 ?? clampedTarget) -
            clampedTarget
        )
      : 0;

    if (scoreDiff === 0) {
      exactCandidates.push({
        criterionScores: scores,
        directCriterionScores: {},
        finalScoreOutOf100: finalScore,
        zeroCount,
        partialCount,
        fullCount,
        dualSpeakingDiff,
      });
    } else if (scoreDiff <= 15) {
      nearCandidates.push({
        criterionScores: scores,
        directCriterionScores: {},
        finalScoreOutOf100: finalScore,
        zeroCount,
        partialCount,
        fullCount,
        scoreDiff,
        dualSpeakingDiff,
      });
    }
  };

  if (n <= 12) {
    const totalMasks = 1 << n;
    for (let mask = 0; mask < totalMasks; mask++) {
      const choice: number[] = new Array(n);
      for (let i = 0; i < n; i++) {
        choice[i] =
          (mask & (1 << i)) !== 0 ? critMeta[i].maxLvl : critMeta[i].halfLvl;
      }
      evaluateChoiceArray(choice);
    }
  }

  if (n <= 12 && clampedTarget <= 60) {
    const totalMasks = 1 << n;
    for (let mask = 0; mask < totalMasks; mask++) {
      const choice: number[] = new Array(n);
      for (let i = 0; i < n; i++) {
        choice[i] =
          (mask & (1 << i)) !== 0 ? critMeta[i].halfLvl : critMeta[i].minLvl;
      }
      evaluateChoiceArray(choice);
    }
  }

  const hasMultiPartial = critMeta.some((m) => m.nonZeroPts.length > 2);
  if (hasMultiPartial) {
    let explored = 0;
    const maxExplore = 8000;
    const current: number[] = new Array(n);
    const dfsNonZero = (idx: number) => {
      if (explored >= maxExplore) return;
      if (idx === n) {
        explored += 1;
        evaluateChoiceArray(current);
        return;
      }
      const opts = critMeta[idx].nonZeroPts;
      for (let j = opts.length - 1; j >= 0; j--) {
        current[idx] = opts[j];
        dfsNonZero(idx + 1);
        if (explored >= maxExplore) return;
      }
    };
    dfsNonZero(0);
  }

  if (exactCandidates.length < 8 || clampedTarget < 65) {
    if (n <= 12) {
      const totalMasks = 1 << n;
      for (let z = 0; z < n; z++) {
        for (let mask = 0; mask < totalMasks; mask++) {
          if ((mask & (1 << z)) !== 0) continue;
          const choice: number[] = new Array(n);
          for (let i = 0; i < n; i++) {
            if (i === z) {
              choice[i] = critMeta[i].minLvl;
            } else {
              choice[i] =
                (mask & (1 << i)) !== 0
                  ? critMeta[i].maxLvl
                  : critMeta[i].halfLvl;
            }
          }
          evaluateChoiceArray(choice);
        }
      }
    }

    if (exactCandidates.length < 6) {
      let exploredAll = 0;
      const maxExploreAll = 8000;
      const current: number[] = new Array(n);
      const dfsAll = (idx: number) => {
        if (exploredAll >= maxExploreAll) return;
        if (idx === n) {
          exploredAll += 1;
          evaluateChoiceArray(current);
          return;
        }
        const opts = critMeta[idx].sortedPts;
        for (let j = opts.length - 1; j >= 0; j--) {
          current[idx] = opts[j];
          dfsAll(idx + 1);
          if (exploredAll >= maxExploreAll) return;
        }
      };
      dfsAll(0);
    }
  }

  if (exactCandidates.length > 0) {
    exactCandidates.sort((a, b) => {
      if (clampedTarget >= 50 && a.zeroCount !== b.zeroCount) {
        return a.zeroCount - b.zeroCount;
      }
      const aHasMix = a.partialCount > 0 && a.fullCount > 0 ? 0 : 1;
      const bHasMix = b.partialCount > 0 && b.fullCount > 0 ? 0 : 1;
      if (aHasMix !== bHasMix) return aHasMix - bHasMix;
      if (a.dualSpeakingDiff !== b.dualSpeakingDiff) {
        return a.dualSpeakingDiff - b.dualSpeakingDiff;
      }
      return b.partialCount - a.partialCount;
    });

    const zeroFree = exactCandidates.filter((c) => c.zeroCount === 0);
    const preferredPool =
      clampedTarget >= 50 && zeroFree.length >= 2 ? zeroFree : exactCandidates;

    return preferredPool.slice(0, maxCombinations).map((c) => ({
      criterionScores: c.criterionScores,
      directCriterionScores: c.directCriterionScores,
      finalScoreOutOf100: c.finalScoreOutOf100,
      zeroCount: c.zeroCount,
      partialCount: c.partialCount,
      fullCount: c.fullCount,
    }));
  }

  nearCandidates.sort((a, b) => {
    if (a.scoreDiff !== b.scoreDiff) return a.scoreDiff - b.scoreDiff;
    if (clampedTarget >= 50 && a.zeroCount !== b.zeroCount) {
      return a.zeroCount - b.zeroCount;
    }
    return b.partialCount - a.partialCount;
  });

  const adjustedResults: CriterionCombinationCandidate[] = [];
  const topNear = nearCandidates.slice(0, Math.max(maxCombinations * 2, 24));

  for (let idx = 0; idx < topNear.length; idx++) {
    const base = topNear[idx];
    let matchedCandidate: CriterionCombinationCandidate | null = null;
    for (let offset = 0; offset < n; offset++) {
      const critIdx = (idx + offset) % n;
      const meta = critMeta[critIdx];
      for (let dPts = 0; dPts <= meta.maxDirectPts; dPts++) {
        const testDirect: Record<string, number> = { [meta.id]: dPts };
        const calc = calculateWeightedScore(
          rubric,
          base.criterionScores,
          testDirect
        );
        if (calc.isComplete && calc.finalScoreOutOf100 === clampedTarget) {
          matchedCandidate = {
            criterionScores: { ...base.criterionScores },
            directCriterionScores: testDirect,
            finalScoreOutOf100: clampedTarget,
            zeroCount: base.zeroCount,
            partialCount: base.partialCount,
            fullCount: base.fullCount,
          };
          break;
        }
      }
      if (matchedCandidate) break;
    }
    if (matchedCandidate) {
      adjustedResults.push(matchedCandidate);
      if (adjustedResults.length >= maxCombinations) break;
    }
  }

  if (adjustedResults.length > 0) {
    return adjustedResults;
  }

  return topNear.slice(0, maxCombinations).map((c) => ({
    criterionScores: c.criterionScores,
    directCriterionScores: {},
    finalScoreOutOf100: c.finalScoreOutOf100,
    zeroCount: c.zeroCount,
    partialCount: c.partialCount,
    fullCount: c.fullCount,
  }));
}

/**
 * Distributes a target total score across selected students using canonical CriterionScoreSheet.
 */
export function distributeTargetScoreToStudents(
  rubric: Rubric,
  students: Student[],
  currentEvaluations: Record<string, StudentEvaluation>,
  targetScoreOutOf100: number,
  options?: DistributeTargetScoreOptions
): DistributedStudentScoreResult {
  const clampedTarget = Math.min(
    100,
    Math.max(0, Math.round(Number(targetScoreOutOf100) || 0))
  );
  const onlyUnscored = Boolean(options?.onlyUnscored);
  const selectedIdSet = Array.isArray(options?.targetStudentIds)
    ? new Set(options.targetStudentIds)
    : null;
  const timestampIso = options?.timestampIso || new Date().toISOString();
  const baseSeed =
    typeof options?.seed === 'number' && Number.isFinite(options.seed)
      ? Math.abs(Math.floor(options.seed))
      : (Date.now() ^ Math.floor(Math.random() * 2147483647)) >>> 0;

  const pool = generateVariedCriterionCombinationsForTarget(
    rubric,
    clampedTarget,
    64
  );

  if (pool.length === 0 || students.length === 0) {
    return {
      updatedEvaluations: { ...currentEvaluations },
      appliedStudentIds: [],
      skippedStudentIds: students.map((s) => s.id),
      targetScoreOutOf100: clampedTarget,
      distinctCombinationCount: 0,
    };
  }

  let rngState = (baseSeed % 2147483647) || 1;
  const nextRand = () => {
    rngState = (rngState * 48271) % 2147483647;
    return (rngState - 1) / 2147483646;
  };
  for (let w = 0; w < 4; w++) nextRand();

  const buildShuffledDeck = (
    items: CriterionCombinationCandidate[],
    avoidFirst?: CriterionCombinationCandidate
  ): CriterionCombinationCandidate[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(nextRand() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    if (
      avoidFirst &&
      copy.length > 1 &&
      JSON.stringify(copy[0].criterionScores) ===
        JSON.stringify(avoidFirst.criterionScores)
    ) {
      const tmp = copy[0];
      copy[0] = copy[1];
      copy[1] = tmp;
    }
    return copy;
  };

  const updatedEvaluations: Record<string, StudentEvaluation> = {
    ...currentEvaluations,
  };
  const appliedStudentIds: string[] = [];
  const skippedStudentIds: string[] = [];

  let currentDeck = buildShuffledDeck(pool);
  let deckIdx = 0;
  let lastAssigned: CriterionCombinationCandidate | undefined;

  for (const stu of students) {
    if (selectedIdSet && !selectedIdSet.has(stu.id)) {
      skippedStudentIds.push(stu.id);
      continue;
    }
    const existing = updatedEvaluations[stu.id];
    if (onlyUnscored) {
      const { effectiveCalc } = getStudentEvaluationBreakdown(rubric, existing);
      if (effectiveCalc.isComplete) {
        skippedStudentIds.push(stu.id);
        continue;
      }
    }

    if (deckIdx >= currentDeck.length) {
      currentDeck = buildShuffledDeck(pool, lastAssigned);
      deckIdx = 0;
    }

    let chosen = currentDeck[deckIdx];
    deckIdx += 1;

    if (
      selectedIdSet &&
      selectedIdSet.size === 1 &&
      pool.length > 1 &&
      existing?.criterionScores
    ) {
      const existingCriteriaMatch = rubric.criteria.every(
        (c) => existing.criterionScores[c.id] === chosen.criterionScores[c.id]
      );
      if (existingCriteriaMatch) {
        if (deckIdx >= currentDeck.length) {
          currentDeck = buildShuffledDeck(pool, chosen);
          deckIdx = 0;
        }
        const alternative = currentDeck[deckIdx];
        if (
          alternative &&
          rubric.criteria.some(
            (c) =>
              existing.criterionScores[c.id] !==
              alternative.criterionScores[c.id]
          )
        ) {
          chosen = alternative;
          deckIdx += 1;
        }
      }
    }

    lastAssigned = chosen;

    const nextSheet = extractScoreSheet(
      chosen.criterionScores,
      chosen.directCriterionScores
    );

    updatedEvaluations[stu.id] = writeIndividualScoreSheetToEvaluation(
      existing,
      stu.id,
      nextSheet,
      {
        timestampIso,
        activeScoreSource: 'individual',
      }
    );

    appliedStudentIds.push(stu.id);
  }

  return {
    updatedEvaluations,
    appliedStudentIds,
    skippedStudentIds,
    targetScoreOutOf100: clampedTarget,
    distinctCombinationCount: pool.length,
  };
}

/**
 * Finds the next unscored criterion for a student, or null if all are completed (0 counts as scored!).
 */
export function getNextUnscoredCriterion(
  criteria: RubricCriterion[],
  criterionScores: Record<string, number | null | undefined>,
  directCriterionScores?: Record<string, number | null | undefined>
): { criterion: RubricCriterion; index: number } | null {
  for (let i = 0; i < criteria.length; i++) {
    const crit = criteria[i];
    if (
      !isScoreAssigned(criterionScores?.[crit.id]) &&
      !isScoreAssigned(directCriterionScores?.[crit.id])
    ) {
      return { criterion: crit, index: i };
    }
  }
  return null;
}

/**
 * Finds the next student in the list who still has pending (unscored) criteria.
 */
export function getNextPendingStudent(
  students: Student[],
  evaluations: Record<string, StudentEvaluation>,
  rubric: Rubric,
  currentStudentId: string
): Student | null {
  if (students.length === 0) return null;
  const currentIdx = students.findIndex((s) => s.id === currentStudentId);

  for (let i = currentIdx + 1; i < students.length; i++) {
    const s = students[i];
    const ev = evaluations[s.id];
    const { effectiveCalc } = getStudentEvaluationBreakdown(rubric, ev);
    if (!effectiveCalc.isComplete) {
      return s;
    }
  }

  for (let i = 0; i <= currentIdx && i < students.length; i++) {
    const s = students[i];
    if (s.id === currentStudentId) continue;
    const ev = evaluations[s.id];
    const { effectiveCalc } = getStudentEvaluationBreakdown(rubric, ev);
    if (!effectiveCalc.isComplete) {
      return s;
    }
  }

  return null;
}

/**
 * Computes summary progress stats for a list of students in a session.
 */
export function getSessionProgressStats(
  students: Student[],
  evaluations: Record<string, StudentEvaluation>,
  rubric: Rubric
): {
  totalStudents: number;
  fullyEvaluatedCount: number;
  partialCount: number;
  unstartedCount: number;
  completionPercent: number;
} {
  const activeStudents = students.filter((s) => !s.archived);
  const totalStudents = activeStudents.length;
  if (totalStudents === 0) {
    return {
      totalStudents: 0,
      fullyEvaluatedCount: 0,
      partialCount: 0,
      unstartedCount: 0,
      completionPercent: 0,
    };
  }

  let fullyEvaluatedCount = 0;
  let partialCount = 0;
  let unstartedCount = 0;

  for (const stu of activeStudents) {
    const ev = evaluations[stu.id];
    const { effectiveCalc } = getStudentEvaluationBreakdown(rubric, ev);
    if (effectiveCalc.isComplete) {
      fullyEvaluatedCount += 1;
    } else if (effectiveCalc.completedCriteriaCount > 0) {
      partialCount += 1;
    } else {
      unstartedCount += 1;
    }
  }

  return {
    totalStudents,
    fullyEvaluatedCount,
    partialCount,
    unstartedCount,
    completionPercent: Math.round((fullyEvaluatedCount / totalStudents) * 100),
  };
}

/**
 * Returns the ordered list of classroom IDs associated with an evaluation session.
 */
export function getSessionClassIds(
  session: Pick<EvaluationSession, 'classId' | 'classIds'> | null | undefined
): string[] {
  if (!session) return [];
  const raw =
    Array.isArray(session.classIds) && session.classIds.length > 0
      ? session.classIds
      : session.classId
      ? [session.classId]
      : [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of raw) {
    const trimmed = String(id || '').trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

/**
 * Resolves the active classroom ID within a single-class or multi-class evaluation session.
 */
export function resolveActiveSessionClassId(
  session: Pick<EvaluationSession, 'classId' | 'classIds'> | null | undefined,
  requestedClassId?: string
): string {
  const allowedIds = getSessionClassIds(session);
  if (allowedIds.length === 0) return '';
  if (requestedClassId && allowedIds.includes(requestedClassId)) {
    return requestedClassId;
  }
  if (session?.classId && allowedIds.includes(session.classId)) {
    return session.classId;
  }
  return allowedIds[0];
}

/**
 * Returns the non-archived students belonging strictly to the target (or active) classroom of a session,
 * sorted numerically by studentNumber.
 */
export function getSessionStudentsForClassroom(
  students: Student[],
  session: Pick<EvaluationSession, 'classId' | 'classIds'> | null | undefined,
  targetClassId?: string
): Student[] {
  const activeClassId = resolveActiveSessionClassId(session, targetClassId);
  if (!activeClassId) return [];
  return students
    .filter((s) => !s.archived && s.classId === activeClassId)
    .sort((a, b) =>
      a.studentNumber.localeCompare(b.studentNumber, undefined, {
        numeric: true,
      })
    );
}

/**
 * Groups a session's non-archived students strictly by classroom.
 */
export function groupSessionStudentsByClassroom(
  students: Student[],
  classrooms: Classroom[],
  session: Pick<EvaluationSession, 'classId' | 'classIds'> | null | undefined
): Array<{
  classId: string;
  classroom: Classroom | undefined;
  students: Student[];
}> {
  const classIds = getSessionClassIds(session);
  const classroomsById = new Map<string, Classroom>();
  for (const c of classrooms) {
    classroomsById.set(c.id, c);
  }
  return classIds.map((classId) => ({
    classId,
    classroom: classroomsById.get(classId),
    students: getSessionStudentsForClassroom(students, session, classId),
  }));
}

/**
 * Checks whether an evaluation session already has any scored students or scored groups.
 */
export function hasSessionEvaluations(session: EvaluationSession): {
  hasEvaluations: boolean;
  evaluatedStudentCount: number;
  evaluatedGroupCount: number;
} {
  let evaluatedStudentCount = 0;
  for (const ev of Object.values(session.evaluations || {})) {
    const { individualHasScores, groupHasScores } =
      extractStudentScoreSheets(ev);
    const hasNote = Boolean(ev.note && ev.note.trim().length > 0);
    if (individualHasScores || groupHasScores || hasNote) {
      evaluatedStudentCount += 1;
    }
  }

  const evaluatedGroupCount = (session.groups || []).filter((g) => {
    const hasScores = Object.keys(extractGroupScoreSheet(g)).length > 0;
    const hasNote = Boolean(g.groupNote && g.groupNote.trim().length > 0);
    return hasScores || hasNote || Boolean(g.lastAppliedAt);
  }).length;

  return {
    hasEvaluations: evaluatedStudentCount > 0 || evaluatedGroupCount > 0,
    evaluatedStudentCount,
    evaluatedGroupCount,
  };
}

/**
 * Checks whether a session's rubric can be changed directly without losing scored evaluations.
 */
export function canChangeSessionRubric(
  session: EvaluationSession,
  targetRubricId: string
): {
  allowed: boolean;
  evaluatedStudentCount: number;
  evaluatedGroupCount: number;
  reason?: string;
} {
  if (session.rubricId === targetRubricId) {
    return {
      allowed: true,
      evaluatedStudentCount: 0,
      evaluatedGroupCount: 0,
    };
  }

  const stats = hasSessionEvaluations(session);
  if (stats.hasEvaluations) {
    return {
      allowed: false,
      evaluatedStudentCount: stats.evaluatedStudentCount,
      evaluatedGroupCount: stats.evaluatedGroupCount,
      reason: `Bu oturumda ${stats.evaluatedStudentCount} öğrenci ve ${stats.evaluatedGroupCount} grup için puanlama yapılmıştır. Mevcut puanların bozulmaması için oturum rubriği doğrudan değiştirilemez.`,
    };
  }

  return {
    allowed: true,
    evaluatedStudentCount: 0,
    evaluatedGroupCount: 0,
  };
}

/**
 * Pushes an action onto a session's bounded undo history stack (P1 #7).
 */
export function recordSessionUndoEntry(
  session: EvaluationSession,
  entry: Omit<EvaluationActionHistoryEntry, 'id' | 'timestamp'>
): EvaluationActionHistoryEntry[] {
  const nextEntry: EvaluationActionHistoryEntry = {
    ...entry,
    id: createUniqueEntityId('undo'),
    timestamp: new Date().toISOString(),
    previousEvaluations: JSON.parse(JSON.stringify(entry.previousEvaluations)),
    previousGroups: entry.previousGroups
      ? JSON.parse(JSON.stringify(entry.previousGroups))
      : undefined,
    previousRubricId: entry.previousRubricId,
    previousRubricSnapshot: entry.previousRubricSnapshot
      ? JSON.parse(JSON.stringify(entry.previousRubricSnapshot))
      : undefined,
  };
  const current = session.undoHistory || [];
  return [nextEntry, ...current].slice(0, MAX_UNDO_HISTORY_ENTRIES);
}

/**
 * Safely changes a session's rubric while guarding scored evaluations with undo backup.
 */
export function changeSessionRubricSafely(
  session: EvaluationSession,
  newRubric: Rubric,
  options?: { confirmResetExistingScores?: boolean }
): {
  allowed: boolean;
  updatedSession: EvaluationSession;
  evaluatedStudentCount: number;
  evaluatedGroupCount: number;
  blockedReason?: string;
} {
  if (session.rubricId === newRubric.id) {
    return {
      allowed: true,
      updatedSession: session,
      evaluatedStudentCount: 0,
      evaluatedGroupCount: 0,
    };
  }

  const check = canChangeSessionRubric(session, newRubric.id);
  if (!check.allowed && !options?.confirmResetExistingScores) {
    return {
      allowed: false,
      updatedSession: session,
      evaluatedStudentCount: check.evaluatedStudentCount,
      evaluatedGroupCount: check.evaluatedGroupCount,
      blockedReason: check.reason,
    };
  }

  const snapshot = freezeRubricSnapshot(newRubric);

  if (!check.allowed && options?.confirmResetExistingScores) {
    const undoHistory = recordSessionUndoEntry(session, {
      scope: 'session',
      description: `Rubrik değişimi öncesi puanlar yedeklendi (${newRubric.title})`,
      previousEvaluations: session.evaluations,
      previousGroups: session.groups,
      previousRubricId: session.rubricId,
      previousRubricSnapshot: session.rubricSnapshot,
    });

    const resetGroups = (session.groups || []).map((g) =>
      writeScoreSheetToGroup(g, {}, { lastAppliedAt: undefined })
    );

    return {
      allowed: true,
      evaluatedStudentCount: check.evaluatedStudentCount,
      evaluatedGroupCount: check.evaluatedGroupCount,
      updatedSession: {
        ...session,
        rubricId: newRubric.id,
        rubricSnapshot: snapshot,
        evaluations: {},
        groups: resetGroups,
        undoHistory,
      },
    };
  }

  return {
    allowed: true,
    evaluatedStudentCount: 0,
    evaluatedGroupCount: 0,
    updatedSession: {
      ...session,
      rubricId: newRubric.id,
      rubricSnapshot: snapshot,
    },
  };
}

/**
 * Returns true if the student has a non-empty observation note or at least one quick observation tag.
 */
export function hasStudentObservationData(
  evaluation?: StudentEvaluation | null
): boolean {
  if (!evaluation) return false;
  if (typeof evaluation.note === 'string' && evaluation.note.trim().length > 0) {
    return true;
  }
  if (Array.isArray(evaluation.tags) && evaluation.tags.length > 0) {
    return true;
  }
  return false;
}

/**
 * Safely updates a specific student's session-scoped quick observation note and optional tags.
 */
export function upsertStudentQuickObservation(
  session: EvaluationSession,
  studentId: string,
  payload: {
    note: string;
    tags?: string[];
    studentName?: string;
    timestampIso?: string;
  }
): EvaluationSession {
  const cleanStudentId = studentId.trim();
  if (!cleanStudentId) return session;

  const existing = session.evaluations[cleanStudentId];
  const sanitizedNote = sanitizeObservationText(payload.note, MAX_NOTE_LENGTH);
  const sanitizedTags = Array.isArray(payload.tags)
    ? Array.from(
        new Set(
          payload.tags
            .map((t) => sanitizeObservationText(String(t), 80).trim())
            .filter((t) => t.length > 0)
        )
      )
    : existing?.tags || [];

  const prevNote = existing?.note || '';
  const prevTags = existing?.tags || [];
  const tagsChanged =
    prevTags.length !== sanitizedTags.length ||
    prevTags.some((t, idx) => t !== sanitizedTags[idx]);
  const noteChanged = prevNote !== sanitizedNote;

  if (!noteChanged && !tagsChanged) {
    return session;
  }

  const nowIso = payload.timestampIso || new Date().toISOString();
  const labelName = payload.studentName?.trim() || cleanStudentId;
  const undoHistory = recordSessionUndoEntry(session, {
    scope: 'student',
    studentId: cleanStudentId,
    description: `${labelName} — hızlı gözlem notu güncellendi`,
    previousEvaluations: session.evaluations,
  });

  return {
    ...session,
    evaluations: {
      ...session.evaluations,
      [cleanStudentId]: {
        ...existing,
        studentId: cleanStudentId,
        criterionScores: existing?.criterionScores || {},
        note: sanitizedNote,
        tags: sanitizedTags,
        updatedAt: nowIso,
      },
    },
    undoHistory,
  };
}

export type CriterionFocusDisplayMode = 'hide_others' | 'dim_others';

export function resolveFocusedCriterionIndex(
  criteria: RubricCriterion[],
  requestedIndex: number,
  criterionScores?: Record<string, number | null | undefined>,
  directCriterionScores?: Record<string, number | null | undefined>,
  preferFirstUnscored = false
): number {
  if (!Array.isArray(criteria) || criteria.length === 0) {
    return 0;
  }

  if (preferFirstUnscored) {
    const firstUnscored = getNextUnscoredCriterion(
      criteria,
      criterionScores || {},
      directCriterionScores
    );
    if (firstUnscored) {
      return firstUnscored.index;
    }
    return 0;
  }

  if (
    typeof requestedIndex !== 'number' ||
    Number.isNaN(requestedIndex) ||
    requestedIndex < 0
  ) {
    return 0;
  }

  if (requestedIndex >= criteria.length) {
    return criteria.length - 1;
  }

  return Math.floor(requestedIndex);
}

export function getNextFocusedCriterionIndexAfterScore(
  criteria: RubricCriterion[],
  currentCriterionIndex: number,
  updatedCriterionScores: Record<string, number | null | undefined>,
  updatedDirectScores?: Record<string, number | null | undefined>
): {
  nextIndex: number;
  allCompleted: boolean;
  advancedToUnscored: boolean;
} {
  const total = Array.isArray(criteria) ? criteria.length : 0;
  if (total === 0) {
    return { nextIndex: 0, allCompleted: true, advancedToUnscored: false };
  }

  const safeCurrent = resolveFocusedCriterionIndex(criteria, currentCriterionIndex);

  const isCritScored = (crit: RubricCriterion): boolean =>
    isScoreAssigned(updatedDirectScores?.[crit.id]) ||
    isScoreAssigned(updatedCriterionScores?.[crit.id]);

  for (let i = safeCurrent + 1; i < total; i++) {
    if (!isCritScored(criteria[i])) {
      return {
        nextIndex: i,
        allCompleted: false,
        advancedToUnscored: true,
      };
    }
  }

  for (let i = 0; i < safeCurrent; i++) {
    if (!isCritScored(criteria[i])) {
      return {
        nextIndex: i,
        allCompleted: false,
        advancedToUnscored: true,
      };
    }
  }

  if (!isCritScored(criteria[safeCurrent])) {
    return {
      nextIndex: safeCurrent,
      allCompleted: false,
      advancedToUnscored: false,
    };
  }

  return {
    nextIndex: safeCurrent,
    allCompleted: true,
    advancedToUnscored: false,
  };
}

export interface FocusModeCriterionStep {
  id: string;
  index: number;
  numberLabel: string;
  title: string;
  weight: number;
  maxPoints: number;
  isActive: boolean;
  isScored: boolean;
  scoreLabel: string | null;
}

export function getFocusModeStepSummary(
  criteria: RubricCriterion[],
  activeIndex: number,
  criterionScores?: Record<string, number | null | undefined>,
  directCriterionScores?: Record<string, number | null | undefined>
): {
  activeIndex: number;
  activeCriterion: RubricCriterion | null;
  totalCount: number;
  completedCount: number;
  remainingCount: number;
  canGoPrev: boolean;
  canGoNext: boolean;
  steps: FocusModeCriterionStep[];
} {
  const totalCount = Array.isArray(criteria) ? criteria.length : 0;
  if (totalCount === 0) {
    return {
      activeIndex: 0,
      activeCriterion: null,
      totalCount: 0,
      completedCount: 0,
      remainingCount: 0,
      canGoPrev: false,
      canGoNext: false,
      steps: [],
    };
  }

  const safeIndex = resolveFocusedCriterionIndex(criteria, activeIndex);
  let completedCount = 0;

  const steps: FocusModeCriterionStep[] = criteria.map((crit, idx) => {
    const maxPts = crit.maxPoints ?? crit.weight;
    const directVal = directCriterionScores?.[crit.id];
    const levelVal = criterionScores?.[crit.id];
    const hasDirect = isScoreAssigned(directVal);
    const hasLevel = isScoreAssigned(levelVal);
    const isScored = hasDirect || hasLevel;

    if (isScored) {
      completedCount += 1;
    }

    let scoreLabel: string | null = null;
    if (hasDirect) {
      scoreLabel = `${directVal}/${maxPts}`;
    } else if (hasLevel) {
      scoreLabel = `${levelVal}P`;
    }

    return {
      id: crit.id,
      index: idx,
      numberLabel: idx + 1 < 10 ? `0${idx + 1}` : `${idx + 1}`,
      title: crit.title,
      weight: crit.weight,
      maxPoints: maxPts,
      isActive: idx === safeIndex,
      isScored,
      scoreLabel,
    };
  });

  return {
    activeIndex: safeIndex,
    activeCriterion: criteria[safeIndex] || null,
    totalCount,
    completedCount,
    remainingCount: Math.max(0, totalCount - completedCount),
    canGoPrev: safeIndex > 0,
    canGoNext: safeIndex < totalCount - 1,
    steps,
  };
}

export function archiveEvaluationSession(
  session: EvaluationSession,
  archived: boolean = true
): EvaluationSession {
  return {
    ...session,
    archived,
    archivedAt: archived ? new Date().toISOString() : undefined,
  };
}

export function deleteEvaluationSession(
  sessions: EvaluationSession[],
  sessionId: string
): EvaluationSession[] {
  return sessions.filter((s) => s.id !== sessionId);
}

export function partitionSessionsByArchiveStatus(
  sessions: EvaluationSession[]
): {
  activeSessions: EvaluationSession[];
  archivedSessions: EvaluationSession[];
} {
  const activeSessions: EvaluationSession[] = [];
  const archivedSessions: EvaluationSession[] = [];

  for (const s of sessions) {
    if (s.archived) {
      archivedSessions.push(s);
    } else {
      activeSessions.push(s);
    }
  }

  return { activeSessions, archivedSessions };
}
