import type {
  DualEvaluationResult,
  Rubric,
  RubricCriterion,
} from '../types.ts';
import type {
  CriterionScoreEntry,
  CriterionScoreSheet,
  RubricEvaluationResult,
} from './types.ts';
import { getCriterionRawMaximum } from './profileResolver.ts';
import {
  evaluateCriterionEntry,
  evaluateRubricSheet,
} from './scoringEngine.ts';

/**
 * Returns the sorted unique ascending level point values for a criterion.
 */
export function getSortedCriterionLevelPoints(
  criterion: RubricCriterion
): number[] {
  const unique = Array.from(
    new Set((criterion.levels || []).map((l) => l.points))
  ).sort((a, b) => a - b);
  return unique.length > 0 ? unique : [0];
}

/**
 * Returns the highest level points value defined on a criterion.
 */
export function getCriterionMaxLevelPoints(criterion: RubricCriterion): number {
  const sorted = getSortedCriterionLevelPoints(criterion);
  return sorted[sorted.length - 1] ?? 0;
}

/**
 * Formats a positive point deduction cleanly without noisy trailing zeros (e.g. "-5", "-2.5").
 */
export function formatDeductionLabel(deductionPoints: number): string {
  const rounded = Math.max(0, Math.round(deductionPoints * 100) / 100);
  if (rounded <= 0) return '0';
  return `-${rounded}`;
}

/**
 * Builds a virtual draft CriterionScoreSheet for "100'den Düş" mode:
 * - Preserves every already-recorded criterion score verbatim (level or direct).
 * - Fills any unscored criterion with its maximum level points so unscored students
 *   start as a 100-point draft without mutating underlying persisted state.
 */
export function buildDeductDraftSheet(
  rubric: Rubric,
  actualSheet: CriterionScoreSheet
): CriterionScoreSheet {
  const draft: CriterionScoreSheet = { ...actualSheet };
  for (const criterion of rubric.criteria) {
    if (!draft[criterion.id]) {
      draft[criterion.id] = {
        kind: 'level',
        levelPoints: getCriterionMaxLevelPoints(criterion),
      };
    }
  }
  return draft;
}

export interface CriterionDeductionInfo {
  rawMax: number;
  maxLevelPoints: number;
  effectiveEarnedPoints: number;
  effectiveLevelPoints: number | null;
  deductionPoints: number;
  isDeducted: boolean;
  formattedDeduction: string;
  hasExplicitEntry: boolean;
  isDirect: boolean;
}

/**
 * Computes how a criterion appears and how many points are deducted in "100'den Düş" mode.
 * Unscored criteria are treated as full score (0 deduction, calm/neutral).
 */
export function getCriterionDeductionInfo(
  criterion: RubricCriterion,
  entry: CriterionScoreEntry | undefined
): CriterionDeductionInfo {
  const rawMax = getCriterionRawMaximum(criterion);
  const maxLevelPoints = getCriterionMaxLevelPoints(criterion);

  if (!entry) {
    return {
      rawMax,
      maxLevelPoints,
      effectiveEarnedPoints: rawMax,
      effectiveLevelPoints: maxLevelPoints,
      deductionPoints: 0,
      isDeducted: false,
      formattedDeduction: '0',
      hasExplicitEntry: false,
      isDirect: false,
    };
  }

  const evaluated = evaluateCriterionEntry(criterion, entry);
  const earned = evaluated.earnedPoints ?? rawMax;
  const deductionPoints = Math.max(
    0,
    Math.round((rawMax - earned) * 100) / 100
  );

  return {
    rawMax,
    maxLevelPoints,
    effectiveEarnedPoints: earned,
    effectiveLevelPoints: entry.kind === 'level' ? entry.levelPoints : null,
    deductionPoints,
    isDeducted: deductionPoints > 0,
    formattedDeduction: formatDeductionLabel(deductionPoints),
    hasExplicitEntry: true,
    isDirect: entry.kind === 'direct',
  };
}

export type DeductStepAction =
  | { type: 'level'; points: number }
  | { type: 'clear' };

/**
 * Determines the next state edit when clicking a criterion to step down one level in "100'den Düş" mode.
 * Steps down: max -> next lower -> ... -> min -> full (clears if student is still draft, sets maxLevelPoints if already complete).
 */
