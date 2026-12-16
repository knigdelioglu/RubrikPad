import type {
  Rubric,
  RubricCriterion,
  RubricCriterionSection,
} from '../types.ts';
import type {
  OutputCriterionContribution,
  RubricScoringProfile,
  ScoreOutputSpec,
} from './types.ts';

export const OUTPUT_ID_PRIMARY = 'primary';
export const OUTPUT_ID_CONTENT = 'content';
export const OUTPUT_ID_SPEAKING = 'speaking_exam';
export const OUTPUT_ID_BOOK = 'book_presentation';

/**
 * Determines whether a rubric uses the dual book-presentation & speaking composite structure.
 */
export function isDualBookSpeakingRubricProfile(
  rubric: Rubric | null | undefined
): boolean {
  if (!rubric || !Array.isArray(rubric.criteria)) return false;
  if (rubric.scoringProfile?.kind === 'composite') {
    return Boolean(rubric.scoringProfile.dualProjection);
  }
  if (rubric.scoringMode === 'standard_100') return false;
  if (rubric.scoringMode === 'dual_weighted_book_and_speaking') return true;
  if (rubric.scoringMode === 'dual_book_and_speaking') return true;
  const hasContent = rubric.criteria.some((c) => c.section === 'content');
  const hasSpeaking = rubric.criteria.some((c) => c.section === 'speaking');
  return hasContent && hasSpeaking;
}

/**
 * Determines whether a rubric produces multiple composite outputs (either via explicit
 * declarative `scoringProfile` or built-in dual scoring mode).
 */
export function isCompositeScoringRubric(
  rubric: Rubric | null | undefined
): boolean {
  if (!rubric || !Array.isArray(rubric.criteria)) return false;
  if (rubric.scoringProfile) {
    return rubric.scoringProfile.kind === 'composite';
  }
  return isDualBookSpeakingRubricProfile(rubric);
}

/**
 * Resolves a criterion's section ('content' | 'speaking') for dual rubrics.
 */
export function resolveCriterionSection(
  criterion: RubricCriterion,
  index?: number,
  rubric?: Rubric | null
): RubricCriterionSection | null {
  if (criterion.section === 'content' || criterion.section === 'speaking') {
    return criterion.section;
  }
  if (rubric && isDualBookSpeakingRubricProfile(rubric)) {
    const cat = (criterion.category || '').toLocaleLowerCase('tr-TR');
    if (cat.includes('konuşma') || cat.includes('sözlü')) {
      return 'speaking';
    }
    if (
      cat.includes('içerik') ||
      cat.includes('içeriği') ||
      cat.includes('eser')
    ) {
      return 'content';
    }
    if (typeof index === 'number') {
      return index < 4 ? 'content' : 'speaking';
    }
  }
  return null;
}

export function getCriterionRawMaximum(criterion: RubricCriterion): number {
  return typeof criterion.maxPoints === 'number' && criterion.maxPoints > 0
    ? criterion.maxPoints
    : criterion.weight;
}

/**
 * Compiles any Rubric (standard 100-point, custom declarative `scoringProfile`, or
 * historical v4/v5/v6/v7/v8 dual book & speaking rubrics) into ONE normalized,
 * declarative RubricScoringProfile.
 *
 * All version-specific weighting tables live ONLY in this compiler — never duplicated
 * in evaluators, UI components, or PDF generators.
 */
