import type { Rubric, RubricCriterion } from '../types.ts';
import type { CriterionScoreEntry, CriterionScoreSheet } from './types.ts';
import { evaluateCriterionEntry, evaluateRubricSheet } from './scoringEngine.ts';
import { getCriterionRawMaximum } from './profileResolver.ts';

export type SwipeDirection = 'left' | 'up' | 'right';

export interface SwipeDirectionTarget {
  direction: SwipeDirection;
  levelPoints: number;
  earnedPoints: number;
  maxPoints: number;
  levelLabel: string;
  shortActionLabel: string;
  description: string;
}

export interface SwipeCriterionMapping {
  left: SwipeDirectionTarget;
  up: SwipeDirectionTarget;
  right: SwipeDirectionTarget;
}

export interface SwipeGestureResult {
  direction: SwipeDirection | null;
  previewDirection: SwipeDirection | null;
  progress: number;
  rotationDeg: number;
}

export type SwipeSegmentState = 'unscored' | 'left' | 'up' | 'right';

export interface SwipeDeckProgress {
  segments: Array<{
    criterionId: string;
    state: SwipeSegmentState;
    earnedPoints: number | null;
  }>;
  completedCount: number;
  totalCount: number;
  isComplete: boolean;
  displayScoreOutOf100: number;
}

export const SWIPE_HORIZONTAL_THRESHOLD_PX = 76;
export const SWIPE_UP_THRESHOLD_PX = 68;
export const SWIPE_VELOCITY_THRESHOLD_PX_PER_MS = 0.45;
export const SWIPE_VELOCITY_MIN_DISTANCE_PX = 28;
export const SWIPE_MAX_ROTATION_DEG = 16;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function cleanLevelLabel(raw: string): string {
  return raw.replace(/\s*\(\d+\)\s*$/, '').trim() || raw.trim();
}

function buildTarget(
  direction: SwipeDirection,
  criterion: RubricCriterion,
  levelIndex: number,
  sortedLevels: RubricCriterion['levels'],
  shortActionLabel: string
): SwipeDirectionTarget {
  const maxPoints = getCriterionRawMaximum(criterion);
  const chosen = sortedLevels[levelIndex] ?? sortedLevels[0];
  const levelPoints = chosen ? chosen.points : 0;
  const evalResult = evaluateCriterionEntry(criterion, {
    kind: 'level',
    levelPoints,
  });
  const earnedPoints = round2(evalResult.earnedPoints ?? 0);

  return {
    direction,
    levelPoints,
    earnedPoints,
    maxPoints,
    levelLabel: chosen ? cleanLevelLabel(chosen.label) : shortActionLabel,
    shortActionLabel,
    description: chosen?.description ?? '',
  };
}

/**
 * Maps any rubric criterion (3-level MEB, 4-level TYMM, 5-level standard, or custom)
 * onto the three single-flick card directions:
 * - left  : lowest level (Eksik / Gözlenmedi)
 * - up    : level closest to 50% (Orta / Kısmen)
 * - right : highest level (Tam / Örnek Düzey)
 */
export function resolveSwipeDirectionMapping(
  criterion: RubricCriterion
): SwipeCriterionMapping {
  const sortedLevels = [...criterion.levels].sort((a, b) => a.points - b.points);
  if (sortedLevels.length === 0) {
    const fallback: SwipeDirectionTarget = {
      direction: 'right',
      levelPoints: 0,
      earnedPoints: 0,
      maxPoints: getCriterionRawMaximum(criterion),
      levelLabel: 'Tam',
      shortActionLabel: 'Tam',
      description: '',
    };
    return {
      left: { ...fallback, direction: 'left', shortActionLabel: 'Eksik' },
      up: { ...fallback, direction: 'up', shortActionLabel: 'Orta' },
      right: fallback,
    };
  }

  const lastIdx = sortedLevels.length - 1;
  const minPts = sortedLevels[0].points;
  const maxPts = Math.max(sortedLevels[lastIdx].points, 1);

  let midIdx = Math.floor(lastIdx / 2);
  if (sortedLevels.length >= 3) {
    let bestDist = Infinity;
    for (let i = 1; i < lastIdx; i++) {
      const ratio = (sortedLevels[i].points - minPts) / Math.max(maxPts - minPts, 1);
      const dist = Math.abs(ratio - 0.5);
      if (dist < bestDist) {
        bestDist = dist;
        midIdx = i;
      }
    }
  }

  return {
    left: buildTarget('left', criterion, 0, sortedLevels, 'Eksik'),
    up: buildTarget('up', criterion, midIdx, sortedLevels, 'Orta'),
    right: buildTarget('right', criterion, lastIdx, sortedLevels, 'Tam'),
  };
}

