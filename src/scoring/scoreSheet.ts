import type { Rubric, StudentEvaluation, StudentGroup } from '../types.ts';
import type {
  CriterionScoreEntry,
  CriterionScoreSheet,
  ScoreSheetEditAction,
} from './types.ts';
import {
  deriveGroupDualCacheFields,
  deriveIndividualDualCacheFields,
  hydrateScoreSheetFromLegacy,
  isValidLegacyScoreValue,
  readGroupScoreSheet,
  readIndividualScoreSheet,
  readMemberGroupScoreSheet,
  serializeScoreSheetToLegacyMaps,
} from './legacyAdapter.ts';

/**
 * Checks whether a score value is a valid assigned number (0 is valid; null/undefined/NaN/Infinity is unscored).
 */
export function isValidScoreValue(val: unknown): val is number {
  return isValidLegacyScoreValue(val);
}

/**
 * Builds a canonical single-source-of-truth CriterionScoreSheet from legacy paired maps.
 * Delegates to the boundary adapter (`legacyAdapter.ts`).
 */
export function extractScoreSheet(
  criterionScores?: Record<string, number | null | undefined>,
  directCriterionScores?: Record<string, number | null | undefined>
): CriterionScoreSheet {
  return hydrateScoreSheetFromLegacy(criterionScores, directCriterionScores);
}

/**
 * Serializes a canonical CriterionScoreSheet back into the paired persistence shape.
 * Delegates to the boundary adapter (`legacyAdapter.ts`).
 */
export function serializeScoreSheet(sheet: CriterionScoreSheet): {
  criterionScores: Record<string, number | null>;
  directCriterionScores: Record<string, number | null>;
} {
  return serializeScoreSheetToLegacyMaps(sheet);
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
 * Merges an individual sheet with a group sheet when transitioning from group
 * authority to an individual edit (group entries take authority per criterion).
 */
export function mergeIndividualWithGroupSheet(
  individualSheet: CriterionScoreSheet,
  groupSheet: CriterionScoreSheet
): CriterionScoreSheet {
  return {
    ...individualSheet,
    ...groupSheet,
  };
}

/**
 * Compares two canonical CriterionScoreSheets across a rubric's criteria.
 */
export function areScoreSheetsEqualForRubric(
  rubric: Rubric,
  a: CriterionScoreSheet,
  b: CriterionScoreSheet
): boolean {
  for (const crit of rubric.criteria) {
    const entryA = a[crit.id];
    const entryB = b[crit.id];
    if (!entryA && !entryB) continue;
    if (!entryA || !entryB) return false;
    if (entryA.kind !== entryB.kind) return false;
    if (entryA.kind === 'direct' && entryB.kind === 'direct') {
      if (entryA.points !== entryB.points) return false;
    } else if (entryA.kind === 'level' && entryB.kind === 'level') {
      if (entryA.levelPoints !== entryB.levelPoints) return false;
    }
  }
  return true;
}

/**
 * @deprecated Prefer `mergeIndividualWithGroupSheet` operating directly on CriterionScoreSheet.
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
 * Always prefers canonical `scoreSheet` / `groupScoreSheet`, falling back to legacy maps
 * solely via `legacyAdapter.ts`.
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
  const individualSheet = readIndividualScoreSheet(evaluation);
  const groupSheet = readMemberGroupScoreSheet(evaluation);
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
 * Extracts a group's canonical CriterionScoreSheet.
 */
export function extractGroupScoreSheet(
  group: StudentGroup | null | undefined
): CriterionScoreSheet {
  return readGroupScoreSheet(group);
}

export function getSheetEntry(
  sheet: CriterionScoreSheet,
  criterionId: string
): CriterionScoreEntry | undefined {
  return sheet[criterionId];
}

export { deriveIndividualDualCacheFields, deriveGroupDualCacheFields };