export function resolveRubricScoringProfile(
  rubric: Rubric
): RubricScoringProfile {
  if (rubric.scoringProfile) {
    return rubric.scoringProfile;
  }

  const criteria = Array.isArray(rubric.criteria) ? rubric.criteria : [];

  if (!isDualBookSpeakingRubricProfile(rubric)) {
    const contributions: OutputCriterionContribution[] = criteria.map(
      (criterion, index) => {
        const rawMaximum = getCriterionRawMaximum(criterion);
        return {
          criterionId: criterion.id,
          criterionIndex: index,
          maximum: rawMaximum,
          rawMaximum,
          required: criterion.required !== false,
          perCriterionRounding: 'none',
          reportCode: `K${index + 1}`,
        };
      }
    );

    const primaryOutput: ScoreOutputSpec = {
      id: OUTPUT_ID_PRIMARY,
      label: 'Genel Puan',
      maxScore: 100,
      finalRounding: 'round',
      requireAllCriteria: true,
      contributions,
    };

    return {
      kind: 'standard',
      primaryOutputId: OUTPUT_ID_PRIMARY,
      completionOutputIds: [OUTPUT_ID_PRIMARY],
      outputOrder: [OUTPUT_ID_PRIMARY],
      outputs: {
        [OUTPUT_ID_PRIMARY]: primaryOutput,
      },
    };
  }

  // Dual Book Presentation + Speaking Exam declarative profile compilation
  const weightedDual = rubric.scoringMode === 'dual_weighted_book_and_speaking';
  const version = rubric.version ?? 0;
  const wholeCriterionScores = weightedDual && version >= 6;
  const bookUsesThreeSpeakingCriteria = weightedDual && version >= 7;
  const speakingIncludesContentK1 = weightedDual && version < 8;
  const perCriterionRounding: 'ceil' | 'none' = wholeCriterionScores
    ? 'ceil'
    : 'none';
  const finalRounding: 'round' | 'none' = wholeCriterionScores
    ? 'none'
    : 'round';

  const contentRawTotal = criteria.reduce((sum, crit, idx) => {
    const sec =
      resolveCriterionSection(crit, idx, rubric) ||
      (idx < 4 ? 'content' : 'speaking');
    return sec === 'content' ? sum + getCriterionRawMaximum(crit) : sum;
  }, 0);

  const speakingRawTotal = criteria.reduce((sum, crit, idx) => {
    const sec =
      resolveCriterionSection(crit, idx, rubric) ||
      (idx < 4 ? 'content' : 'speaking');
    return sec === 'speaking' ? sum + getCriterionRawMaximum(crit) : sum;
  }, 0);

  const contentContributions: OutputCriterionContribution[] = [];
  const speakingContributions: OutputCriterionContribution[] = [];
  const bookContributions: OutputCriterionContribution[] = [];

  const legacyWeightedSpeakingWeights = [15, 20, 20, 15, 15, 5];
  let speakingIdx = 0;

  criteria.forEach((criterion, index) => {
    const sec =
      resolveCriterionSection(criterion, index, rubric) ||
      (index < 4 ? 'content' : 'speaking');
    const rawMaximum = getCriterionRawMaximum(criterion);
    const required = criterion.required !== false;

    if (sec === 'content') {
      const scaledContentMax =
        !weightedDual && contentRawTotal > 0 && contentRawTotal !== 70
          ? Math.round((rawMaximum / contentRawTotal) * 70 * 100) / 100
          : rawMaximum;
      const contentEntry: OutputCriterionContribution = {
        criterionId: criterion.id,
        criterionIndex: index,
        maximum: scaledContentMax,
        rawMaximum,
        required,
        perCriterionRounding,
        proportionalScale:
          !weightedDual && contentRawTotal > 0 && contentRawTotal !== 70
            ? { sectionRawTotal: contentRawTotal, targetTotal: 70 }
            : undefined,
        reportCode: `K${index + 1}`,
      };
      contentContributions.push(contentEntry);
      bookContributions.push(contentEntry);

      if (speakingIncludesContentK1 && index === 0) {
        speakingContributions.push({
          criterionId: criterion.id,
          criterionIndex: index,
          maximum: 10,
          rawMaximum,
          required,
          perCriterionRounding,
          reportCode: 'K1',
        });
      }
    } else {
      const currentSpeakingIndex = speakingIdx;
      speakingIdx += 1;

      if (weightedDual) {
        // Speaking exam output contribution
        const speakingMax =
          version >= 8
            ? rawMaximum
            : legacyWeightedSpeakingWeights[currentSpeakingIndex];
        if (typeof speakingMax === 'number' && speakingMax > 0) {
          speakingContributions.push({
            criterionId: criterion.id,
            criterionIndex: index,
            maximum: speakingMax,
            rawMaximum,
            required,
            perCriterionRounding,
            reportCode: `K${index + 1}`,
          });
        }

        // Book presentation speaking contribution (30 points total)
        const bookSpeakingMax = bookUsesThreeSpeakingCriteria
          ? currentSpeakingIndex < 3
            ? 10
            : undefined
          : 5;
        if (typeof bookSpeakingMax === 'number' && bookSpeakingMax > 0) {
          bookContributions.push({
            criterionId: criterion.id,
            criterionIndex: index,
            maximum: bookSpeakingMax,
            rawMaximum,
            required,
            perCriterionRounding,
            reportCode: `K${index + 1}`,
          });
        }
      } else {
        // Legacy v4 proportional dual mode (Speaking 100 -> 30% contribution to Book)
        const speakingMax =
          speakingRawTotal > 0
            ? Math.round((rawMaximum / speakingRawTotal) * 100 * 100) / 100
            : rawMaximum;
        speakingContributions.push({
          criterionId: criterion.id,
          criterionIndex: index,
          maximum: speakingMax,
          rawMaximum,
          required,
          perCriterionRounding: 'none',
          proportionalScale:
            speakingRawTotal > 0
              ? { sectionRawTotal: speakingRawTotal, targetTotal: 100 }
              : undefined,
          reportCode: `S${currentSpeakingIndex + 1}`,
        });

        const bookSpeakingMax =
          speakingRawTotal > 0
            ? Math.round((rawMaximum / speakingRawTotal) * 30 * 100) / 100
            : Math.round(rawMaximum * 0.3 * 100) / 100;
        bookContributions.push({
          criterionId: criterion.id,
          criterionIndex: index,
          maximum: bookSpeakingMax,
          rawMaximum,
          required,
          perCriterionRounding: 'none',
          proportionalScale:
            speakingRawTotal > 0
              ? { sectionRawTotal: speakingRawTotal, targetTotal: 30 }
              : undefined,
          reportCode: `K${index + 1}`,
        });
      }
    }
  });

  const dualMode: NonNullable<RubricScoringProfile['dualProjection']>['mode'] =
    !weightedDual
      ? 'legacy_v4_proportional'
      : version >= 8
      ? 'weighted_v8'
      : version >= 7
      ? 'weighted_v7'
      : version >= 6
      ? 'weighted_v6'
      : 'weighted_v5';

  const contentSpec: ScoreOutputSpec = {
    id: OUTPUT_ID_CONTENT,
    label: 'Kitap İçeriği',
    maxScore: 70,
    finalRounding,
    requireAllCriteria: true,
    contributions: contentContributions,
  };

  const speakingSpec: ScoreOutputSpec = {
    id: OUTPUT_ID_SPEAKING,
    label: 'Konuşma Sınavı Notu',
    maxScore: 100,
    finalRounding,
    requireAllCriteria: true,
    contributions: speakingContributions,
  };

  const bookSpec: ScoreOutputSpec = {
    id: OUTPUT_ID_BOOK,
    label: 'Kitap Sunumu Notu',
    maxScore: 100,
    finalRounding,
    requireAllCriteria: true,
    contributions: bookContributions,
  };

  return {
    kind: 'composite',
    primaryOutputId: OUTPUT_ID_BOOK,
    completionOutputIds: [OUTPUT_ID_BOOK, OUTPUT_ID_SPEAKING],
    outputOrder: [OUTPUT_ID_BOOK, OUTPUT_ID_SPEAKING, OUTPUT_ID_CONTENT],
    outputs: {
      [OUTPUT_ID_CONTENT]: contentSpec,
      [OUTPUT_ID_SPEAKING]: speakingSpec,
      [OUTPUT_ID_BOOK]: bookSpec,
    },
    dualProjection: {
      mode: dualMode,
      contentOutputId: OUTPUT_ID_CONTENT,
      speakingOutputId: OUTPUT_ID_SPEAKING,
      bookOutputId: OUTPUT_ID_BOOK,
      bookUsesThreeSpeakingCriteria,
      wholeCriterionScores,
    },
  };
}

