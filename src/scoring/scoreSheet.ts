import type {
  DualEvaluationResult,
  Rubric,
  StudentEvaluation,
} from '../types.ts';
import type {
  CriterionScoreEntry,
  CriterionScoreSheet,
  ScoreSheetEditAction,
} from './types.ts';

/**
 * Checks whether a score value is a valid assigned number (0 is valid; null/undefined/NaN/Infinity is unscored).
 */
export function isValidScoreValue(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

/**
 * Builds a canonical single-source-of-truth CriterionScoreSheet from legacy paired maps.
 * Direct point overrides deterministically take precedence over rubric level points.
 */
export function extractScoreSheet(
  criterionScores?: Record<string, number | null | undefined>,
  directCriterionScores?: Record<string, number | null | undefined>
): CriterionScoreSheet {
  const sheet: CriterionScoreSheet = {};

  if (criterionScores) {
    for (const [criterionId, val] of Object.entries(criterionScores)) {
      if (isValidScoreValue(val)) {
        sheet[criterionId] = { kind: 'level', levelPoints: val };
      }
    }
  }

  if (directCriterionScores) {
    for (const [criterionId, val] of Object.entries(directCriterionScores)) {
      if (isValidScoreValue(val)) {
        sheet[criterionId] = { kind: 'direct', points: val };
      }
    }
  }

  return sheet;
}

/**
 * Serializes a canonical CriterionScoreSheet back into the paired persistence shape
 * so backups and existing record contracts remain 100% lossless and unambiguous.
 */
export function serializeScoreSheet(sheet: CriterionScoreSheet): {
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
 * Applies a single criterion edit immutably to a CriterionScoreSheet,
 * guaranteeing that level and direct entries can never conflict or leave stale overrides.
 */
export function applyScoreSheetEdit(
  sheet: CriterionScoreSheet,
  action: ScoreSheetEditAction
): CriterionScoreSheet {
  const next: CriterionScoreSheet = { ...sheet };

  if (action.type === 'level') {
    next[action.criterionId] = { kind: 'level', levelPoints: action.points };
  } else if (action.type === 'direct') {
    if (action.directPoints === null || action.directPoints === undefined) {
      if (next[action.criterionId]?.kind === 'direct') {
        delete next[action.criterionId];
      }
    } else {
      next[action.criterionId] = {
        kind: 'direct',
        points: action.directPoints,
      };
    }
  } else if (action.type === 'clear') {
    delete next[action.criterionId];
  }

  return next;
}

/**
 * Merges a student's individual and group sheets cleanly when transitioning from group
 * authority to an individual edit (group scores take authority per criterion).
 */
export function seedIndividualSheetFromGroup(
  rubric: Rubric,
  existing: StudentEvaluation | undefined
): {
  nextScores: Record<string, number | null>;
  nextDirect: Record<string, number | null>;
} {
  const nextScores: Record<string, number | null> = {
    ...(existing?.criterionScores || {}),
    ...(existing?.groupCriterionScores || {}),
  };
  const nextDirect: Record<string, number | null> = {
    ...(existing?.directCriterionScores || {}),
    ...(existing?.groupDirectScores || {}),
  };

  for (const crit of rubric.criteria) {
    const grpHasDirect = isValidScoreValue(
      existing?.groupDirectScores?.[crit.id]
    );
    const grpHasLevel = isValidScoreValue(
      existing?.groupCriterionScores?.[crit.id]
    );
    if (grpHasLevel && !grpHasDirect) {
      delete nextDirect[crit.id];
    }
  }

  return { nextScores, nextDirect };
}

/**
 * Extracts individual and group canonical score sheets for a student evaluation.
 */
export function extractStudentScoreSheets(
  evaluation: StudentEvaluation | undefined
): {
  individualSheet: CriterionScoreSheet;
  groupSheet: CriterionScoreSheet;
  individualHasScores: boolean;
  groupHasScores: boolean;
  activeSource: 'individual' | 'group';
  effectiveSheet: CriterionScoreSheet;
} {
  const individualSheet = extractScoreSheet(
    evaluation?.criterionScores,
    evaluation?.directCriterionScores
  );
  const groupSheet = extractScoreSheet(
    evaluation?.groupCriterionScores,
    evaluation?.groupDirectScores
  );
  const individualHasScores = Object.keys(individualSheet).length > 0;
  const groupHasScores = Object.keys(groupSheet).length > 0;

  const preferGroup =
    evaluation?.activeScoreSource === 'group' ||
    (!individualHasScores && groupHasScores);

  return {
    individualSheet,
    groupSheet,
    individualHasScores,
    groupHasScores,
    activeSource: preferGroup ? 'group' : 'individual',
    effectiveSheet: preferGroup ? groupSheet : individualSheet,
  };
}

/**
 * Single authoritative builder for legacy persisted dual-score cache fields on StudentEvaluation.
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
 * Single authoritative builder for legacy persisted group dual-score cache fields.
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

export function getSheetEntry(
  sheet: CriterionScoreSheet,
  criterionId: string
): CriterionScoreEntry | undefined {
  return sheet[criterionId];
}
