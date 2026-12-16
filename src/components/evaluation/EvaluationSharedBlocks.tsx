import React from 'react';
import { Check } from 'lucide-react';
import type {
  DualEvaluationResult,
  Rubric,
  RubricCriterion,
} from '../../types.ts';
import type { CriterionScoreSheet } from '../../scoring/types.ts';
import {
  getCriterionSection,
  getFocusModeStepSummary,
  type CriterionFocusDisplayMode,
} from '../../domain/index.ts';
import {
  FocusModeStepperBar,
  RubricCriterionCard,
  type RubricCardViewMode,
} from './RubricCriterionCard.tsx';
import type { ScoringEntryMode } from '../../storage/index.ts';
import type { CriterionDisplayValues } from './useEvaluationController.ts';

type FocusModeStepSummary = ReturnType<typeof getFocusModeStepSummary>;

export function getPersonInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

interface DualResultsStripProps {
  dualResult: DualEvaluationResult;
  completedCriteriaCount: number;
  totalCriteriaCount: number;
  variant?: 'cards' | 'badges';
  showContentCount?: boolean;
}

export const DualResultsStrip: React.FC<DualResultsStripProps> = ({
  dualResult,
  completedCriteriaCount,
  totalCriteriaCount,
  variant = 'cards',
  showContentCount = false,
}) => {
  if (variant === 'badges') {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          data-testid="fast-dual-book-score"
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold font-mono-num border ${
            dualResult.isBookPresentationComplete &&
            dualResult.finalBookPresentationScoreOutOf100 !== null
              ? 'bg-blue-900 text-white border-blue-950'
              : 'bg-slate-100 text-slate-800 border-slate-300'
          }`}
        >
          {dualResult.isBookPresentationComplete &&
          dualResult.finalBookPresentationScoreOutOf100 !== null ? (
            <>
              <Check className="w-3.5 h-3.5 text-blue-200 stroke-[2.5]" />
              Kitap Sunumu: {dualResult.finalBookPresentationScoreOutOf100} / 100
            </>
          ) : (
            <>
              Kitap Sunumu Taslak:{' '}
              {dualResult.provisionalBookPresentationScoreOutOf100} / 100
              (İçerik: {dualResult.contentScoreOutOf70}/70 + Sunum:{' '}
              {dualResult.speakingContributionOutOf30}/30)
            </>
          )}
        </span>
        <span
          data-testid="fast-dual-speaking-score"
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold font-mono-num border ${
            dualResult.isSpeakingComplete &&
            dualResult.finalSpeakingScoreOutOf100 !== null
              ? 'bg-slate-900 text-white border-slate-950'
              : 'bg-slate-100 text-slate-800 border-slate-300'
          }`}
        >
          {dualResult.isSpeakingComplete &&
          dualResult.finalSpeakingScoreOutOf100 !== null ? (
            <>
              <Check className="w-3.5 h-3.5 text-blue-200 stroke-[2.5]" />
              Konuşma Sınavı: {dualResult.finalSpeakingScoreOutOf100} / 100
            </>
          ) : (
            <>
              Konuşma Sınavı Taslak:{' '}
              {dualResult.provisionalSpeakingScoreOutOf100} / 100 (
              {dualResult.completedSpeakingCount}/
              {dualResult.totalSpeakingCount})
            </>
          )}
        </span>
      </div>
    );
  }

  return (
    <div
      data-testid="dual-evaluation-results-strip"
      className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1"
    >
      <div
        data-testid="dual-book-presentation-score"
        className={`p-3.5 rounded-xl border flex flex-col justify-between gap-1.5 ${
          dualResult.isBookPresentationComplete &&
          dualResult.finalBookPresentationScoreOutOf100 !== null
            ? 'bg-slate-50 border-slate-900 text-slate-900'
            : 'bg-slate-50/70 border-slate-200 text-slate-800'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-900">
            1. Kitap Sunumu Notu (100 Üzerinden)
          </span>
          {dualResult.isBookPresentationComplete &&
          dualResult.finalBookPresentationScoreOutOf100 !== null ? (
            <span className="font-mono-num text-xs font-bold px-2.5 py-0.5 rounded-lg bg-slate-900 text-white flex items-center gap-1">
              <Check className="w-3 h-3 stroke-[2.5]" />
              Kesin: {dualResult.finalBookPresentationScoreOutOf100} / 100
            </span>
          ) : (
            <span className="font-mono-num text-[11px] font-bold px-2 py-0.5 rounded-lg bg-slate-200/80 text-slate-800">
              Anlık Taslak:{' '}
              {dualResult.provisionalBookPresentationScoreOutOf100} / 100 (
              {completedCriteriaCount}/{totalCriteriaCount} ölçüt)
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono-num">
          <span>
            İçerik: {dualResult.contentScoreOutOf70}/70
            {showContentCount
              ? ` (${dualResult.completedContentCount}/${dualResult.totalContentCount})`
              : ''}{' '}
            + Sunum: {dualResult.speakingContributionOutOf30}/30
          </span>
          <span className="font-sans font-semibold text-slate-700">
            {dualResult.bookPresentationPerformanceLabel}
          </span>
        </div>
      </div>

      <div
        data-testid="dual-speaking-exam-score"
        className={`p-3.5 rounded-xl border flex flex-col justify-between gap-1.5 ${
          dualResult.isSpeakingComplete &&
          dualResult.finalSpeakingScoreOutOf100 !== null
            ? 'bg-slate-900 border-slate-950 text-white'
            : 'bg-slate-50/70 border-slate-200 text-slate-800'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`text-xs font-bold ${
              dualResult.isSpeakingComplete ? 'text-white' : 'text-slate-900'
            }`}
          >
            2. Konuşma Sınavı Notu (100 Üzerinden)
          </span>
          {dualResult.isSpeakingComplete &&
          dualResult.finalSpeakingScoreOutOf100 !== null ? (
            <span className="font-mono-num text-xs font-bold px-2.5 py-0.5 rounded-lg bg-white text-slate-950 flex items-center gap-1">
              <Check className="w-3 h-3 stroke-[2.5]" />
              Kesin: {dualResult.finalSpeakingScoreOutOf100} / 100
            </span>
          ) : (
            <span className="font-mono-num text-[11px] font-bold px-2 py-0.5 rounded-lg bg-slate-200/80 text-slate-800">
              Anlık Taslak: {dualResult.provisionalSpeakingScoreOutOf100} / 100 (
              {dualResult.completedSpeakingCount}/
              {dualResult.totalSpeakingCount} ölçüt)
            </span>
          )}
        </div>
        <div
          className={`flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num ${
            dualResult.isSpeakingComplete ? 'text-slate-300' : 'text-slate-500'
          }`}
        >
          <span>
            Konuşma sınavı ölçütleri ({dualResult.completedSpeakingCount}/
            {dualResult.totalSpeakingCount})
          </span>
          <span
            className={`font-sans font-semibold ${
              dualResult.isSpeakingComplete
                ? 'text-slate-200'
                : 'text-slate-700'
            }`}
          >
            {dualResult.speakingPerformanceLabel}
          </span>
        </div>
      </div>
    </div>
  );
};

