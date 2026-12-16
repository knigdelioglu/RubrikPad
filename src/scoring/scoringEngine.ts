import type {
  DualEvaluationResult,
  Rubric,
  RubricCriterion,
} from '../types.ts';
import type {
  CriterionScoreEntry,
  CriterionScoreSheet,
  EvaluatedCriterionContribution,
  EvaluatedOutput,
  OutputCriterionContribution,
  PerformanceBand,
  RubricEvaluationResult,
  RubricScoringProfile,
  ScoreOutputSpec,
} from './types.ts';
import {
  extractGroupScoreSheet,
  extractScoreSheet,
  isValidScoreValue,
} from './scoreSheet.ts';
import {
  OUTPUT_ID_BOOK,
  OUTPUT_ID_CONTENT,
  OUTPUT_ID_SPEAKING,
  getCriterionRawMaximum,
  getSecondaryOutputReweightedMeta,
  resolveCriterionSection,
  resolveRubricScoringProfile,
} from './profileResolver.ts';

export function resolvePerformanceBandAndLabel(scoreOutOf100: number): {
  performanceBand: 'Ornek' | 'Yetkin' | 'Gelismekte' | 'DestekGerekli';
  performanceLabel: string;
} {
  if (scoreOutOf100 >= 85) {
    return { performanceBand: 'Ornek', performanceLabel: 'Örnek Düzey' };
  }
  if (scoreOutOf100 >= 70) {
    return { performanceBand: 'Yetkin', performanceLabel: 'Yetkin' };
  }
  if (scoreOutOf100 >= 50) {
    return { performanceBand: 'Gelismekte', performanceLabel: 'Gelişmekte' };
  }
  return {
    performanceBand: 'DestekGerekli',
    performanceLabel: 'Destek Gerekli',
  };
}

/**
 * Resolves the normalized [0, 1] achievement ratio for a selected level score on a criterion.
 * Supports 5-level (0..4), 3-level MEB (Hayır=0, Kısmen=1, Evet=2), and percentage inputs (50, 100).
 */
export function resolveCriterionLevelRatio(
  criterion: RubricCriterion,
  selectedLevelPts: number
): number {
  const maxLevelPts = Math.max(...criterion.levels.map((l) => l.points), 1);
  if (selectedLevelPts <= 0) return 0;
  if (maxLevelPts === 2 && (selectedLevelPts === 50 || selectedLevelPts === 100)) {
    return selectedLevelPts / 100;
  }
  return Math.max(0, Math.min(1, selectedLevelPts / maxLevelPts));
}

export function getCriterionLevelPercentage(
  criterion: RubricCriterion,
  selectedLevelPts: number
): number {
  return Math.round(
    resolveCriterionLevelRatio(criterion, selectedLevelPts) * 100
  );
}

/**
 * Evaluates one criterion from a canonical CriterionScoreEntry, returning raw earned points
 * and raw level points (for rawPoints/maxRawPoints display).
 */
export function evaluateCriterionEntry(
  criterion: RubricCriterion,
  entry: CriterionScoreEntry | undefined
): {
  earnedPoints: number | null;
  exactEarnedPoints: number | null;
  rawLevelPoints: number;
  maxLevelPoints: number;
} {
  const maxLevelPoints = Math.max(...criterion.levels.map((l) => l.points), 1);
  const rawMax = getCriterionRawMaximum(criterion);

  if (!entry) {
    return {
      earnedPoints: null,
      exactEarnedPoints: null,
      rawLevelPoints: 0,
      maxLevelPoints,
    };
  }

  if (entry.kind === 'direct') {
    const clamped = Math.max(0, Math.min(rawMax, entry.points));
    const ratio = rawMax > 0 ? clamped / rawMax : 0;
    return {
      earnedPoints: clamped,
      exactEarnedPoints: clamped,
      rawLevelPoints: Math.round(ratio * maxLevelPoints * 100) / 100,
      maxLevelPoints,
    };
  }

  const ratio = resolveCriterionLevelRatio(criterion, entry.levelPoints);
  const rawLevelPoints =
    maxLevelPoints === 2 &&
    (entry.levelPoints === 50 || entry.levelPoints === 100)
      ? Math.round(ratio * maxLevelPoints * 100) / 100
      : entry.levelPoints;

  // 3-level MEB scales round half-points up to the next integer (Math.ceil)
  const exactEarnedPoints =
    maxLevelPoints === 2
      ? Math.ceil(ratio * rawMax)
      : ratio * rawMax;
  const earnedPoints =
    maxLevelPoints === 2
      ? Math.ceil(ratio * rawMax)
      : Math.round(ratio * rawMax * 100) / 100;

  return {
    earnedPoints,
    exactEarnedPoints,
    rawLevelPoints,
    maxLevelPoints,
  };
}