/**
 * Declarative query for report generators (PDF, CSV, Preview) to get the exact criteria,
 * indices, report codes, and maximum contributions for any output without duplicating version logic.
 */
export function getOutputReportCriteria(
  rubric: Rubric,
  outputId: string
): Array<{
  criterion: RubricCriterion;
  index: number;
  maximum: number;
  reportCode: string;
}> {
  const profile = resolveRubricScoringProfile(rubric);
  const spec = profile.outputs[outputId] ?? profile.outputs[profile.primaryOutputId];
  if (!spec) return [];

  const result: Array<{
    criterion: RubricCriterion;
    index: number;
    maximum: number;
    reportCode: string;
  }> = [];

  for (const contrib of spec.contributions) {
    const criterion = rubric.criteria[contrib.criterionIndex];
    if (!criterion) continue;
    result.push({
      criterion,
      index: contrib.criterionIndex,
      maximum: contrib.maximum,
      reportCode: contrib.reportCode || `K${contrib.criterionIndex + 1}`,
    });
  }

  return result;
}

/**
 * Declarative profile validation — enforces structural & point-total invariants purely
 * from the compiled RubricScoringProfile so `validateRubric` contains zero rubric-specific
 * mode/version branches.
 */
export function validateRubricScoringProfile(rubric: Rubric): string[] {
  const errors: string[] = [];
  const profile = resolveRubricScoringProfile(rubric);

  if (profile.kind === 'standard') {
    const totalWeight = rubric.criteria.reduce((sum, c) => {
      const w = Number(c.weight);
      return Number.isFinite(w) && w > 0 ? sum + w : sum;
    }, 0);
    const totalPoints = rubric.criteria.reduce((sum, c) => {
      const p = Number(c.maxPoints ?? c.weight);
      return Number.isFinite(p) && p > 0 ? sum + p : sum;
    }, 0);

    if (Math.round(totalWeight * 100) / 100 !== 100) {
      errors.push(`Toplam ağırlık %100 olmalıdır (Şu an: %${totalWeight}).`);
    }
    if (Math.round(totalPoints * 100) / 100 !== 100) {
      errors.push(`Toplam kriter puanı 100 olmalıdır (Şu an: ${totalPoints} Puan).`);
    }
    return errors;
  }

  // Composite / dual profile structural validation
  const proj = profile.dualProjection;
  if (proj) {
    if (proj.mode !== 'legacy_v4_proportional') {
      const contentCount = rubric.criteria.filter(
        (c, i) => resolveCriterionSection(c, i, rubric) === 'content'
      ).length;
      const speakingCount = rubric.criteria.filter(
        (c, i) => resolveCriterionSection(c, i, rubric) === 'speaking'
      ).length;
      const orderedCorrectly = rubric.criteria.every(
        (c, i) =>
          resolveCriterionSection(c, i, rubric) === (i < 4 ? 'content' : 'speaking')
      );
      if (
        rubric.criteria.length !== 10 ||
        resolveCriterionSection(rubric.criteria[0], 0, rubric) !== 'content' ||
        contentCount !== 4 ||
        speakingCount !== 6 ||
        !orderedCorrectly
      ) {
        errors.push(
          'Bu puanlama modeli K1 ilk ölçüt olmak üzere dört içerik ve altı konuşma ölçütü gerektirir.'
        );
      }
    }

    let contentWeight = 0;
    let contentPoints = 0;
    let speakingWeight = 0;
    let speakingPoints = 0;
    rubric.criteria.forEach((crit, idx) => {
      const w = Number(crit.weight);
      const p = Number(crit.maxPoints ?? crit.weight);
      const sec = resolveCriterionSection(crit, idx, rubric);
      if (Number.isFinite(w) && w > 0) {
        if (sec === 'content') contentWeight += w;
        if (sec === 'speaking') speakingWeight += w;
      }
      if (Number.isFinite(p) && p > 0) {
        if (sec === 'content') contentPoints += p;
        if (sec === 'speaking') speakingPoints += p;
      }
    });

    if (
      Math.round(contentPoints * 100) / 100 !== 70 ||
      Math.round(contentWeight * 100) / 100 !== 70
    ) {
      errors.push(
        `Kitap içeriği bölümü toplam 70 puan olmalıdır (Şu an: ${contentPoints} Puan).`
      );
    }
    if (
      Math.round(speakingPoints * 100) / 100 !== 100 ||
      Math.round(speakingWeight * 100) / 100 !== 100
    ) {
      errors.push(
        `Ortak konuşma değerlendirmesi bölümü toplam 100 puan olmalıdır (Şu an: ${speakingPoints} Puan).`
      );
    }
    return errors;
  }

  // Generic custom composite profile: verify each declared output's contributions sum to maxScore
  for (const outputId of profile.outputOrder) {
    const spec = profile.outputs[outputId];
    if (!spec) continue;
    const sum = spec.contributions.reduce((acc, c) => acc + c.maximum, 0);
    if (Math.round(sum * 100) / 100 !== spec.maxScore) {
      errors.push(
        `${spec.label} çıktısı toplam ${spec.maxScore} puan olmalıdır (Şu an: ${sum} Puan).`
      );
    }
  }
  return errors;
}