/**
 * Classifies an active or released pointer drag into a committed direction
 * (or preview direction + progress while dragging).
 */
export function classifySwipeGesture(
  dx: number,
  dy: number,
  velocityX = 0,
  velocityY = 0
): SwipeGestureResult {
  const absX = Math.abs(dx);
  const upDistance = Math.max(0, -dy);

  // Determine dominant intent axis (upward flick must clearly dominate horizontal drift)
  const isUpDominant = upDistance > absX * 1.1 && dy < -14;

  let previewDirection: SwipeDirection | null = null;
  let progress = 0;

  if (isUpDominant) {
    previewDirection = 'up';
    progress = Math.min(1, upDistance / SWIPE_UP_THRESHOLD_PX);
  } else if (absX > 12) {
    previewDirection = dx > 0 ? 'right' : 'left';
    progress = Math.min(1, absX / SWIPE_HORIZONTAL_THRESHOLD_PX);
  }

  let committed: SwipeDirection | null = null;

  if (isUpDominant) {
    const fastUpFlick =
      -velocityY >= SWIPE_VELOCITY_THRESHOLD_PX_PER_MS &&
      upDistance >= SWIPE_VELOCITY_MIN_DISTANCE_PX;
    if (upDistance >= SWIPE_UP_THRESHOLD_PX || fastUpFlick) {
      committed = 'up';
    }
  } else if (absX > 0) {
    const fastHorizontalFlick =
      Math.abs(velocityX) >= SWIPE_VELOCITY_THRESHOLD_PX_PER_MS &&
      absX >= SWIPE_VELOCITY_MIN_DISTANCE_PX &&
      Math.sign(velocityX) === Math.sign(dx);
    if (absX >= SWIPE_HORIZONTAL_THRESHOLD_PX || fastHorizontalFlick) {
      committed = dx > 0 ? 'right' : 'left';
    }
  }

  const clampedRotation = Math.max(
    -SWIPE_MAX_ROTATION_DEG,
    Math.min(SWIPE_MAX_ROTATION_DEG, dx * 0.055)
  );

  return {
    direction: committed,
    previewDirection,
    progress,
    rotationDeg: round2(clampedRotation),
  };
}

/**
 * Returns the single criterion index currently on top of the card deck.
 * Prefers the first unscored criterion; returns null once all criteria are scored.
 */
export function resolveActiveSwipeCriterionIndex(
  criteria: RubricCriterion[],
  sheet: CriterionScoreSheet,
  preferredIndex?: number | null
): number | null {
  if (criteria.length === 0) return null;

  if (
    typeof preferredIndex === 'number' &&
    preferredIndex >= 0 &&
    preferredIndex < criteria.length
  ) {
    const prefCrit = criteria[preferredIndex];
    if (prefCrit && !sheet[prefCrit.id]) {
      return preferredIndex;
    }
  }

  for (let i = 0; i < criteria.length; i++) {
    if (!sheet[criteria[i].id]) {
      return i;
    }
  }

  return null;
}

/**
 * Classifies an already-scored entry into a visual swipe band so progress
 * segments reflect prior decisions consistently across Classic, Deduct, and Swipe modes.
 */
export function classifyEntryToSwipeSegment(
  criterion: RubricCriterion,
  entry: CriterionScoreEntry | undefined
): SwipeSegmentState {
  if (!entry) return 'unscored';
  const evalResult = evaluateCriterionEntry(criterion, entry);
  if (evalResult.earnedPoints === null) return 'unscored';
  const ratio =
    evalResult.maxLevelPoints > 0
      ? evalResult.rawLevelPoints / evalResult.maxLevelPoints
      : 0;
  if (ratio >= 0.8) return 'right';
  if (ratio <= 0.25) return 'left';
  return 'up';
}

export function getSwipeDeckProgress(
  rubric: Rubric,
  sheet: CriterionScoreSheet
): SwipeDeckProgress {
  const calc = evaluateRubricSheet(rubric, sheet);
  const segments = rubric.criteria.map((criterion) => {
    const entry = sheet[criterion.id];
    const evalResult = evaluateCriterionEntry(criterion, entry);
    return {
      criterionId: criterion.id,
      state: classifyEntryToSwipeSegment(criterion, entry),
      earnedPoints: evalResult.earnedPoints,
    };
  });

  const displayScoreOutOf100 =
    calc.finalScoreOutOf100 ??
    (calc.completedCriteriaCount > 0 ? calc.provisionalScoreOutOf100 : 0);

  return {
    segments,
    completedCount: calc.completedCriteriaCount,
    totalCount: calc.totalCriteriaCount,
    isComplete: calc.isComplete,
    displayScoreOutOf100,
  };
}