/**
 * Computes one criterion's earned contribution for a specific declarative OutputCriterionContribution.
 */
export function computeContributionEarned(
  criterion: RubricCriterion,
  contrib: OutputCriterionContribution,
  entry: CriterionScoreEntry | undefined,
  options?: { roundProportionalTo2Decimals?: boolean }
): number | null {
  const { earnedPoints, exactEarnedPoints } = evaluateCriterionEntry(
    criterion,
    entry
  );
  if (earnedPoints === null || exactEarnedPoints === null) {
    return null;
  }

  if (contrib.proportionalScale) {
    const { sectionRawTotal, targetTotal } = contrib.proportionalScale;
    const rawScaled =
      sectionRawTotal > 0 ? (earnedPoints / sectionRawTotal) * targetTotal : 0;
    return options?.roundProportionalTo2Decimals
      ? Math.round(rawScaled * 100) / 100
      : rawScaled;
  }

  const contribution =
    contrib.rawMaximum > 0
      ? (earnedPoints / contrib.rawMaximum) * contrib.maximum
      : 0;

  if (contrib.perCriterionRounding === 'ceil') {
    return Math.ceil(contribution - 1e-10);
  }

  // Standard 100-point rubrics sum exact unrounded values before final Math.round
  if (contrib.maximum === contrib.rawMaximum && !contrib.proportionalScale) {
    return exactEarnedPoints;
  }

  return contribution;
}

/**
 * Pure, generic evaluator for ANY declarative ScoreOutputSpec (standard 100p, content 70p,
 * speaking 100p, book presentation 100p, or any future custom multi-output rubric).
 */
export function evaluateOutputSpec(
  rubric: Rubric,
  spec: ScoreOutputSpec,
  sheet: CriterionScoreSheet
): EvaluatedOutput {
  let rawEarnedSum = 0;
  let totalMaxContribution = 0;
  let completedCount = 0;
  let requiredCount = 0;
  let completedRequiredCount = 0;
  const totalCount = spec.contributions.length;
  const criteriaResults: EvaluatedCriterionContribution[] = [];

  for (const contrib of spec.contributions) {
    const criterion = rubric.criteria[contrib.criterionIndex];
    if (!criterion) continue;

    totalMaxContribution += contrib.maximum;
    if (contrib.required) requiredCount += 1;

    const earned = computeContributionEarned(
      criterion,
      contrib,
      sheet[contrib.criterionId]
    );

    if (earned !== null) {
      completedCount += 1;
      if (contrib.required) completedRequiredCount += 1;
      rawEarnedSum += earned;
    }

    criteriaResults.push({
      criterionId: contrib.criterionId,
      criterionIndex: contrib.criterionIndex,
      maximum: contrib.maximum,
      earned,
      reportCode: contrib.reportCode,
    });
  }

  // Normalize standard outputs whose weights don't sum to maxScore
  const shouldNormalize =
    !spec.contributions.some((c) => Boolean(c.proportionalScale)) &&
    spec.finalRounding === 'round' &&
    totalMaxContribution > 0 &&
    Math.abs(totalMaxContribution - spec.maxScore) > 1e-6;

  const normalizedSum = shouldNormalize
    ? (rawEarnedSum / totalMaxContribution) * spec.maxScore
    : rawEarnedSum;

  const provisionalScore = Math.min(
    spec.maxScore,
    Math.max(
      0,
      spec.finalRounding === 'round'
        ? Math.round(normalizedSum)
        : normalizedSum
    )
  );

  const isComplete =
    totalCount > 0 &&
    completedRequiredCount === requiredCount &&
    (!spec.requireAllCriteria || completedCount === totalCount);

  const finalScore = isComplete ? provisionalScore : null;

  let performanceBand: PerformanceBand;
  let performanceLabel: string;
  if (completedCount === 0) {
    performanceBand = 'Baslanmadi';
    performanceLabel = 'Değerlendirilmedi';
  } else if (!isComplete) {
    performanceBand = 'Kismi';
    performanceLabel = `Eksik Ölçüt (${completedCount}/${totalCount})`;
  } else {
    const pct =
      spec.maxScore > 0 ? Math.round((provisionalScore / spec.maxScore) * 100) : 0;
    const band = resolvePerformanceBandAndLabel(pct);
    performanceBand = band.performanceBand;
    performanceLabel = band.performanceLabel;
  }

  return {
    id: spec.id,
    label: spec.label,
    maxScore: spec.maxScore,
    rawEarnedSum: normalizedSum,
    provisionalScore,
    finalScore,
    completedCount,
    totalCount,
    completedRequiredCount,
    requiredCount,
    isComplete,
    performanceBand,
    performanceLabel,
    criteria: criteriaResults,
  };
}

