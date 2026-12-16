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
import type { EvaluationController } from './useEvaluationController.ts';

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

      <div className="bg-white border border-slate-300 rounded-2xl p-3 flex flex-col h-[calc(100dvh-76px)] min-h-0 overflow-hidden shadow-xs">
        {/* Compact Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-200 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={exitFastMode}
              aria-label="Geri"
              className="w-9 h-9 rounded-xl bg-blue-900 text-white hover:bg-blue-950 flex items-center justify-center cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-blue-900 shrink-0" />
              <h1 className="text-sm font-bold text-slate-900">
                {activeClassroom?.name || 'Hızlı'}
              </h1>
            </div>

            {sessionClassrooms.length > 1 && (
              <div
                data-testid="fast-view-class-switcher"
                className="flex items-center gap-1 bg-slate-100 border border-slate-300 rounded-xl p-0.5"
              >
                {sessionClassrooms.map((cls) => {
                  const isSelectedCls = activeClassroom?.id === cls.id;
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      data-testid={`fast-class-tab-${cls.id}`}
                      onClick={() => selectSessionClassroom(cls.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        isSelectedCls
                          ? 'bg-blue-900 text-white'
                          : 'text-slate-700 hover:bg-white'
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
              className="px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 cursor-pointer max-w-[260px] truncate"
            >
              {availableSessionRubrics.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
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
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                precisionScoringMode
                  ? 'bg-blue-900 text-white border-blue-950'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Hassas</span>
            </button>

            <button
              type="button"
              onClick={toggleAutoAdvanceStudent}
              aria-pressed={autoAdvanceStudent}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors flex items-center gap-1.5 ${
                autoAdvanceStudent
                  ? 'bg-slate-800 text-white border-slate-900'
                  : 'bg-slate-100 text-slate-600 border-slate-300'
              }`}
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>Oto</span>
            </button>

            <button
              type="button"
              onClick={openMatrixView}
              className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-800 border border-slate-300 hover:bg-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Table className="w-3.5 h-3.5 text-slate-700" />
              <span>Matris</span>
            </button>

            {downloadControl}
          </div>
        </div>

        {pendingRubricChange && (
          <div
            role="alert"
            className="mb-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs"
          >
            <span className="font-bold truncate">
              {pendingRubricChange.targetRubric.title}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  createNewSessionWithRubric(pendingRubricChange.targetRubric)
                }
                className="px-2.5 py-1 rounded-lg bg-blue-900 text-white font-bold hover:bg-blue-950 cursor-pointer"
              >
                Yeni
              </button>
              <button
                type="button"
                onClick={() =>
                  confirmResetAndChangeRubric(pendingRubricChange.targetRubric)
                }
                className="px-2.5 py-1 rounded-lg bg-white border border-amber-400 text-amber-950 font-semibold hover:bg-amber-100 cursor-pointer"
              >
                Sıfırla
              </button>
              <button
                type="button"
                onClick={dismissPendingRubricChange}
                aria-label="İptal"
                className="p-1 text-slate-700 hover:bg-amber-100 rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-12 gap-3 flex-1 min-h-0 overflow-hidden">
          {/* Left Column: Student Roster */}
          <div className="col-span-4 lg:col-span-3 flex flex-col min-h-0 border-r border-slate-200 pr-2.5">
            <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-100 shrink-0 font-mono-num text-xs font-bold text-slate-600">
              <span>{progressStats.fullyEvaluatedCount}/{classStudents.length}</span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-1 pr-0.5 pb-4">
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
                    className={`w-full rounded-xl border transition-all flex items-center gap-1 pr-1.5 h-[52px] ${
                      isSelected
                        ? 'bg-blue-900 border-blue-950 text-white shadow-xs'
                        : calc.isComplete
                        ? 'bg-slate-100 border-slate-300 text-slate-900 hover:bg-slate-200/70'
                        : calc.completedCriteriaCount > 0
                        ? 'bg-slate-50 border-slate-300 text-slate-900 hover:bg-slate-100'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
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
                          className={`font-mono-num text-[11px] font-bold shrink-0 ${
                            isSelected ? 'text-blue-200' : 'text-slate-400'
                          }`}
                        >
                          #{stu.studentNumber}
                        </span>
                        <span className="min-w-0 text-xs font-bold truncate">
                          {stu.fullName}
                        </span>
                      </div>

                      <div
                        className={`w-full truncate text-[10px] font-mono-num font-semibold ${
                          isSelected ? 'text-blue-100' : 'text-slate-500'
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
                      className={`shrink-0 p-1.5 rounded-lg border transition-colors cursor-pointer flex items-center justify-center relative ${
                        isSelected
                          ? hasObsData
                            ? 'bg-white text-blue-950 border-white hover:bg-slate-100'
                            : 'bg-blue-800 text-blue-100 border-blue-700 hover:bg-blue-950'
                          : hasObsData
                          ? 'bg-slate-800 text-white border-slate-900 hover:bg-slate-900'
                          : lowScoreRem.shouldRemind
                          ? 'bg-amber-100 text-amber-950 border-amber-300'
                          : 'bg-white text-slate-500 border-slate-200 hover:border-blue-900 hover:text-blue-900'
                      }`}
                    >
                      <MessageSquare className="w-3 h-3" />
                      {hasObsData && (
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-400 absolute -top-0.5 -right-0.5" />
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
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-200 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-num text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                      #{selectedStudent.studentNumber}
                    </span>
                    <h2 className="text-base font-bold text-slate-900 truncate">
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
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold bg-slate-100 text-slate-800 border border-slate-300 font-mono-num">
                          {deductSummary.displayScoreOutOf100}/100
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
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-blue-900 text-white font-mono-num">
                        <Check className="w-3 h-3 text-blue-200 stroke-[2.5]" />
                        {currentScoreCalc.finalScoreOutOf100}
                      </span>
                    ) : currentScoreCalc.completedCriteriaCount > 0 ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold bg-slate-100 text-slate-700 border border-slate-300 font-mono-num">
                        {currentScoreCalc.provisionalScoreOutOf100} ({currentScoreCalc.completedCriteriaCount}/{currentScoreCalc.totalCriteriaCount})
                      </span>
                    ) : null}

                    {activeLowScoreRem?.shouldRemind && (
                      <button
                        type="button"
                        onClick={() => openQuickNoteModal(selectedStudent.id)}
                        data-testid="low-score-observation-reminder"
                        aria-label="Not ekle"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-mono-num font-bold bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 cursor-pointer"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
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
                      className={`px-2.5 py-1 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                        hasStudentObservationData(currentStudentEval)
                          ? 'bg-slate-800 text-white border-slate-900 hover:bg-slate-900'
                          : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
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
                          className="px-2 py-1 rounded-lg bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold hover:bg-slate-200 flex items-center gap-1 cursor-pointer"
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
                          className="px-2.5 py-1 rounded-lg bg-blue-900 text-white text-xs font-bold hover:bg-blue-950 flex items-center gap-1 cursor-pointer"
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
                      className="w-7 h-7 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-rose-600 flex items-center justify-center cursor-pointer"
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
                  <div className="pt-2.5 mt-2 border-t border-slate-200 flex items-center justify-end gap-3 shrink-0">
                    {deductSummary.isDraft &&
                      deductSummary.deductedCriteriaCount > 0 && (
                        <span className="font-mono-num text-xs font-bold text-rose-700">
                          -{deductSummary.totalDeductionOutOf100}
                        </span>
                      )}
                    <button
                      type="button"
                      onClick={confirmDeductStudentAndAdvance}
                      data-testid="fast-deduct-confirm-next-btn"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors whitespace-nowrap shrink-0"
                    >
                      <span className="font-mono-num">
                        {deductSummary.displayScoreOutOf100}
                      </span>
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
