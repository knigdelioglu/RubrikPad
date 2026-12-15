import type { DualEvaluationResult } from '../types.ts';

export type PerformanceBand =
  | 'Ornek'
  | 'Yetkin'
  | 'Gelismekte'
  | 'DestekGerekli'
  | 'Kismi'
  | 'Baslanmadi';

/**
 * Single Source of Truth for one criterion's assigned score.
 * A criterion is either unscored (absent from the sheet), scored via a rubric level,
 * or scored via a precision direct point override — never ambiguously both.
 */
export type CriterionScoreEntry =
  | { kind: 'level'; levelPoints: number }
  | { kind: 'direct'; points: number };

export type CriterionScoreSheet = Record<string, CriterionScoreEntry>;

export type ScoreSheetEditAction =
  | { type: 'level'; criterionId: string; points: number }
  | { type: 'direct'; criterionId: string; directPoints: number | null }
  | { type: 'clear'; criterionId: string };

/**
 * Declarative specification for how a single criterion contributes to an output score.
 */
export interface OutputCriterionContribution {
  criterionId: string;
  criterionIndex: number;
  /** Maximum points this criterion contributes to this output (e.g., 20, 10, 5) */
  maximum: number;
  /** Criterion's own raw maxPoints/weight used to normalize earned raw points */
  rawMaximum: number;
  /** Whether scoring this criterion is required to finalize this output */
  required: boolean;
  /** Per-criterion rounding before summing ('ceil' for whole-point MEB profiles, 'none' for raw sum) */
  perCriterionRounding: 'ceil' | 'none';
  /** Optional proportional scaling factor (e.g., legacy v4 70/30 proportional scaling) */
  proportionalScale?: {
    sectionRawTotal: number;
    targetTotal: number;
  };
  /** Optional display code for reports (e.g., 'K1', 'K5', 'S1') */
  reportCode?: string;
}

/**
 * Declarative specification for one computed score output of a rubric.
 * A standard rubric has 1 output ('primary', maxScore 100).
 * A composite rubric (e.g. Book Presentation + Speaking Exam, or any custom MEB multi-output rubric)
 * declares 2+ outputs computed from the exact same CriterionScoreSheet.
 */
export interface ScoreOutputSpec {
  id: string;
  label: string;
  maxScore: number;
  finalRounding: 'round' | 'none';
  /** If true, every contribution (not just required ones) must be scored to finalize */
  requireAllCriteria: boolean;
  contributions: OutputCriterionContribution[];
}

export interface RubricScoringProfile {
  kind: 'standard' | 'composite';
  primaryOutputId: string;
  /** Output IDs that must all be complete for the overall evaluation session to be marked complete */
  completionOutputIds: string[];
  outputOrder: string[];
  outputs: Record<string, ScoreOutputSpec>;
  /** Optional legacy metadata for projecting DualEvaluationResult without duplicating rules */
  dualProjection?: {
    mode: 'legacy_v4_proportional' | 'weighted_v5' | 'weighted_v6' | 'weighted_v7' | 'weighted_v8';
    contentOutputId: string;
    speakingOutputId: string;
    bookOutputId: string;
    bookUsesThreeSpeakingCriteria: boolean;
    wholeCriterionScores: boolean;
  };
}

export interface EvaluatedCriterionContribution {
  criterionId: string;
  criterionIndex: number;
  maximum: number;
  earned: number | null;
  reportCode?: string;
}

export interface EvaluatedOutput {
  id: string;
  label: string;
  maxScore: number;
  rawEarnedSum: number;
  provisionalScore: number;
  finalScore: number | null;
  completedCount: number;
  totalCount: number;
  completedRequiredCount: number;
  requiredCount: number;
  isComplete: boolean;
  performanceBand: PerformanceBand;
  performanceLabel: string;
  criteria: EvaluatedCriterionContribution[];
}

export interface RubricEvaluationResult {
  scoreOutOf100: number;
  finalScoreOutOf100: number | null;
  provisionalScoreOutOf100: number;
  rawPoints: number;
  maxRawPoints: number;
  completedCriteriaCount: number;
  totalCriteriaCount: number;
  isComplete: boolean;
  performanceBand: PerformanceBand;
  performanceLabel: string;
  outputs: Record<string, EvaluatedOutput>;
  primaryOutput: EvaluatedOutput;
  dualResult?: DualEvaluationResult;
}