/**
 * Declarative summary for UI banners (e.g. RubricBuilder) derived purely from
 * `RubricScoringProfile`, avoiding version/mode conditionals in React components.
 */
export function describeScoringProfile(rubric: Rubric): {
  title: string;
  summary: string;
  badges: Array<{ label: string; tone: 'primary' | 'secondary' }>;
} | null {
  const profile = resolveRubricScoringProfile(rubric);
  if (profile.kind !== 'composite') return null;

  const proj = profile.dualProjection;
  if (!proj) {
    const badges = profile.outputOrder
      .map((id, idx) => {
        const spec = profile.outputs[id];
        if (!spec) return null;
        return {
          label: `${spec.label}: ${spec.maxScore} Puan`,
          tone: (idx === 0 ? 'primary' : 'secondary') as 'primary' | 'secondary',
        };
      })
      .filter((b): b is { label: string; tone: 'primary' | 'secondary' } => b !== null);
    return {
      title: 'Çok Çıktılı Puanlama Profili:',
      summary: `${badges.length} farklı sonuç tek değerlendirmeden hesaplanır.`,
      badges,
    };
  }

  const speakingSpec = profile.outputs[proj.speakingOutputId];
  const speakingWeightsText = speakingSpec
    ? speakingSpec.contributions.map((c) => c.maximum).join(', ')
    : '';

  if (proj.mode === 'weighted_v8') {
    return {
      title: 'Tek Değerlendirme, İki Sonuç Sistemi:',
      summary: `Kitap notunda K1–K4 70, K5–K7 onar puandır. Konuşma notunda K5–K10 sırasıyla ${speakingWeightsText} puandır.`,
      badges: [
        { label: 'Kitap: İçerik 70 + Sunum 30', tone: 'primary' },
        { label: `Konuşma: ${speakingSpec?.contributions.length ?? 6} ölçüt 100`, tone: 'secondary' },
      ],
    };
  }

  if (proj.mode === 'weighted_v7') {
    const nonK1Weights = speakingSpec
      ? speakingSpec.contributions.slice(1).map((c) => c.maximum).join(', ')
      : '15, 20, 20, 15, 15, 5';
    return {
      title: 'Tek Değerlendirme, İki Sonuç Sistemi:',
      summary: `Kitap notunda K1–K4 70, K5–K7 onar puandır. K8–K10 yalnızca konuşma sınavında kullanılır. Konuşma notunda K1 10, K5–K10 sırasıyla ${nonK1Weights} puandır.`,
      badges: [
        { label: 'Kitap: İçerik 70 + Sunum 30', tone: 'primary' },
        { label: 'Konuşma: K1 10 + Konuşma 90', tone: 'secondary' },
      ],
    };
  }

  if (proj.mode === 'weighted_v6' || proj.mode === 'weighted_v5') {
    const nonK1Weights = speakingSpec
      ? speakingSpec.contributions.slice(1).map((c) => c.maximum).join(', ')
      : '15, 20, 20, 15, 15, 5';
    return {
      title: 'Tek Değerlendirme, İki Sonuç Sistemi:',
      summary: `Kitap notunda K5–K10 beşer puandır; konuşma notunda K1 10, K5–K10 sırasıyla ${nonK1Weights} puandır.`,
      badges: [
        { label: 'Kitap: İçerik 70 + Sunum 30', tone: 'primary' },
        { label: 'Konuşma: K1 10 + Konuşma 90', tone: 'secondary' },
      ],
    };
  }

  return {
    title: 'Tek Değerlendirme, İki Sonuç Sistemi:',
    summary: 'Dört içerik ve altı konuşma ölçütü birer kez puanlanır.',
    badges: [
      { label: 'Kitap: İçerik 70 + Konuşmanın %30’u', tone: 'primary' },
      { label: `Konuşma: ${speakingSpec?.contributions.length ?? 6} ölçüt 100`, tone: 'secondary' },
    ],
  };
}

