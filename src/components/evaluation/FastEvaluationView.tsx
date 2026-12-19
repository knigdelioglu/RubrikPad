import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  FastForward,
  MessageSquare,
  RotateCcw,
  Sliders,
  Table,
  X,
  Zap,
} from 'lucide-react';
import { hasStudentObservationData } from '../../domain/index.ts';
import { evaluateDeductDraftState } from '../../scoring/index.ts';
import {
  DualResultsStrip,
  EvaluationCriterionDeck,
} from './EvaluationSharedBlocks.tsx';
import { ScoringEntryModeSwitch } from './ScoringEntryModeSwitch.tsx';
import {
  MechanicalScoreReadout,
  useStudentTransitionDirection,
} from './MechanicalScoreReadout.tsx';
import type { EvaluationController } from './useEvaluationController.ts';
import { formatRubricTitle } from '../../utils/compactUiText.ts';

interface FastEvaluationViewProps {
  controller: EvaluationController;
  distributeControl?: React.ReactNode;
  downloadControl?: React.ReactNode;
}

export const FastEvaluationView: React.FC<FastEvaluationViewProps> = ({
  controller,
  distributeControl,
  downloadControl,
}) => {
  const {
    activeSession,
    activeRubric,
    isDualRubric,
    availableSessionRubrics,
    classStudents,
    selectedStudent,
    selectStudent,
    changeSessionRubric,
    exitFastMode,
    openMatrixView,
    selectCriterionLevel,
    setDirectCriterionScore,
    clearCriterionScore,
    stepDownCriterionInDeductMode,
    restoreCriterionFullInDeductMode,
    confirmDeductStudentAndAdvance,
    resetStudentScores,
    autoAdvanceStudent,
    toggleAutoAdvanceStudent,
    precisionScoringMode,
    togglePrecisionScoringMode,
    scoringEntryMode,
    setScoringEntryMode,
    fastCompletionBanner,
    dismissFastCompletionBanner,
    statusAnnouncement,
    pendingRubricChange,
    createNewSessionWithRubric,
    confirmResetAndChangeRubric,
    dismissPendingRubricChange,
    openQuickNoteModal,
    sessionClassrooms,
    activeClassroom,
    selectSessionClassroom,
    progressStats,
    getStudentBreakdown,
    getStudentEffectiveSheet,
    getCriterionValuesFromSheet,
    getReflectedGroupEarnedPoints,
    getLowScoreReminder,
  } = controller;

  const orderedStudentIds = React.useMemo(
    () => classStudents.map((s) => s.id),
    [classStudents]
  );
  const studentTransition = useStudentTransitionDirection(
    selectedStudent?.id,
    orderedStudentIds
  );
  const sheetTransitionClass =
    studentTransition.direction === 'next'
      ? 'mech-sheet-next'
      : studentTransition.direction === 'prev'
      ? 'mech-sheet-prev'
      : '';

  if (!activeSession || !activeRubric) return null;

  const currentStudentEval = selectedStudent
    ? activeSession.evaluations[selectedStudent.id]
    : undefined;
  const currentScoreCalc = selectedStudent
    ? getStudentBreakdown(selectedStudent.id).effectiveCalc
    : null;
  const activeSheet = selectedStudent
    ? getStudentEffectiveSheet(selectedStudent.id)
    : {};
  const activeLowScoreRem = selectedStudent
    ? getLowScoreReminder(selectedStudent.id)
    : null;
  const isDeductMode = scoringEntryMode === 'deduct_from_100';
  const deductSummary =
    isDeductMode && selectedStudent && currentScoreCalc
      ? evaluateDeductDraftState(activeRubric, activeSheet)
      : null;

  return (
    <div className="w-full px-3 sm:px-5 py-2">
      <div className="sr-only" role="status" aria-live="polite">
        {statusAnnouncement}
      </div>

      <div className="folio-sheet p-3 sm:p-4 flex flex-col h-[calc(100dvh-76px)] min-h-0 overflow-hidden">
        {/* Compact Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-[var(--ink-rule)] shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={exitFastMode}
              aria-label="Geri"
              className="w-9 h-9 ink-btn-primary flex items-center justify-center cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-[var(--accent-stamp)] shrink-0" />
              <h1 className="font-display text-base font-semibold text-[var(--ink-primary)]">
                {activeClassroom?.name || 'Hızlı'}
              </h1>
            </div>

            {sessionClassrooms.length > 1 && (
              <div
                data-testid="fast-view-class-switcher"
                className="ink-segment-track flex items-center gap-0.5"
              >
                {sessionClassrooms.map((cls) => {
                  const isSelectedCls = activeClassroom?.id === cls.id;
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      data-testid={`fast-class-tab-${cls.id}`}
                      onClick={() => selectSessionClassroom(cls.id)}
                      className={`px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                        isSelectedCls ? 'ink-segment-active' : 'ink-segment-idle'
                      }`}
                    >
                      {cls.name}
                    </button>
                  );
                })}
              </div>
            )}

            <label htmlFor="fast-rubric-select" className="sr-only">
              Rubrik
            </label>
            <select
              id="fast-rubric-select"
              aria-label="Rubrik"
              value={activeRubric.id}
              onChange={(e) => changeSessionRubric(e.target.value)}
              className="ink-input px-2.5 py-1.5 text-xs font-semibold cursor-pointer max-w-[260px] truncate"
            >
              {availableSessionRubrics.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatRubricTitle(r.title)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <ScoringEntryModeSwitch
              mode={scoringEntryMode}
              onChange={setScoringEntryMode}
            />
            {distributeControl}
            <button
              type="button"
              onClick={togglePrecisionScoringMode}
              aria-pressed={precisionScoringMode}
              className={`px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                precisionScoringMode ? 'ink-btn-primary' : 'ink-btn-secondary'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Hassas</span>
            </button>

            <button
              type="button"
              onClick={toggleAutoAdvanceStudent}
              aria-pressed={autoAdvanceStudent}
              className={`px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1.5 ${
                autoAdvanceStudent ? 'ink-btn-primary' : 'ink-btn-secondary'
              }`}
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>Oto</span>
            </button>

            <button
              type="button"
              onClick={openMatrixView}
              className="ink-btn-secondary px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Table className="w-3.5 h-3.5 text-[var(--ink-secondary)]" />
              <span>Matris</span>
            </button>

            {downloadControl}
          </div>
        </div>

        {pendingRubricChange && (
          <div
            role="alert"
            className="mb-2.5 px-3 py-2 ink-notice-ochre flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs"
          >
            <span className="font-bold truncate">
              {formatRubricTitle(pendingRubricChange.targetRubric.title)}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  createNewSessionWithRubric(pendingRubricChange.targetRubric)
                }
                className="ink-btn-stamp px-2.5 py-1 font-semibold cursor-pointer"
              >
                Yeni
              </button>
              <button
                type="button"
                onClick={() =>
                  confirmResetAndChangeRubric(pendingRubricChange.targetRubric)
                }
                className="ink-btn-secondary px-2.5 py-1 font-semibold cursor-pointer"
              >
                Sıfırla
              </button>
              <button
                type="button"
                onClick={dismissPendingRubricChange}
                aria-label="İptal"
                className="p-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] rounded-[3px] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-12 gap-3.5 flex-1 min-h-0 overflow-hidden">
          {/* Left Column: Student Roster */}
          <div className="col-span-4 lg:col-span-3 flex flex-col min-h-0 border-r border-[var(--ink-rule)] pr-3">
            <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-[var(--ink-rule-soft)] shrink-0 font-mono-num text-xs font-semibold text-[var(--ink-muted)]">
              <span>{progressStats.fullyEvaluatedCount}/{classStudents.length}</span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-[var(--ink-rule-soft)] pr-0.5 pb-4">
              {classStudents.map((stu) => {
                const ev = activeSession.evaluations[stu.id];
                const calc = getStudentBreakdown(stu.id).effectiveCalc;
                const isSelected = stu.id === selectedStudent?.id;
                const hasObsData = hasStudentObservationData(ev);
                const lowScoreRem = getLowScoreReminder(stu.id);

                return (
                  <div
                    key={stu.id}
                    data-testid={`fast-student-card-${stu.id}`}
                    className={`w-full transition-colors flex items-center gap-1 pr-1.5 h-[52px] border-l-2 ${
                      isSelected
                        ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-l-[var(--accent-stamp)]'
                        : calc.isComplete
                        ? 'bg-[var(--paper-recessed)]/55 text-[var(--ink-primary)] border-l-[var(--accent-pine)] hover:bg-[var(--paper-hover)]'
                        : calc.completedCriteriaCount > 0
                        ? 'bg-[var(--paper-sheet)] text-[var(--ink-primary)] border-l-[var(--accent-ochre)] hover:bg-[var(--paper-hover)]'
                        : 'bg-[var(--paper-sheet)] text-[var(--ink-secondary)] border-l-transparent hover:bg-[var(--paper-hover)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        selectStudent(stu.id);
                        dismissFastCompletionBanner();
                      }}
                      className="flex-1 min-w-0 h-full text-left pl-2.5 pr-1 flex flex-col justify-center gap-0.5 cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 w-full min-w-0">
                        <span
                          className={`font-mono-num text-[11px] font-semibold shrink-0 ${
                            isSelected
                              ? 'text-[var(--paper-recessed)]/75'
                              : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          #{stu.studentNumber}
                        </span>
                        <span className="min-w-0 text-xs font-semibold truncate">
                          {stu.fullName}
                        </span>
                      </div>

                      <div
                        className={`w-full truncate text-[10px] font-mono-num font-semibold ${
                          isSelected
                            ? 'text-[var(--paper-recessed)]/80'
                            : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {calc.completedCriteriaCount}/{calc.totalCriteriaCount}
                        {calc.dualResult ? (
                          <span>
                            {' '}
                            · {calc.dualResult.finalBookPresentationScoreOutOf100 ?? '—'}/
                            {calc.dualResult.finalSpeakingScoreOutOf100 ?? '—'}
                          </span>
                        ) : calc.isComplete &&
                          calc.finalScoreOutOf100 !== null ? (
                          <span> · {calc.finalScoreOutOf100}</span>
                        ) : null}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openQuickNoteModal(stu.id);
                      }}
                      data-testid={`fast-quick-note-icon-${stu.id}`}
                      aria-label={`${stu.fullName} not`}
                      className={`shrink-0 p-1.5 rounded-[3px] border transition-colors cursor-pointer flex items-center justify-center relative ${
                        isSelected
                          ? hasObsData
                            ? 'bg-[var(--paper-sheet)] text-[var(--ink-primary)] border-[var(--paper-sheet)]'
                            : 'bg-transparent text-[var(--paper-sheet)]/80 border-[var(--paper-sheet)]/30 hover:border-[var(--paper-sheet)]'
                          : hasObsData
                          ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)]'
                          : lowScoreRem.shouldRemind
                          ? 'ink-notice-ochre'
                          : 'bg-[var(--paper-sheet)] text-[var(--ink-muted)] border-[var(--ink-rule)] hover:border-[var(--accent-stamp)] hover:text-[var(--accent-stamp)]'
                      }`}
                    >
                      <MessageSquare className="w-3 h-3" />
                      {hasObsData && (
                        <span className="w-1.5 h-1.5 rounded-[1px] bg-[var(--accent-stamp)] absolute -top-0.5 -right-0.5" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column */}
          <div className="col-span-8 lg:col-span-9 flex flex-col min-h-0 overflow-hidden">
            {selectedStudent && currentScoreCalc ? (
              <>
                <div
                  key={`fast-head-${selectedStudent.id}-${studentTransition.tick}`}
                  className={`flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-[var(--ink-rule)] shrink-0 ${sheetTransitionClass}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-num text-xs font-semibold px-1.5 py-0.5 rounded-[3px] bg-[var(--paper-recessed)] text-[var(--ink-secondary)]">
                      #{selectedStudent.studentNumber}
                    </span>
                    <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)] truncate">
                      {selectedStudent.fullName}
                    </h2>
                    {deductSummary ? (
                      deductSummary.displayDualResult ? (
                        <DualResultsStrip
                          dualResult={deductSummary.displayDualResult}
                          completedCriteriaCount={
                            currentScoreCalc.completedCriteriaCount
                          }
                          totalCriteriaCount={
                            currentScoreCalc.totalCriteriaCount
                          }
                          variant="badges"
                        />
                      ) : (
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-[3px] text-xs font-bold border font-mono-num transition-colors duration-150 ${
                            !deductSummary.isDraft &&
                            deductSummary.displayScoreOutOf100 === 100
                              ? 'bg-[var(--accent-pine)] text-[#FAF6EE] border-[var(--accent-pine)]'
                              : 'bg-[var(--paper-recessed)] text-[var(--ink-primary)] border-[var(--ink-rule-strong)]'
                          }`}
                        >
                          <MechanicalScoreReadout
                            value={deductSummary.displayScoreOutOf100}
                            resetKey={selectedStudent.id}
                            isPerfectSeal={
                              !deductSummary.isDraft &&
                              deductSummary.displayScoreOutOf100 === 100
                            }
                          />
                          <span>/100</span>
                        </span>
                      )
                    ) : currentScoreCalc.dualResult ? (
                      <DualResultsStrip
                        dualResult={currentScoreCalc.dualResult}
                        completedCriteriaCount={
                          currentScoreCalc.completedCriteriaCount
                        }
                        totalCriteriaCount={currentScoreCalc.totalCriteriaCount}
                        variant="badges"
                      />
                    ) : currentScoreCalc.isComplete &&
                      currentScoreCalc.finalScoreOutOf100 !== null ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-xs font-bold bg-[var(--accent-pine)] text-[#FAF6EE] font-mono-num ${
                          currentScoreCalc.finalScoreOutOf100 === 100
                            ? 'mech-seal-100'
                            : ''
                        }`}
                      >
                        <Check className="w-3 h-3 stroke-[2.5]" />
                        <MechanicalScoreReadout
                          value={currentScoreCalc.finalScoreOutOf100}
                          resetKey={selectedStudent.id}
                          isPerfectSeal={
                            currentScoreCalc.finalScoreOutOf100 === 100
                          }
                        />
                      </span>
                    ) : currentScoreCalc.completedCriteriaCount > 0 ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-[3px] text-xs font-semibold bg-[var(--paper-recessed)] text-[var(--ink-secondary)] border border-[var(--ink-rule)] font-mono-num">
                        <MechanicalScoreReadout
                          value={currentScoreCalc.provisionalScoreOutOf100}
                          resetKey={selectedStudent.id}
                        />
                        <span className="ml-1">
                          ({currentScoreCalc.completedCriteriaCount}/
                          {currentScoreCalc.totalCriteriaCount})
                        </span>
                      </span>
                    ) : null}

                    {activeLowScoreRem?.shouldRemind && (
                      <button
                        type="button"
                        onClick={() => openQuickNoteModal(selectedStudent.id)}
                        data-testid="low-score-observation-reminder"
                        aria-label="Not ekle"
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-mono-num font-bold ink-notice-ochre cursor-pointer"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{activeLowScoreRem.consecutiveCount}×</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openQuickNoteModal(selectedStudent.id)}
                      data-testid="fast-active-student-quick-note-btn"
                      aria-label="Not"
                      className={`px-2.5 py-1 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                        hasStudentObservationData(currentStudentEval)
                          ? 'ink-btn-primary'
                          : 'ink-btn-secondary'
                      }`}
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>Not</span>
                    </button>

                    {fastCompletionBanner &&
                      fastCompletionBanner.completedStudentId &&
                      fastCompletionBanner.completedStudentId !==
                        selectedStudent.id && (
                        <button
                          type="button"
                          onClick={() => {
                            if (fastCompletionBanner.completedStudentId) {
                              selectStudent(
                                fastCompletionBanner.completedStudentId
                              );
                              dismissFastCompletionBanner();
                            }
                          }}
                          className="ink-btn-secondary px-2 py-1 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowLeft className="w-3 h-3" />
                          <span>{fastCompletionBanner.scoreOutOf100}</span>
                        </button>
                      )}

                    {fastCompletionBanner &&
                      fastCompletionBanner.nextStudentId &&
                      fastCompletionBanner.completedStudentId ===
                        selectedStudent.id && (
                        <button
                          type="button"
                          onClick={() => {
                            if (fastCompletionBanner.nextStudentId) {
                              selectStudent(fastCompletionBanner.nextStudentId);
                              dismissFastCompletionBanner();
                            }
                          }}
                          className="ink-btn-stamp px-2.5 py-1 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <span className="truncate max-w-[120px]">
                            {fastCompletionBanner.nextStudentName}
                          </span>
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      )}

                    <button
                      type="button"
                      onClick={() => resetStudentScores(selectedStudent.id)}
                      aria-label="Sıfırla"
                      className="w-7 h-7 rounded-[4px] border border-[var(--ink-rule)] text-[var(--ink-muted)] hover:bg-[var(--accent-carmine-soft)] hover:text-[var(--accent-carmine)] hover:border-[var(--accent-carmine-rule)] flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <EvaluationCriterionDeck
                  rubric={activeRubric}
                  sheet={activeSheet}
                  isDualRubric={isDualRubric}
                  viewMode="compact"
                  precisionScoringMode={precisionScoringMode}
                  layout="compact-list"
                  getCriterionValues={getCriterionValuesFromSheet}
                  getReflectedGroupPoints={(criterion) =>
                    getReflectedGroupEarnedPoints(selectedStudent.id, criterion)
                  }
                  scoringEntryMode={scoringEntryMode}
                  onSelectLevel={(critId, pts) =>
                    selectCriterionLevel(critId, pts, {
                      advanceStudentOnComplete: isDeductMode
                        ? false
                        : autoAdvanceStudent,
                    })
                  }
                  onSetDirectScore={(critId, dPts) =>
                    setDirectCriterionScore(critId, dPts, {
                      advanceStudentOnComplete: isDeductMode
                        ? false
                        : autoAdvanceStudent,
                    })
                  }
                  onClearScore={clearCriterionScore}
                  onStepDownDeduct={stepDownCriterionInDeductMode}
                  onRestoreFullDeduct={restoreCriterionFullInDeductMode}
                />

                {deductSummary && (
                  <div className="pt-2.5 mt-2 border-t border-[var(--ink-rule)] flex items-center justify-end gap-3 shrink-0">
                    {deductSummary.isDraft &&
                      deductSummary.deductedCriteriaCount > 0 && (
                        <MechanicalScoreReadout
                          value={`-${deductSummary.totalDeductionOutOf100}`}
                          resetKey={selectedStudent.id}
                          className="font-mono-num text-xs font-bold text-[var(--accent-carmine)]"
                        />
                      )}
                    <button
                      type="button"
                      onClick={confirmDeductStudentAndAdvance}
                      data-testid="fast-deduct-confirm-next-btn"
                      className={`${
                        deductSummary.displayScoreOutOf100 === 100
                          ? 'ink-btn-pine'
                          : 'ink-btn-stamp'
                      } mech-key inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0`}
                    >
                      <MechanicalScoreReadout
                        value={deductSummary.displayScoreOutOf100}
                        resetKey={selectedStudent.id}
                        className="font-mono-num"
                      />
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};