export function getNextDeductStepAction(
  criterion: RubricCriterion,
  currentEntry: CriterionScoreEntry | undefined,
  isStudentAlreadyComplete: boolean
): DeductStepAction {
  const sorted = getSortedCriterionLevelPoints(criterion);
  const maxLevelPts = sorted[sorted.length - 1] ?? 0;

  if (sorted.length <= 1) {
    return isStudentAlreadyComplete
      ? { type: 'level', points: maxLevelPts }
      : { type: 'clear' };
  }

  // Unscored (virtual max) -> drop one level below max
  if (!currentEntry) {
    return { type: 'level', points: sorted[sorted.length - 2] };
  }

  if (currentEntry.kind === 'level') {
    const exactIdx = sorted.indexOf(currentEntry.levelPoints);
    if (exactIdx > 0) {
      return { type: 'level', points: sorted[exactIdx - 1] };
    }
    if (exactIdx === 0) {
      // Already at lowest level -> cycle back to full (0 deduction)
      return isStudentAlreadyComplete
        ? { type: 'level', points: maxLevelPts }
        : { type: 'clear' };
    }
    // Non-standard level value (e.g. legacy percentage): find highest level strictly below its earned points
    const currentEarned =
      evaluateCriterionEntry(criterion, currentEntry).earnedPoints ?? 0;
    for (let i = sorted.length - 1; i >= 0; i--) {
      const candidateEarned =
        evaluateCriterionEntry(criterion, {
          kind: 'level',
          levelPoints: sorted[i],
        }).earnedPoints ?? 0;
      if (candidateEarned < currentEarned - 1e-6) {
        return { type: 'level', points: sorted[i] };
      }
    }
    return isStudentAlreadyComplete
      ? { type: 'level', points: maxLevelPts }
      : { type: 'clear' };
  }

  // Direct precision score -> step down to the highest level strictly below current earned points
  const currentEarned =
    evaluateCriterionEntry(criterion, currentEntry).earnedPoints ?? 0;
  for (let i = sorted.length - 1; i >= 0; i--) {
    const candidateEarned =
      evaluateCriterionEntry(criterion, {
        kind: 'level',
        levelPoints: sorted[i],
      }).earnedPoints ?? 0;
    if (candidateEarned < currentEarned - 1e-6) {
      return { type: 'level', points: sorted[i] };
    }
  }

  return isStudentAlreadyComplete
    ? { type: 'level', points: maxLevelPts }
    : { type: 'clear' };
}

/**
 * Returns the action to restore a criterion back to full score (0 deduction).
 */
export function getRestoreFullAction(
  criterion: RubricCriterion,
  isStudentAlreadyComplete: boolean
): DeductStepAction {
  if (isStudentAlreadyComplete) {
    return { type: 'level', points: getCriterionMaxLevelPoints(criterion) };
  }
  return { type: 'clear' };
}

export interface DeductDraftEvaluationSummary {
  draftSheet: CriterionScoreSheet;
  draftCalc: RubricEvaluationResult;
  displayScoreOutOf100: number;
  totalDeductionOutOf100: number;
  deductedCriteriaCount: number;
  isDraft: boolean;
  displayDualResult?: DualEvaluationResult;
}

/**
 * Evaluates a student's live score and deduction summary in "100'den Düş" mode
 * without mutating the underlying persisted CriterionScoreSheet.
 */
export function evaluateDeductDraftState(
  rubric: Rubric,
  actualSheet: CriterionScoreSheet,
  actualCalc?: RubricEvaluationResult
): DeductDraftEvaluationSummary {
  const resolvedActual = actualCalc ?? evaluateRubricSheet(rubric, actualSheet);
  const draftSheet = buildDeductDraftSheet(rubric, actualSheet);
  const draftCalc = evaluateRubricSheet(rubric, draftSheet);

  let deductedCriteriaCount = 0;
  for (const criterion of rubric.criteria) {
    const info = getCriterionDeductionInfo(criterion, actualSheet[criterion.id]);
    if (info.isDeducted) {
      deductedCriteriaCount += 1;
    }
  }

  const displayScoreOutOf100 =
    draftCalc.finalScoreOutOf100 ?? draftCalc.provisionalScoreOutOf100;
  const totalDeductionOutOf100 = Math.max(0, 100 - displayScoreOutOf100);
  const isDraft = !resolvedActual.isComplete;

  let displayDualResult: DualEvaluationResult | undefined;
  if (draftCalc.dualResult && resolvedActual.dualResult) {
    displayDualResult = {
      ...draftCalc.dualResult,
      isContentComplete: resolvedActual.dualResult.isContentComplete,
      finalContentScoreOutOf70:
        resolvedActual.dualResult.finalContentScoreOutOf70,
      isSpeakingComplete: resolvedActual.dualResult.isSpeakingComplete,
      finalSpeakingScoreOutOf100:
        resolvedActual.dualResult.finalSpeakingScoreOutOf100,
      isBookPresentationComplete:
        resolvedActual.dualResult.isBookPresentationComplete,
      finalBookPresentationScoreOutOf100:
        resolvedActual.dualResult.finalBookPresentationScoreOutOf100,
    };
  }

  return {
    draftSheet,
    draftCalc,
    displayScoreOutOf100,
    totalDeductionOutOf100,
    deductedCriteriaCount,
    isDraft,
    ...(displayDualResult ? { displayDualResult } : {}),
  };
}
