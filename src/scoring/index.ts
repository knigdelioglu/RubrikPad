export type {
  PerformanceBand,
  CriterionScoreEntry,
  CriterionScoreSheet,
  ScoreSheetEditAction,
  OutputCriterionContribution,
  ScoreOutputSpec,
  RubricScoringProfile,
  EvaluatedCriterionContribution,
  EvaluatedOutput,
  RubricEvaluationResult,
} from './types.ts';

export {
  isValidScoreValue,
  extractScoreSheet,
  serializeScoreSheet,
  applyScoreSheetEdit,
  seedIndividualSheetFromGroup,
  extractStudentScoreSheets,
  deriveIndividualDualCacheFields,
  deriveGroupDualCacheFields,
  getSheetEntry,
} from './scoreSheet.ts';

export {
  OUTPUT_ID_PRIMARY,
  OUTPUT_ID_CONTENT,
  OUTPUT_ID_SPEAKING,
  OUTPUT_ID_BOOK,
  isDualBookSpeakingRubricProfile,
  isCompositeScoringRubric,
  resolveCriterionSection,
  getCriterionRawMaximum,
  resolveRubricScoringProfile,
  getOutputReportCriteria,
} from './profileResolver.ts';

export {
  resolvePerformanceBandAndLabel,
  resolveCriterionLevelRatio,
  getCriterionLevelPercentage,
  evaluateCriterionEntry,
  computeContributionEarned,
  evaluateOutputSpec,
  evaluateOutputCriterion,
  evaluateRubricSheet,
  evaluateRubric,
  evaluateSingleCriterionPoints,
} from './scoringEngine.ts';