interface EvaluationCriterionDeckProps {
  rubric: Rubric;
  sheet: CriterionScoreSheet;
  isDualRubric: boolean;
  viewMode: RubricCardViewMode;
  precisionScoringMode: boolean;
  layout?: 'table' | 'compact-list';
  focusModeEnabled?: boolean;
  focusDisplayMode?: CriterionFocusDisplayMode;
  focusStepSummary?: FocusModeStepSummary;
  onSelectFocusStep?: (index: number) => void;
  onExitFocusMode?: () => void;
  getCriterionValues: (
    sheet: CriterionScoreSheet,
    criterionId: string
  ) => CriterionDisplayValues;
  getReflectedGroupPoints?: (criterion: RubricCriterion) => number | undefined;
  scoringEntryMode?: ScoringEntryMode;
  onSelectLevel: (criterionId: string, points: number, criterionIndex: number) => void;
  onSetDirectScore: (
    criterionId: string,
    directPoints: number | null,
    criterionIndex: number
  ) => void;
  onClearScore: (criterionId: string) => void;
  onStepDownDeduct?: (criterionId: string) => void;
  onRestoreFullDeduct?: (criterionId: string) => void;
}

export const EvaluationCriterionDeck: React.FC<EvaluationCriterionDeckProps> = ({
  rubric,
  sheet,
  isDualRubric,
  viewMode,
  precisionScoringMode,
  layout = 'table',
  focusModeEnabled = false,
  focusDisplayMode = 'hide_others',
  focusStepSummary,
  onSelectFocusStep,
  onExitFocusMode,
  getCriterionValues,
  getReflectedGroupPoints,
  scoringEntryMode = 'classic',
  onSelectLevel,
  onSetDirectScore,
  onClearScore,
  onStepDownDeduct,
  onRestoreFullDeduct,
}) => {
  const firstUnscoredCriterionId =
    rubric.criteria.find((crit) => !getCriterionValues(sheet, crit.id).hasScore)
      ?.id ?? null;

  const isCompactList = layout === 'compact-list';

  const renderedCriteria = rubric.criteria.map((criterion, cIdx) => {
    const isFocused = focusStepSummary
      ? cIdx === focusStepSummary.activeIndex
      : false;

    if (
      !isCompactList &&
      focusModeEnabled &&
      focusDisplayMode === 'hide_others' &&
      !isFocused
    ) {
      return null;
    }

    const { selectedPoints, directPoints } = getCriterionValues(
      sheet,
      criterion.id
    );
    const reflectedGroupPoints = getReflectedGroupPoints
      ? getReflectedGroupPoints(criterion)
      : undefined;

    const currentSection = getCriterionSection(criterion, cIdx, rubric);
    const prevSection =
      cIdx > 0
        ? getCriterionSection(rubric.criteria[cIdx - 1], cIdx - 1, rubric)
        : null;

    const showContentHeader =
      isDualRubric &&
      currentSection === 'content' &&
      (cIdx === 0 ||
        (!isCompactList &&
          focusModeEnabled &&
          focusDisplayMode === 'hide_others' &&
          isFocused));
    const showSpeakingHeader =
      isDualRubric &&
      currentSection === 'speaking' &&
      (prevSection !== 'speaking' ||
        (!isCompactList &&
          focusModeEnabled &&
          focusDisplayMode === 'hide_others' &&
          isFocused));

    return (
      <React.Fragment key={criterion.id}>
        {showContentHeader &&
          (isCompactList ? (
            <div className="bg-slate-100 border border-slate-300 rounded-xl px-3 py-1.5 flex items-center justify-between text-xs font-bold text-slate-900">
              <span>
                1. Kitap İçeriği — 70 Puan (Kitap Türüne Özgü 4 Ölçüt)
              </span>
            </div>
          ) : (
            <div
              data-testid="section-header-content"
              className="bg-slate-50 px-5 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[11px] font-bold font-mono-num">
                  BÖLÜM 1
                </span>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                  1. Kitap İçeriği — 70 Puan (Kitap Türüne Özgü 4 Ölçüt)
                </h3>
              </div>
            </div>
          ))}

        {showSpeakingHeader &&
          (isCompactList ? (
            <div className="bg-slate-100 border border-slate-300 rounded-xl px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-900">
              <span>
                2. Ortak Konuşma Değerlendirmesi — 100 Puan (Ortak 6 Ölçüt)
              </span>
            </div>
          ) : (
            <div
              data-testid="section-header-speaking"
              className="bg-slate-50 px-5 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-slate-800 text-white text-[11px] font-bold font-mono-num">
                  BÖLÜM 2
                </span>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                  2. Ortak Konuşma Değerlendirmesi — 100 Puan (Ortak 6 Ölçüt)
                </h3>
              </div>
            </div>
          ))}

        <RubricCriterionCard
          criterion={criterion}
          criterionIndex={cIdx}
          rubric={rubric}
          selectedPoints={selectedPoints}
          directPoints={directPoints}
          reflectedGroupPoints={reflectedGroupPoints}
          viewMode={viewMode}
          precisionScoringMode={precisionScoringMode}
          isNextUnscored={
            scoringEntryMode !== 'deduct_from_100' &&
            (!focusModeEnabled || isCompactList) &&
            criterion.id === firstUnscoredCriterionId
          }
          adhdFocusMode={!isCompactList && !focusModeEnabled}
          isFocusedStage={!isCompactList && focusModeEnabled && isFocused}
          isDimmedByFocus={
            !isCompactList &&
            focusModeEnabled &&
            focusDisplayMode === 'dim_others' &&
            !isFocused
          }
          onFocusSelect={
            !isCompactList && onSelectFocusStep
              ? () => onSelectFocusStep(cIdx)
              : undefined
          }
          focusStageNav={
            !isCompactList &&
            focusModeEnabled &&
            isFocused &&
            focusStepSummary &&
            onSelectFocusStep
              ? {
                  currentStep: focusStepSummary.activeIndex + 1,
                  totalSteps: focusStepSummary.totalCount,
                  canGoPrev: focusStepSummary.canGoPrev,
                  canGoNext: focusStepSummary.canGoNext,
                  onPrev: () =>
                    onSelectFocusStep(
                      Math.max(0, focusStepSummary.activeIndex - 1)
                    ),
                  onNext: () =>
                    onSelectFocusStep(
                      Math.min(
                        focusStepSummary.totalCount - 1,
                        focusStepSummary.activeIndex + 1
                      )
                    ),
                }
              : undefined
          }
          scoringEntryMode={scoringEntryMode}
          onSelectLevel={(critId, pts) => onSelectLevel(critId, pts, cIdx)}
          onSetDirectScore={(critId, dPts) =>
            onSetDirectScore(critId, dPts, cIdx)
          }
          onClearScore={onClearScore}
          onStepDownDeduct={onStepDownDeduct}
          onRestoreFullDeduct={onRestoreFullDeduct}
        />
      </React.Fragment>
    );
  });

  if (isCompactList) {
    return (
      <div className="flex-1 flex flex-col gap-2 min-h-0 overflow-y-auto overscroll-contain pr-1">
        {renderedCriteria}
      </div>
    );
  }

  return (
    <>
      {focusModeEnabled &&
        focusStepSummary &&
        onSelectFocusStep &&
        onExitFocusMode && (
          <FocusModeStepperBar
            steps={focusStepSummary.steps}
            activeIndex={focusStepSummary.activeIndex}
            totalCount={focusStepSummary.totalCount}
            completedCount={focusStepSummary.completedCount}
            canGoPrev={focusStepSummary.canGoPrev}
            canGoNext={focusStepSummary.canGoNext}
            focusDisplayMode={focusDisplayMode}
            onSelectStep={onSelectFocusStep}
            onPrevStep={() =>
              onSelectFocusStep(Math.max(0, focusStepSummary.activeIndex - 1))
            }
            onNextStep={() =>
              onSelectFocusStep(
                Math.min(
                  focusStepSummary.totalCount - 1,
                  focusStepSummary.activeIndex + 1
                )
              )
            }
            onExitFocusMode={onExitFocusMode}
          />
        )}

      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
        <div className="bg-slate-50/70 border-b border-slate-200/90 px-5 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <span className="text-[11px] font-bold tracking-wider uppercase text-slate-500">
            DEĞERLENDİRME KRİTERİ
          </span>
          <div className="hidden sm:flex items-center gap-6 shrink-0">
            <span className="text-[11px] font-bold tracking-wider uppercase text-slate-500 text-center min-w-[260px]">
              SEVİYE SEÇİMİ
            </span>
            <span className="text-[11px] font-bold tracking-wider uppercase text-slate-500 text-right min-w-[64px]">
              PUAN
            </span>
          </div>
        </div>

        <div className="divide-y divide-slate-200/80">{renderedCriteria}</div>
      </div>
    </>
  );
};
