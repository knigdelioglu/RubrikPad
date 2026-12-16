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
}) => {
  const bookFinal =
    dualResult.isBookPresentationComplete &&
    dualResult.finalBookPresentationScoreOutOf100 !== null;
  const speakingFinal =
    dualResult.isSpeakingComplete &&
    dualResult.finalSpeakingScoreOutOf100 !== null;

  if (variant === 'badges') {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          data-testid="fast-dual-book-score"
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold font-mono-num border ${
            bookFinal
              ? 'bg-blue-900 text-white border-blue-950'
              : 'bg-slate-100 text-slate-700 border-slate-300'
          }`}
        >
          {bookFinal && <Check className="w-3 h-3 text-blue-200 stroke-[2.5]" />}
          <span>
            Kitap{' '}
            {bookFinal
              ? dualResult.finalBookPresentationScoreOutOf100
              : dualResult.provisionalBookPresentationScoreOutOf100}
          </span>
        </span>
        <span
          data-testid="fast-dual-speaking-score"
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold font-mono-num border ${
            speakingFinal
              ? 'bg-slate-900 text-white border-slate-950'
              : 'bg-slate-100 text-slate-700 border-slate-300'
          }`}
        >
          {speakingFinal && (
            <Check className="w-3 h-3 text-blue-200 stroke-[2.5]" />
          )}
          <span>
            Konuşma{' '}
            {speakingFinal
              ? dualResult.finalSpeakingScoreOutOf100
              : dualResult.provisionalSpeakingScoreOutOf100}
          </span>
        </span>
      </div>
    );
  }

  return (
    <div
      data-testid="dual-evaluation-results-strip"
      className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1"
    >
      <div
        data-testid="dual-book-presentation-score"
        className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2 ${
          bookFinal
            ? 'bg-slate-50 border-slate-900 text-slate-900'
            : 'bg-slate-50/70 border-slate-200 text-slate-800'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold text-slate-900">Kitap</span>
          <span className="text-[11px] text-slate-500 font-mono-num">
            {dualResult.contentScoreOutOf70}/70 +{' '}
            {dualResult.speakingContributionOutOf30}/30
          </span>
        </div>
        <span
          className={`font-mono-num text-xs font-bold px-2 py-0.5 rounded-lg flex items-center gap-1 shrink-0 ${
            bookFinal
              ? 'bg-slate-900 text-white'
              : 'bg-slate-200/80 text-slate-700'
          }`}
        >
          {bookFinal && <Check className="w-3 h-3 stroke-[2.5]" />}
          <span>
            {bookFinal
              ? dualResult.finalBookPresentationScoreOutOf100
              : dualResult.provisionalBookPresentationScoreOutOf100}
            /100
          </span>
          {!bookFinal && (
            <span className="text-[10px] opacity-70">
              ({completedCriteriaCount}/{totalCriteriaCount})
            </span>
          )}
        </span>
      </div>

      <div
        data-testid="dual-speaking-exam-score"
        className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2 ${
          speakingFinal
            ? 'bg-slate-900 border-slate-950 text-white'
            : 'bg-slate-50/70 border-slate-200 text-slate-800'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`text-xs font-bold ${
              speakingFinal ? 'text-white' : 'text-slate-900'
            }`}
          >
            Konuşma
          </span>
          <span
            className={`text-[11px] font-mono-num ${
              speakingFinal ? 'text-slate-300' : 'text-slate-500'
            }`}
          >
            {dualResult.completedSpeakingCount}/{dualResult.totalSpeakingCount}
          </span>
        </div>
        <span
          className={`font-mono-num text-xs font-bold px-2 py-0.5 rounded-lg flex items-center gap-1 shrink-0 ${
            speakingFinal
              ? 'bg-white text-slate-950'
              : 'bg-slate-200/80 text-slate-700'
          }`}
        >
          {speakingFinal && <Check className="w-3 h-3 stroke-[2.5]" />}
          <span>
            {speakingFinal
              ? dualResult.finalSpeakingScoreOutOf100
              : dualResult.provisionalSpeakingScoreOutOf100}
            /100
          </span>
        </span>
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
        {showContentHeader && (
          <div
            data-testid={isCompactList ? undefined : 'section-header-content'}
            className={
              isCompactList
                ? 'bg-slate-100 border border-slate-300 rounded-xl px-3 py-1.5 flex items-center justify-between text-xs font-bold text-slate-900'
                : 'bg-slate-50 px-5 sm:px-6 py-2.5 flex items-center justify-between gap-2'
            }
          >
            <span className="text-xs font-bold text-slate-900">Kitap</span>
            <span className="font-mono-num text-xs font-bold text-slate-500">
              70
            </span>
          </div>
        )}

        {showSpeakingHeader && (
          <div
            data-testid={isCompactList ? undefined : 'section-header-speaking'}
            className={
              isCompactList
                ? 'bg-slate-100 border border-slate-300 rounded-xl px-3 py-1.5 flex items-center justify-between text-xs font-bold text-slate-900'
                : 'bg-slate-50 px-5 sm:px-6 py-2.5 flex items-center justify-between gap-2'
            }
          >
            <span className="text-xs font-bold text-slate-900">Konuşma</span>
            <span className="font-mono-num text-xs font-bold text-slate-500">
              100
            </span>
          </div>
        )}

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
        <div className="divide-y divide-slate-200/80">{renderedCriteria}</div>
      </div>
    </>
  );
};