/**
 * Evaluates one criterion's contribution for a named output (used by PDF/CSV report builders).
 */
export function evaluateOutputCriterion(
  rubric: Rubric,
  criterionIndex: number,
  outputId: string,
  sheet: CriterionScoreSheet
): { maximum: number; earned: number | null; reportCode?: string } | null {
  const profile = resolveRubricScoringProfile(rubric);
  const spec = profile.outputs[outputId];
  if (!spec) return null;

  const contrib = spec.contributions.find(
    (c) => c.criterionIndex === criterionIndex
  );
  if (!contrib) return null;

  const criterion = rubric.criteria[criterionIndex];
  if (!criterion) return null;

  const earned = computeContributionEarned(
    criterion,
    contrib,
    sheet[contrib.criterionId],
    { roundProportionalTo2Decimals: true }
  );

  return {
    maximum: contrib.maximum,
    earned,
    reportCode: contrib.reportCode,
  };
}

/**
 * Projects a DualEvaluationResult purely from evaluated declarative outputs —
 * zero duplicated scoring math!
 */
function projectDualEvaluationResult(
  rubric: Rubric,
  profile: RubricScoringProfile,
  outputs: Record<string, EvaluatedOutput>
): DualEvaluationResult | undefined {
  const proj = profile.dualProjection;
  if (!proj) return undefined;

  const contentOut = outputs[proj.contentOutputId];
  const speakingOut = outputs[proj.speakingOutputId];
  const bookOut = outputs[proj.bookOutputId];
  if (!contentOut || !speakingOut || !bookOut) return undefined;

  const contentRawMax = contentOut.criteria.reduce((sum, item) => {
    const crit = rubric.criteria[item.criterionIndex];
    return crit ? sum + getCriterionRawMaximum(crit) : sum;
  }, 0);

  const speakingRawMax = speakingOut.criteria.reduce((sum, item) => {
    const crit = rubric.criteria[item.criterionIndex];
    return crit ? sum + getCriterionRawMaximum(crit) : sum;
  }, 0);

  const isWeightedDual = proj.mode !== 'legacy_v4_proportional';

  // Speaking contribution out of 30 inside Book Presentation output
  const contentIdSet = new Set(contentOut.criteria.map((c) => c.criterionId));
  const speakingContributionRaw = bookOut.criteria
    .filter((c) => !contentIdSet.has(c.criterionId))
    .reduce((sum, c) => sum + (c.earned ?? 0), 0);

  const speakingContributionOutOf30 = proj.wholeCriterionScores
    ? speakingContributionRaw
    : isWeightedDual
    ? Math.round(speakingContributionRaw)
    : Math.round(speakingContributionRaw * 10) / 10;

  const roundedContentEarned = Math.round(contentOut.rawEarnedSum * 100) / 100;
  const roundedSpeakingEarned =
    Math.round(speakingOut.rawEarnedSum * 100) / 100;

  return {
    isDualRubric: true,
    contentEarnedPoints: roundedContentEarned,
    contentScoreOutOf70: Math.min(
      70,
      Math.max(0, Math.round(contentOut.rawEarnedSum))
    ),
    contentMaxPoints: contentRawMax || 70,
    contentCompletedCount: contentOut.completedCount,
    completedContentCount: contentOut.completedCount,
    contentTotalCount: contentOut.totalCount,
    totalContentCount: contentOut.totalCount,
    isContentComplete: contentOut.isComplete,
    finalContentScoreOutOf70: contentOut.finalScore,
    speakingEarnedPoints: isWeightedDual
      ? Math.round(roundedSpeakingEarned)
      : roundedSpeakingEarned,
    speakingScoreOutOf100: speakingOut.provisionalScore,
    speakingMaxPoints: speakingRawMax || 100,
    speakingCompletedCount: speakingOut.completedCount,
    completedSpeakingCount: speakingOut.completedCount,
    speakingTotalCount: speakingOut.totalCount,
    totalSpeakingCount: speakingOut.totalCount,
    isSpeakingComplete: speakingOut.isComplete,
    finalSpeakingScoreOutOf100: speakingOut.finalScore,
    provisionalSpeakingScoreOutOf100: speakingOut.provisionalScore,
    speakingPerformanceLabel: speakingOut.performanceLabel,
    speakingContributionOutOf30,
    isBookPresentationComplete: bookOut.isComplete,
    finalBookPresentationScoreOutOf100: bookOut.finalScore,
    provisionalBookPresentationScoreOutOf100: bookOut.provisionalScore,
    bookPresentationPerformanceLabel: bookOut.performanceLabel,
  };
}

