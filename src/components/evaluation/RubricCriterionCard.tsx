import React from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Focus,
  LayoutGrid,
  List,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import type { Rubric, RubricCriterion } from '../../types.ts';
import {
  isScoreAssigned,
  type CriterionFocusDisplayMode,
  type FocusModeCriterionStep,
} from '../../domain/index.ts';
import {
  evaluateSecondaryOutputContribution,
  extractScoreSheet,
  getCriterionDeductionInfo,
  isCompositeScoringRubric,
  type CriterionScoreEntry,
} from '../../scoring/index.ts';
import type { ScoringEntryMode } from '../../storage/index.ts';
import { MechanicalScoreReadout } from './MechanicalScoreReadout.tsx';
import {
  formatCategoryLabel,
  formatCriterionTitle,
  formatLevelLabel,
} from '../../utils/compactUiText.ts';

export type RubricCardViewMode = 'detailed' | 'compact';

interface RubricViewModeToggleProps {
  viewMode: RubricCardViewMode;
  onChangeViewMode: (mode: RubricCardViewMode) => void;
}

export const RubricViewModeToggle: React.FC<RubricViewModeToggleProps> = ({
  viewMode,
  onChangeViewMode,
}) => {
  return (
    <div
      className="ink-segment-track inline-flex items-center shrink-0 gap-0.5"
      role="group"
      aria-label="Görünüm"
    >
      <button
        type="button"
        onClick={() => onChangeViewMode('detailed')}
        aria-pressed={viewMode === 'detailed'}
        aria-label="Detay"
        className={`w-8 h-8 flex items-center justify-center transition-colors cursor-pointer ${
          viewMode === 'detailed' ? 'ink-segment-active' : 'ink-segment-idle'
        }`}
      >
        <LayoutGrid className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onChangeViewMode('compact')}
        aria-pressed={viewMode === 'compact'}
        aria-label="Hızlı"
        className={`w-8 h-8 flex items-center justify-center transition-colors cursor-pointer ${
          viewMode === 'compact' ? 'ink-segment-active' : 'ink-segment-idle'
        }`}
      >
        <List className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

interface CriterionFocusToolbarProps {
  focusModeEnabled: boolean;
  onToggleFocusMode: () => void;
  focusDisplayMode: CriterionFocusDisplayMode;
  onChangeFocusDisplayMode: (mode: CriterionFocusDisplayMode) => void;
}

export const CriterionFocusToolbar: React.FC<CriterionFocusToolbarProps> = ({
  focusModeEnabled,
  onToggleFocusMode,
  focusDisplayMode,
  onChangeFocusDisplayMode,
}) => {
  return (
    <div
      className="inline-flex items-center gap-1.5 shrink-0"
      role="group"
      aria-label="Odak"
    >
      <button
        type="button"
        onClick={onToggleFocusMode}
        aria-pressed={focusModeEnabled}
        data-testid="toggle-criterion-focus-mode"
        className={`px-2.5 py-1.5 text-xs font-semibold cursor-pointer min-h-[34px] flex items-center gap-1.5 whitespace-nowrap ${
          focusModeEnabled ? 'ink-btn-primary' : 'ink-btn-secondary'
        }`}
      >
        <Focus className="w-3.5 h-3.5" />
        <span>Odak</span>
      </button>

      {focusModeEnabled && (
        <div
          className="ink-segment-track inline-flex items-center gap-0.5"
          role="group"
          aria-label="Odak Görünümü"
        >
          <button
            type="button"
            onClick={() => onChangeFocusDisplayMode('hide_others')}
            aria-pressed={focusDisplayMode === 'hide_others'}
            aria-label="Gizle"
            data-testid="focus-mode-hide-others-btn"
            className={`w-7 h-7 flex items-center justify-center cursor-pointer ${
              focusDisplayMode === 'hide_others'
                ? 'ink-segment-active'
                : 'ink-segment-idle'
            }`}
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeFocusDisplayMode('dim_others')}
            aria-pressed={focusDisplayMode === 'dim_others'}
            aria-label="Karart"
            data-testid="focus-mode-dim-others-btn"
            className={`w-7 h-7 flex items-center justify-center cursor-pointer ${
              focusDisplayMode === 'dim_others'
                ? 'ink-segment-active'
                : 'ink-segment-idle'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

interface FocusModeStepperBarProps {
  steps: FocusModeCriterionStep[];
  activeIndex: number;
  totalCount: number;
  completedCount: number;
  canGoPrev: boolean;
  canGoNext: boolean;
  focusDisplayMode: CriterionFocusDisplayMode;
  onSelectStep: (index: number) => void;
  onPrevStep: () => void;
  onNextStep: () => void;
  onExitFocusMode: () => void;
}

export const FocusModeStepperBar: React.FC<FocusModeStepperBarProps> = ({
  steps,
  activeIndex,
  totalCount,
  completedCount,
  canGoPrev,
  canGoNext,
  onSelectStep,
  onPrevStep,
  onNextStep,
  onExitFocusMode,
}) => {
  const tablistRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const container = tablistRef.current;
    if (!container) return;
    const activeEl = container.querySelector(
      `[data-testid="focus-step-pill-${activeIndex}"]`
    ) as HTMLElement | null;
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [activeIndex]);

  return (
    <div
      data-testid="focus-mode-stepper-bar"
      className="folio-inset p-2 flex items-center gap-2"
    >
      <button
        type="button"
        disabled={!canGoPrev}
        onClick={onPrevStep}
        aria-label="Önceki"
        data-testid="focus-prev-criterion-btn"
        className="ink-btn-secondary w-9 h-9 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer shrink-0"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>

      <div
        ref={tablistRef}
        className="flex items-center gap-1.5 flex-1 min-w-0 justify-start overflow-x-auto py-0.5"
        role="tablist"
        aria-label="Ölçütler"
      >
        {steps.map((step) => (
          <button
            key={step.id}
            type="button"
            role="tab"
            aria-selected={step.isActive}
            data-testid={`focus-step-pill-${step.index}`}
            onClick={() => onSelectStep(step.index)}
            className={`h-[34px] max-w-[152px] px-2.5 rounded-[3px] text-xs font-semibold border cursor-pointer flex items-center justify-between gap-1.5 shrink-0 transition-colors ${
              step.isActive
                ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)]'
                : step.isScored
                ? 'bg-[var(--accent-pine-soft)] text-[var(--accent-pine)] border-[var(--accent-pine-rule)]'
                : 'bg-[var(--paper-sheet)] text-[var(--ink-secondary)] border-[var(--ink-rule)] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <span className="flex items-center gap-1 min-w-0 flex-1 overflow-hidden">
              <span className="font-mono-num shrink-0 opacity-75">
                {step.numberLabel}
              </span>
              <span className="truncate">
                {formatCriterionTitle(step.title)}
              </span>
            </span>
            {step.isScored && step.scoreLabel ? (
              <span className="font-mono-num text-[10px] flex items-center gap-0.5 shrink-0 opacity-90">
                <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                {step.scoreLabel}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      <span className="font-mono-num text-xs font-semibold text-[var(--ink-muted)] shrink-0 hidden sm:inline">
        {completedCount}/{totalCount}
      </span>

      <button
        type="button"
        disabled={!canGoNext}
        onClick={onNextStep}
        aria-label="Sonraki"
        data-testid="focus-next-criterion-btn"
        className="ink-btn-primary w-9 h-9 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer shrink-0"
      >
        <ChevronRight className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onExitFocusMode}
        aria-label="Kapat"
        className="ink-btn-secondary w-9 h-9 flex items-center justify-center cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};

export function getScoreLevelVisualTheme(
  points: number,
  maxLevelPoints: number
): {
  levelName: string;
  unselectedCard: string;
  unselectedBadge: string;
  selectedCard: string;
  selectedBadge: string;
  compactUnselected: string;
  compactSelected: string;
  summaryPill: string;
} {
  const calmUnselectedCard =
    'bg-[var(--paper-recessed)]/60 border-[var(--ink-rule)] hover:border-[var(--ink-primary)] hover:bg-[var(--paper-sheet)] text-[var(--ink-primary)]';
  const calmUnselectedBadge =
    'bg-[var(--paper-sheet)] text-[var(--ink-primary)] border border-[var(--ink-rule-strong)]';
  const calmCompactUnselected =
    'bg-transparent text-[var(--ink-secondary)] border-[var(--ink-rule)] hover:text-[var(--ink-primary)] hover:bg-[var(--paper-sheet)] font-medium';

  if (points <= 0) {
    return {
      levelName: maxLevelPoints === 2 ? 'Hayır' : 'Yok',
      unselectedCard: calmUnselectedCard,
      unselectedBadge: calmUnselectedBadge,
      selectedCard:
        'bg-[var(--paper-recessed)] border-2 border-[var(--ink-primary)] text-[var(--ink-primary)]',
      selectedBadge: 'bg-[var(--ink-primary)] text-[var(--paper-sheet)]',
      compactUnselected: calmCompactUnselected,
      compactSelected:
        'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)] font-bold',
      summaryPill:
        'bg-[var(--paper-recessed)] text-[var(--ink-primary)] border-[var(--ink-rule-strong)]',
    };
  }

  const ratio = maxLevelPoints > 0 ? points / maxLevelPoints : 0;

  if (points >= maxLevelPoints || ratio >= 0.99) {
    return {
      levelName: maxLevelPoints === 2 ? 'Evet' : 'Örnek',
      unselectedCard: calmUnselectedCard,
      unselectedBadge: calmUnselectedBadge,
      selectedCard:
        'bg-[var(--accent-pine-soft)] border-2 border-[var(--accent-pine)] text-[var(--ink-primary)]',
      selectedBadge: 'bg-[var(--accent-pine)] text-[#FAF6EE]',
      compactUnselected: calmCompactUnselected,
      compactSelected:
        'bg-[var(--accent-pine)] text-[#FAF6EE] border-[var(--accent-pine)] font-bold',
      summaryPill:
        'bg-[var(--accent-pine)] text-[#FAF6EE] border-[var(--accent-pine)]',
    };
  }

  if (ratio <= 0.3 || (maxLevelPoints >= 4 && points === 1)) {
    return {
      levelName: 'Başlangıç',
      unselectedCard: calmUnselectedCard,
      unselectedBadge: calmUnselectedBadge,
      selectedCard:
        'bg-[var(--paper-recessed)] border-2 border-[var(--ink-secondary)] text-[var(--ink-primary)]',
      selectedBadge: 'bg-[var(--ink-secondary)] text-[var(--paper-sheet)]',
      compactUnselected: calmCompactUnselected,
      compactSelected:
        'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)] font-bold',
      summaryPill:
        'bg-[var(--paper-recessed)] text-[var(--ink-primary)] border-[var(--ink-rule-strong)]',
    };
  }

  if (ratio <= 0.6 || (maxLevelPoints >= 4 && points === 2)) {
    return {
      levelName: maxLevelPoints === 2 ? 'Kısmen' : 'Gelişmekte',
      unselectedCard: calmUnselectedCard,
      unselectedBadge: calmUnselectedBadge,
      selectedCard:
        'bg-[var(--paper-recessed)] border-2 border-[var(--ink-primary)] text-[var(--ink-primary)]',
      selectedBadge: 'bg-[var(--ink-primary)] text-[var(--paper-sheet)]',
      compactUnselected: calmCompactUnselected,
      compactSelected:
        'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)] font-bold',
      summaryPill:
        'bg-[var(--paper-recessed)] text-[var(--ink-primary)] border-[var(--ink-rule-strong)]',
    };
  }

  return {
    levelName: 'Yetkin',
    unselectedCard: calmUnselectedCard,
    unselectedBadge: calmUnselectedBadge,
    selectedCard:
      'bg-[var(--accent-pine-soft)] border-2 border-[var(--accent-pine)] text-[var(--ink-primary)]',
    selectedBadge: 'bg-[var(--accent-pine)] text-[#FAF6EE]',
    compactUnselected: calmCompactUnselected,
    compactSelected:
      'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)] font-bold',
    summaryPill:
      'bg-[var(--paper-recessed)] text-[var(--ink-primary)] border-[var(--ink-rule-strong)]',
  };
}

export interface RubricCriterionCardProps {
  criterion: RubricCriterion;
  criterionIndex: number;
  rubric?: Rubric;
  selectedPoints: number | null | undefined;
  directPoints?: number | null | undefined;
  reflectedGroupPoints?: number | null | undefined;
  viewMode: RubricCardViewMode;
  precisionScoringMode?: boolean;
  isNextUnscored?: boolean;
  adhdFocusMode?: boolean;
  isFocusedStage?: boolean;
  isDimmedByFocus?: boolean;
  onFocusSelect?: () => void;
  focusStageNav?: {
    currentStep: number;
    totalSteps: number;
    canGoPrev: boolean;
    canGoNext: boolean;
    onPrev: () => void;
    onNext: () => void;
  };
  scoringEntryMode?: ScoringEntryMode;
  onSelectLevel: (criterionId: string, points: number) => void;
  onSetDirectScore?: (criterionId: string, directPoints: number | null) => void;
  onClearScore?: (criterionId: string) => void;
  onStepDownDeduct?: (criterionId: string) => void;
  onRestoreFullDeduct?: (criterionId: string) => void;
}

export const RubricCriterionCard: React.FC<RubricCriterionCardProps> = ({
  criterion,
  criterionIndex,
  rubric,
  selectedPoints,
  directPoints,
  reflectedGroupPoints,
  viewMode,
  precisionScoringMode = false,
  isFocusedStage = false,
  isDimmedByFocus = false,
  onFocusSelect,
  focusStageNav,
  scoringEntryMode = 'classic',
  onSelectLevel,
  onSetDirectScore,
  onClearScore,
  onStepDownDeduct,
  onRestoreFullDeduct,
}) => {
  const hasDirect = isScoreAssigned(directPoints);
  const hasLevel = isScoreAssigned(selectedPoints);
  const isAnswered = hasDirect || hasLevel;
  const [tapDetent, setTapDetent] = React.useState<{
    level: number;
    tick: number;
  } | null>(null);
  const critMaxPts = criterion.maxPoints ?? criterion.weight;
  const maxLevelPoints = Math.max(...criterion.levels.map((l) => l.points), 1);
  const isThreeLevelScale =
    criterion.levels.length === 3 && maxLevelPoints === 2;
  const isCompositeRubric = isCompositeScoringRubric(rubric);
  const formatLevelEarnedPts = (pts: number) => {
    if (pts <= 0) return 0;
    const raw = (pts / maxLevelPoints) * critMaxPts;
    return isThreeLevelScale
      ? Math.ceil(raw - 1e-10)
      : Math.round(raw * 100) / 100;
  };

  const selectedLevelObj = !hasDirect
    ? criterion.levels.find((l) => l.points === selectedPoints)
    : undefined;

  const isDeductMode = scoringEntryMode === 'deduct_from_100';
  const currentEntry: CriterionScoreEntry | undefined = hasDirect
    ? { kind: 'direct', points: Number(directPoints) }
    : hasLevel
    ? { kind: 'level', levelPoints: Number(selectedPoints) }
    : undefined;
  const deductionInfo = isDeductMode
    ? getCriterionDeductionInfo(criterion, currentEntry)
    : null;

  const earnedPoints = hasDirect
    ? Number(directPoints)
    : selectedLevelObj
    ? formatLevelEarnedPts(selectedLevelObj.points)
    : null;
  const secondaryContribution = evaluateSecondaryOutputContribution(
    rubric,
    criterionIndex,
    isDeductMode && !currentEntry
      ? { [criterion.id]: { kind: 'level', levelPoints: maxLevelPoints } }
      : extractScoreSheet(
          { [criterion.id]: selectedPoints },
          { [criterion.id]: directPoints }
        )
  );

  const displayCriterionTitle = formatCriterionTitle(criterion.title);
  const displayCategory = formatCategoryLabel(criterion.category);
  const earnedRatioPct =
    earnedPoints !== null && critMaxPts > 0
      ? Math.max(0, Math.min(100, Math.round((earnedPoints / critMaxPts) * 100)))
      : isDeductMode && deductionInfo && critMaxPts > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round((deductionInfo.effectiveEarnedPoints / critMaxPts) * 100)
          )
        )
      : 0;

  if (isDimmedByFocus) {
    return (
      <div
        data-testid={`dimmed-criterion-card-${criterionIndex}`}
        data-criterion-id={criterion.id}
        onClick={() => onFocusSelect?.()}
        className="px-4 sm:px-5 py-3 bg-[var(--paper-recessed)]/45 opacity-55 hover:opacity-95 transition-opacity cursor-pointer flex items-center justify-between gap-2.5 select-none"
      >
        <div className="flex items-baseline gap-2.5 min-w-0">
          <span className="font-mono-num text-xs font-medium text-[var(--ink-muted)] shrink-0">
            {String(criterionIndex + 1).padStart(2, '0')}
          </span>
          <span className="text-sm font-semibold text-[var(--ink-primary)] truncate">
            {displayCriterionTitle}
          </span>
          <span className="font-mono-num text-xs text-[var(--ink-muted)] shrink-0">
            {critMaxPts}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono-num text-sm font-semibold text-[var(--ink-primary)]">
            {earnedPoints !== null ? earnedPoints : '—'}
          </span>
          <ChevronRight className="w-4 h-4 text-[var(--ink-muted)]" />
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid={
        isFocusedStage
          ? 'active-focused-criterion-stage'
          : `criterion-card-${criterionIndex}`
      }
      data-criterion-id={criterion.id}
      className={`px-4 sm:px-5 py-4 mech-row-surface ${
        isDeductMode
          ? deductionInfo?.isDeducted
            ? 'bg-[var(--accent-carmine-soft)]'
            : isFocusedStage
            ? 'bg-[var(--paper-recessed)]/60'
            : 'bg-transparent hover:bg-[var(--paper-hover)]/50'
          : isAnswered
          ? 'bg-[var(--accent-pine-soft)]/70'
          : isFocusedStage
          ? 'bg-[var(--paper-recessed)]/60'
          : 'bg-transparent hover:bg-[var(--paper-hover)]/45'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 lg:gap-5">
        {/* Criterion Identity */}
        <div className="flex-1 min-w-[240px] space-y-1 pr-2">
          {isDeductMode ? (
            <button
              type="button"
              onClick={() => onStepDownDeduct?.(criterion.id)}
              data-testid={`deduct-criterion-trigger-${criterionIndex}`}
              aria-label={criterion.title}
              className="w-full text-left space-y-1 cursor-pointer group"
            >
              <div className="text-sm sm:text-[15px] leading-snug flex flex-wrap items-baseline gap-2">
                <span className="font-mono-num text-xs font-medium text-[var(--ink-muted)]">
                  {String(criterionIndex + 1).padStart(2, '0')}
                </span>
                <span className="font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-stamp)] transition-colors">
                  {displayCriterionTitle}
                </span>
                <span className="font-mono-num text-xs text-[var(--ink-muted)]">
                  {isCompositeRubric ? critMaxPts : `%${critMaxPts}`}
                </span>
                {deductionInfo?.isDeducted && (
                  <MechanicalScoreReadout
                    data-testid={`criterion-deduction-badge-${criterionIndex}`}
                    value={deductionInfo.formattedDeduction}
                    className="font-mono-num text-xs font-bold text-[var(--accent-carmine)]"
                  />
                )}
                {isScoreAssigned(reflectedGroupPoints) && (
                  <span className="inline-flex items-center gap-1 font-mono-num text-[11px] font-medium text-[var(--ink-muted)]">
                    <Users className="w-3 h-3" />
                    {reflectedGroupPoints}
                  </span>
                )}
              </div>

              {viewMode === 'detailed' && (
                <div className="flex items-center gap-2.5 pl-6 pt-0.5">
                  {displayCategory && (
                    <span className="text-[11px] font-medium text-[var(--ink-muted)] shrink-0">
                      {displayCategory}
                    </span>
                  )}
                  <div className="w-20 h-[3px] bg-[var(--paper-recessed)] overflow-hidden">
                    <div
                      className={`h-full w-full mech-meter-fill ${
                        deductionInfo?.isDeducted
                          ? 'bg-[var(--accent-carmine)]'
                          : 'bg-[var(--accent-pine)]'
                      }`}
                      style={{ transform: `scaleX(${earnedRatioPct / 100})` }}
                    />
                  </div>
                </div>
              )}
              {secondaryContribution && (
                <div className="flex items-center gap-2 font-mono-num text-[11px] text-[var(--ink-muted)] pl-6">
                  <span>
                    {deductionInfo?.effectiveEarnedPoints ?? '—'}/{critMaxPts}
                  </span>
                  <span>
                    {secondaryContribution.earned ?? '—'}/
                    {secondaryContribution.maximum}
                  </span>
                </div>
              )}
            </button>
          ) : (
            <>
              <div className="text-sm sm:text-[15px] leading-snug flex flex-wrap items-baseline gap-2">
                <span className="font-mono-num text-xs font-medium text-[var(--ink-muted)]">
                  {String(criterionIndex + 1).padStart(2, '0')}
                </span>
                <span className="font-semibold text-[var(--ink-primary)]">
                  {displayCriterionTitle}
                </span>
                <span className="font-mono-num text-xs text-[var(--ink-muted)]">
                  {isCompositeRubric ? critMaxPts : `%${critMaxPts}`}
                </span>
                {isScoreAssigned(reflectedGroupPoints) && (
                  <span className="inline-flex items-center gap-1 font-mono-num text-[11px] font-medium text-[var(--ink-muted)]">
                    <Users className="w-3 h-3" />
                    {reflectedGroupPoints}
                  </span>
                )}
              </div>

              {viewMode === 'detailed' && (
                <div className="flex items-center gap-2.5 pl-6 pt-0.5">
                  {displayCategory && (
                    <span className="text-[11px] font-medium text-[var(--ink-muted)] shrink-0">
                      {displayCategory}
                    </span>
                  )}
                  <div className="w-20 h-[3px] bg-[var(--paper-recessed)] overflow-hidden">
                    <div
                      className={`h-full w-full mech-meter-fill ${
                        earnedPoints === null
                          ? 'bg-[var(--ink-rule)]'
                          : earnedRatioPct >= 75
                          ? 'bg-[var(--accent-pine)]'
                          : earnedRatioPct >= 45
                          ? 'bg-[var(--accent-ochre)]'
                          : 'bg-[var(--accent-carmine)]'
                      }`}
                      style={{ transform: `scaleX(${earnedRatioPct / 100})` }}
                    />
                  </div>
                </div>
              )}
              {secondaryContribution && (
                <div className="flex items-center gap-2 font-mono-num text-[11px] text-[var(--ink-muted)] pl-6">
                  <span>
                    {earnedPoints ?? '—'}/{critMaxPts}
                  </span>
                  <span>
                    {secondaryContribution.earned ?? '—'}/
                    {secondaryContribution.maximum}
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Segmented Level Keys + Tabular Score */}
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-3 shrink-0">
          <div className="ink-segment-track inline-flex flex-wrap sm:flex-nowrap items-center gap-0.5">
            {criterion.levels.map((lvl) => {
              const isSelectedClassic = !hasDirect && selectedPoints === lvl.points;
              const isMaxLevel =
                deductionInfo !== null &&
                lvl.points === deductionInfo.maxLevelPoints;
              const isDeductedSelected =
                isDeductMode &&
                !hasDirect &&
                Boolean(deductionInfo?.isDeducted) &&
                selectedPoints === lvl.points;
              const isCalmMaxSelected =
                isDeductMode &&
                !deductionInfo?.isDeducted &&
                isMaxLevel;
              const isPressed = isDeductMode
                ? isDeductedSelected || isCalmMaxSelected
                : isSelectedClassic;

              const cleanLabel = formatLevelLabel(lvl.label);
              const isManyLevels = criterion.levels.length > 3;

              const isJustTapped =
                tapDetent !== null && tapDetent.level === lvl.level;

              return (
                <button
                  key={`${lvl.level}-${isJustTapped ? tapDetent.tick : 0}`}
                  type="button"
                  onClick={() => {
                    setTapDetent((prev) => ({
                      level: lvl.level,
                      tick: (prev?.tick ?? 0) + 1,
                    }));
                    if (isDeductMode) {
                      if (isMaxLevel || isDeductedSelected) {
                        onRestoreFullDeduct?.(criterion.id);
                      } else {
                        onSelectLevel(criterion.id, lvl.points);
                      }
                    } else if (isSelectedClassic && onClearScore) {
                      onClearScore(criterion.id);
                    } else {
                      onSelectLevel(criterion.id, lvl.points);
                    }
                  }}
                  aria-pressed={isPressed}
                  className={`${
                    isManyLevels
                      ? 'px-2.5 py-1.5 text-[11px] min-h-[32px] gap-1'
                      : 'px-3.5 py-1.5 text-xs min-h-[34px] gap-1.5'
                  } rounded-[3px] mech-key ${
                    isJustTapped ? 'mech-detent-pop' : ''
                  } cursor-pointer flex items-center justify-center whitespace-nowrap ${
                    isDeductMode
                      ? isDeductedSelected
                        ? 'bg-[var(--accent-carmine)] text-[#FAF6EE] font-semibold'
                        : isCalmMaxSelected
                        ? 'bg-[var(--paper-sheet)] text-[var(--ink-primary)] font-semibold border border-[var(--ink-rule)]'
                        : 'bg-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--paper-sheet)] font-medium'
                      : isSelectedClassic
                      ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)] font-semibold'
                      : 'bg-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--paper-sheet)] font-medium'
                  }`}
                >
                  {isThreeLevelScale ? (
                    <span>{cleanLabel}</span>
                  ) : (
                    <>
                      <span className="font-mono-num font-semibold opacity-90">
                        {lvl.points}
                      </span>
                      <span>{cleanLabel}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>

          {precisionScoringMode && onSetDirectScore && (
            <div className="folio-inset flex items-center gap-1 px-2 py-1 h-[36px]">
              <input
                type="number"
                min={0}
                max={critMaxPts}
                step={1}
                aria-label={`${criterion.title} puan`}
                placeholder={String(critMaxPts)}
                value={hasDirect ? directPoints : ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === '') {
                    onSetDirectScore(criterion.id, null);
                    return;
                  }
                  const parsed = Number(raw);
                  if (!Number.isFinite(parsed)) return;
                  const num = Math.max(
                    0,
                    Math.min(critMaxPts, Math.round(parsed))
                  );
                  onSetDirectScore(criterion.id, num);
                }}
                className="ink-input w-11 text-xs font-mono-num font-semibold px-1 py-0.5 text-right"
              />
              <span className="text-[11px] font-mono-num text-[var(--ink-muted)]">
                /{critMaxPts}
              </span>
            </div>
          )}

          {/* Numeric Score */}
          <div className="flex items-center justify-end gap-1 min-w-[54px] text-right">
            {isDeductMode && deductionInfo ? (
              deductionInfo.isDeducted ? (
                <>
                  <MechanicalScoreReadout
                    value={deductionInfo.formattedDeduction}
                    className="font-mono-num text-sm font-bold text-[var(--accent-carmine)]"
                  />
                  {onRestoreFullDeduct && (
                    <button
                      type="button"
                      onClick={() => onRestoreFullDeduct(criterion.id)}
                      aria-label="Geri Al"
                      className="p-1 rounded-[3px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--paper-recessed)] mech-key cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </>
              ) : (
                <MechanicalScoreReadout
                  value={deductionInfo.effectiveEarnedPoints}
                  className="font-mono-num text-sm font-medium text-[var(--ink-muted)]"
                />
              )
            ) : (
              <>
                <MechanicalScoreReadout
                  value={earnedPoints !== null ? earnedPoints : '—'}
                  className={`font-mono-num text-sm sm:text-base font-semibold ${
                    earnedPoints !== null
                      ? 'text-[var(--ink-primary)]'
                      : 'text-[var(--ink-faint)]'
                  }`}
                />
                {onClearScore && isAnswered && (
                  <button
                    type="button"
                    onClick={() => onClearScore(criterion.id)}
                    aria-label="Temizle"
                    className="p-1 rounded-[3px] text-[var(--ink-muted)] hover:text-[var(--accent-carmine)] hover:bg-[var(--accent-carmine-soft)] mech-key cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Focus Stage Footer Nav */}
      {isFocusedStage && focusStageNav && (
        <div className="mt-4 pt-3 border-t border-[var(--ink-rule)] flex items-center justify-between gap-3 text-xs">
          <button
            type="button"
            disabled={!focusStageNav.canGoPrev}
            onClick={focusStageNav.onPrev}
            aria-label="Önceki"
            className="ink-btn-secondary w-9 h-9 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <span className="font-mono-num font-semibold text-[var(--ink-muted)]">
            {focusStageNav.currentStep}/{focusStageNav.totalSteps}
          </span>

          <button
            type="button"
            disabled={!focusStageNav.canGoNext}
            onClick={focusStageNav.onNext}
            aria-label="Sonraki"
            className="ink-btn-primary w-9 h-9 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
