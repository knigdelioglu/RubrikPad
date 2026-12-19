import { useState, useEffect, useCallback } from 'react';
import type { Rubric } from '../../types.ts';
import type { CriterionScoreSheet } from '../../scoring/types.ts';
import { applyScoreSheetEdit } from '../../scoring/index.ts';
import {
  loadScoringEntryMode,
  saveScoringEntryMode,
  type ScoringEntryMode,
} from '../../storage/index.ts';
import {
  getFocusModeStepSummary,
  getNextFocusedCriterionIndexAfterScore,
  resolveFocusedCriterionIndex,
  type CriterionFocusDisplayMode,
} from '../../domain/index.ts';
import type { RubricCardViewMode } from './RubricCriterionCard.tsx';
import {
  sheetToLegacyMaps,
  type FocusModeStepSummary,
} from './evaluationControllerTypes.ts';

export interface UseEvaluationFocusFlowParams {
  activeRubric: Rubric | null;
  isDualRubric: boolean;
}

export function useEvaluationFocusFlow(params: UseEvaluationFocusFlowParams) {
  const { activeRubric, isDualRubric } = params;

  const [cardViewMode, setCardViewMode] =
    useState<RubricCardViewMode>('detailed');
  const [activeCriterionIndex, setActiveCriterionIndex] = useState<number>(0);
  const [autoAdvanceStudent, setAutoAdvanceStudent] = useState<boolean>(true);
  const [precisionScoringMode, setPrecisionScoringMode] =
    useState<boolean>(false);
  const [scoringEntryMode, setScoringEntryModeState] =
    useState<ScoringEntryMode>(() => loadScoringEntryMode());
  const [fastFlowSubMode, setFastFlowSubMode] = useState<'serial' | 'matrix'>(
    'matrix'
  );
  const [autoTransferGroupScores, setAutoTransferGroupScores] =
    useState<boolean>(true);
  const [focusModeEnabled, setFocusModeEnabled] = useState<boolean>(false);
  const [focusDisplayMode, setFocusDisplayMode] =
    useState<CriterionFocusDisplayMode>('hide_others');
  const [focusedCriterionIndex, setFocusedCriterionIndex] = useState<number>(0);

  const setScoringEntryMode = useCallback((mode: ScoringEntryMode) => {
    const saved = saveScoringEntryMode(mode);
    setScoringEntryModeState(saved);
  }, []);

  const toggleAutoAdvanceStudent = useCallback(
    () => setAutoAdvanceStudent((v) => !v),
    []
  );

  const togglePrecisionScoringMode = useCallback(
    () => setPrecisionScoringMode((v) => !v),
    []
  );

  const toggleAutoTransferGroupScores = useCallback(
    () => setAutoTransferGroupScores((v) => !v),
    []
  );

  // Disable single-criterion focus mode automatically on composite/multi-output rubrics
  useEffect(() => {
    if (isDualRubric) {
      setFocusModeEnabled(false);
    }
  }, [activeRubric?.id, isDualRubric]);

  const syncFocusToFirstUnscored = useCallback(
    (sheet: CriterionScoreSheet) => {
      if (!activeRubric) return;
      const { scores, directScores } = sheetToLegacyMaps(sheet);
      setFocusedCriterionIndex(
        resolveFocusedCriterionIndex(
          activeRubric.criteria,
          0,
          scores,
          directScores,
          true
        )
      );
    },
    [activeRubric]
  );

  const toggleFocusModeForSheet = useCallback(
    (sheet: CriterionScoreSheet) => {
      setFocusModeEnabled((prev) => {
        const nextEnabled = !prev;
        if (nextEnabled && activeRubric) {
          const { scores, directScores } = sheetToLegacyMaps(sheet);
          setFocusedCriterionIndex(
            resolveFocusedCriterionIndex(
              activeRubric.criteria,
              focusedCriterionIndex,
              scores,
              directScores,
              true
            )
          );
        }
        return nextEnabled;
      });
    },
    [activeRubric, focusedCriterionIndex]
  );

  const getFocusStepSummaryForSheet = useCallback(
    (sheet: CriterionScoreSheet): FocusModeStepSummary => {
      if (!activeRubric) {
        return {
          steps: [],
          activeIndex: 0,
          activeCriterion: null,
          totalCount: 0,
          completedCount: 0,
          remainingCount: 0,
          canGoPrev: false,
          canGoNext: false,
        };
      }
      const { scores, directScores } = sheetToLegacyMaps(sheet);
      return getFocusModeStepSummary(
        activeRubric.criteria,
        focusedCriterionIndex,
        scores,
        directScores
      );
    },
    [activeRubric, focusedCriterionIndex]
  );

  const advanceFocusAfterEdit = useCallback(
    (
      currentSheet: CriterionScoreSheet,
      criterionIndex: number,
      criterionId: string,
      edit:
        | { type: 'level'; points: number }
        | { type: 'direct'; directPoints: number | null }
    ) => {
      if (!focusModeEnabled || !activeRubric) return;
      if (edit.type === 'direct' && edit.directPoints === null) return;
      const nextSheet = applyScoreSheetEdit(
        currentSheet,
        edit.type === 'level'
          ? { type: 'level', criterionId, points: edit.points }
          : { type: 'direct', criterionId, directPoints: edit.directPoints }
      );
      const { scores, directScores } = sheetToLegacyMaps(nextSheet);
      const nextFocus = getNextFocusedCriterionIndexAfterScore(
        activeRubric.criteria,
        criterionIndex,
        scores,
        directScores
      );
      if (!nextFocus.allCompleted) {
        setFocusedCriterionIndex(nextFocus.nextIndex);
      }
    },
    [focusModeEnabled, activeRubric]
  );

  return {
    cardViewMode,
    setCardViewMode,
    activeCriterionIndex,
    setActiveCriterionIndex,
    autoAdvanceStudent,
    toggleAutoAdvanceStudent,
    precisionScoringMode,
    togglePrecisionScoringMode,
    scoringEntryMode,
    setScoringEntryMode,
    fastFlowSubMode,
    setFastFlowSubMode,
    autoTransferGroupScores,
    toggleAutoTransferGroupScores,
    focusModeEnabled,
    setFocusModeEnabled,
    focusDisplayMode,
    setFocusDisplayMode,
    focusedCriterionIndex,
    setFocusedCriterionIndex,
    toggleFocusModeForSheet,
    syncFocusToFirstUnscored,
    getFocusStepSummaryForSheet,
    advanceFocusAfterEdit,
  };
}