/**
 * Evaluates a canonical CriterionScoreSheet against a Rubric's declarative scoring profile.
 * Single authoritative entry point for all standard, dual, and custom composite rubrics.
 */
export function evaluateRubricSheet(
  rubric: Rubric,
  sheet: CriterionScoreSheet
): RubricEvaluationResult {
  const totalCriteriaCount = rubric.criteria.length;
  const profile = resolveRubricScoringProfile(rubric);

  let rawPoints = 0;
  let maxRawPoints = 0;
  let completedCriteriaCount = 0;

  for (const criterion of rubric.criteria) {
    const evalEntry = evaluateCriterionEntry(criterion, sheet[criterion.id]);
    maxRawPoints += evalEntry.maxLevelPoints;
    if (evalEntry.earnedPoints !== null) {
      completedCriteriaCount += 1;
      rawPoints += evalEntry.rawLevelPoints;
    }
  }

  const outputs: Record<string, EvaluatedOutput> = {};
  for (const outputId of profile.outputOrder) {
    const spec = profile.outputs[outputId];
    if (spec) {
      outputs[outputId] = evaluateOutputSpec(rubric, spec, sheet);
    }
  }

  const primaryOutput: EvaluatedOutput = outputs[profile.primaryOutputId] ?? {
    id: profile.primaryOutputId,
    label: 'Genel Puan',
    maxScore: 100,
    rawEarnedSum: 0,
    provisionalScore: 0,
    finalScore: null,
    completedCount: 0,
    totalCount: 0,
    completedRequiredCount: 0,
    requiredCount: 0,
    isComplete: false,
    performanceBand: 'Baslanmadi',
    performanceLabel: 'Değerlendirilmedi',
    criteria: [],
  };

  const dualResult = projectDualEvaluationResult(rubric, profile, outputs);

  if (totalCriteriaCount === 0 || completedCriteriaCount === 0) {
    return {
      scoreOutOf100: 0,
      finalScoreOutOf100: null,
      provisionalScoreOutOf100: 0,
      rawPoints: 0,
      maxRawPoints,
      completedCriteriaCount: 0,
      totalCriteriaCount,
      isComplete: false,
      performanceBand: 'Baslanmadi',
      performanceLabel: 'Değerlendirilmedi',
      outputs,
      primaryOutput,
      ...(dualResult ? { dualResult } : {}),
    };
  }

  const allRequiredOutputsComplete = profile.completionOutputIds.every(
    (id) => outputs[id]?.isComplete === true
  );

  if (!primaryOutput.isComplete) {
    return {
      scoreOutOf100: 0,
      finalScoreOutOf100: null,
      provisionalScoreOutOf100: primaryOutput.provisionalScore,
      rawPoints,
      maxRawPoints,
      completedCriteriaCount,
      totalCriteriaCount,
      isComplete: false,
      performanceBand: 'Kismi',
      performanceLabel: primaryOutput.performanceLabel,
      outputs,
      primaryOutput,
      ...(dualResult ? { dualResult } : {}),
    };
  }

  const scoreOutOf100 =
    primaryOutput.finalScore ?? primaryOutput.provisionalScore;
  const { performanceBand, performanceLabel } =
    resolvePerformanceBandAndLabel(scoreOutOf100);

  return {
    scoreOutOf100,
    finalScoreOutOf100: scoreOutOf100,
    provisionalScoreOutOf100: primaryOutput.provisionalScore,
    rawPoints,
    maxRawPoints,
    completedCriteriaCount,
    totalCriteriaCount,
    isComplete: allRequiredOutputsComplete,
    performanceBand,
    performanceLabel,
    outputs,
    primaryOutput,
    ...(dualResult ? { dualResult } : {}),
  };
}