/**
 * Declarative legend note lines for PDF/printed reports of any output — isolates
 * re-weighted output explanations strictly inside the profile resolver.
 */
export function getOutputReportLegendNotes(
  rubric: Rubric,
  outputId: string
): string[] {
  const profile = resolveRubricScoringProfile(rubric);
  const spec = profile.outputs[outputId];
  if (!spec) return [];

  const hasReweightedContributions = spec.contributions.some(
    (c) => !c.proportionalScale && c.maximum !== c.rawMaximum
  );
  if (!hasReweightedContributions) return [];

  const notes: string[] = [];
  const weightsSummary = spec.contributions
    .map((c) => `${c.reportCode || `K${c.criterionIndex + 1}`} ${c.maximum}`)
    .join(', ');
  notes.push(`${spec.label.replace(/\s+Notu$/i, '')} notu ağırlıkları: ${weightsSummary}.`);

  const hasWholeRounding = spec.contributions.some(
    (c) => c.perCriterionRounding === 'ceil'
  );
  if (hasWholeRounding) {
    notes.push('Kısmen düzeyi: 5 puanlık ölçütte 3, 15 puanlık ölçütte 8 puan.');
  }

  return notes;
}

/**
 * Returns metadata when a criterion contributes to a secondary output with a re-weighted
 * schedule (so the UI can display the secondary contribution breakdown declaratively).
 */
export function getSecondaryOutputReweightedMeta(
  rubric: Rubric | null | undefined,
  criterionIndex: number
): { outputId: string; outputLabel: string; maximum: number } | null {
  if (!rubric) return null;
  const profile = resolveRubricScoringProfile(rubric);
  if (profile.kind !== 'composite') return null;

  for (const outputId of profile.outputOrder) {
    if (outputId === profile.primaryOutputId) continue;
    const spec = profile.outputs[outputId];
    if (!spec) continue;
    if (profile.dualProjection && outputId === profile.dualProjection.contentOutputId) {
      continue;
    }
    const hasReweightedSchedule = spec.contributions.some(
      (c) => !c.proportionalScale && c.maximum !== c.rawMaximum
    );
    if (!hasReweightedSchedule) continue;
    const contrib = spec.contributions.find(
      (c) => c.criterionIndex === criterionIndex
    );
    if (contrib) {
      return {
        outputId,
        outputLabel: spec.label,
        maximum: contrib.maximum,
      };
    }
  }
  return null;
}