/**
 * Convenience bridge accepting legacy paired maps and delegating directly to evaluateRubricSheet.
 */
export function evaluateRubric(
  rubric: Rubric,
  criterionScores: Record<string, number | null | undefined>,
  directCriterionScores?: Record<string, number | null | undefined>
): RubricEvaluationResult {
  const sheet = extractScoreSheet(criterionScores, directCriterionScores);
  return evaluateRubricSheet(rubric, sheet);
}

/**
 * Convenience helper for single-criterion earned points (preserving exact semantics).
 */
export function evaluateSingleCriterionPoints(
  criterion: RubricCriterion,
  selectedLevelPts: number | null | undefined,
  directPts?: number | null | undefined
): number | null {
  const entry: CriterionScoreEntry | undefined = isValidScoreValue(directPts)
    ? { kind: 'direct', points: directPts }
    : isValidScoreValue(selectedLevelPts)
    ? { kind: 'level', levelPoints: selectedLevelPts }
    : undefined;
  return evaluateCriterionEntry(criterion, entry).earnedPoints;
}

/**
 * Evaluates a StudentGroup directly from its canonical CriterionScoreSheet.
 */
export function evaluateGroupScoreSheet(
  rubric: Rubric,
  group: import('../types.ts').StudentGroup | null | undefined
): RubricEvaluationResult {
  const sheet = extractGroupScoreSheet(group);
  return evaluateRubricSheet(rubric, sheet);
}

/**
 * Declarative helper for UI criterion cards: returns the secondary output's evaluated
 * contribution ONLY when the rubric profile assigns a re-weighted schedule to that output.
 */
export function evaluateSecondaryOutputContribution(
  rubric: Rubric | null | undefined,
  criterionIndex: number,
  sheet: CriterionScoreSheet
): {
  outputId: string;
  outputLabel: string;
  maximum: number;
  earned: number | null;
} | null {
  if (!rubric) return null;
  const meta = getSecondaryOutputReweightedMeta(rubric, criterionIndex);
  if (!meta) return null;
  const evaluated = evaluateOutputCriterion(
    rubric,
    criterionIndex,
    meta.outputId,
    sheet
  );
  if (!evaluated) return null;
  return {
    outputId: meta.outputId,
    outputLabel: meta.outputLabel,
    maximum: evaluated.maximum,
    earned: evaluated.earned,
  };
}

/**
 * Declarative progress-history criterion breakdown builder driven purely by the rubric's
 * compiled scoring profile (eliminates version/mode conditionals in analytics).
 */
export function evaluateProgressBreakdownCriteria(
  rubric: Rubric,
  sheet: CriterionScoreSheet
): Array<{
  criterionTitle: string;
  scorePercent: number;
  selectedPoints: number;
  maxPoints: number;
  section: import('../types.ts').RubricCriterionSection | null;
}> {
  const profile = resolveRubricScoringProfile(rubric);
  const usePrimaryOutputSubset =
    profile.kind === 'composite' &&
    Boolean(profile.dualProjection?.bookUsesThreeSpeakingCriteria);

  return rubric.criteria.flatMap((c, idx) => {
    const section = resolveCriterionSection(c, idx, rubric);
    if (usePrimaryOutputSubset) {
      const reportCriterion = evaluateOutputCriterion(
        rubric,
        idx,
        profile.primaryOutputId,
        sheet
      );
      if (!reportCriterion) return [];
      const maxPoints = reportCriterion.maximum;
      const selectedPoints =
        reportCriterion.earned !== null ? reportCriterion.earned : 0;
      const scorePercent =
        maxPoints > 0 ? Math.round((selectedPoints / maxPoints) * 100) : 0;
      return [
        {
          criterionTitle: c.title,
          scorePercent,
          selectedPoints,
          maxPoints,
          section,
        },
      ];
    }

    const maxPoints = getCriterionRawMaximum(c);
    const earned = evaluateCriterionEntry(c, sheet[c.id]).earnedPoints;
    const selectedPoints = earned !== null ? earned : 0;
    const scorePercent =
      maxPoints > 0 ? Math.round((selectedPoints / maxPoints) * 100) : 0;
    return [
      {
        criterionTitle: c.title,
        scorePercent,
        selectedPoints,
        maxPoints,
        section,
      },
    ];
  });
}

export { OUTPUT_ID_BOOK, OUTPUT_ID_CONTENT, OUTPUT_ID_SPEAKING };

