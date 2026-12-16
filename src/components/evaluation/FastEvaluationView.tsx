import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  MessageSquare,
  RotateCcw,
  Sliders,
  Table,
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
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-900 text-white hover:bg-blue-950 flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Standart Görünüme Dön
            </button>
            <div className="flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-blue-900 shrink-0" />
              <h1 className="text-sm font-bold text-slate-900">
                Hızlı Değerlendirme Modu
                {activeClassroom ? ` (${activeClassroom.name})` : ''}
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
              Değerlendirme Rubriği Seçin
            </label>
            <select
              id="fast-rubric-select"
              aria-label="Değerlendirme Rubriği Seçin"
              value={activeRubric.id}
              onChange={(e) => changeSessionRubric(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 cursor-pointer max-w-[300px] truncate"
            >
              {availableSessionRubrics.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} ({r.criteria.length} Ölçüt)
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
              title="Ölçüt sınırları içinde doğrudan tam sayı puan girişi"
            >
              <Sliders className="w-3.5 h-3.5" />
              Hassas Tam Sayı Puanı
            </button>

            <button
              type="button"
              onClick={toggleAutoAdvanceStudent}
              aria-pressed={autoAdvanceStudent}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                autoAdvanceStudent
                  ? 'bg-slate-800 text-white border-slate-900'
                  : 'bg-slate-100 text-slate-600 border-slate-300'
              }`}
            >
              Otomatik Geçiş: {autoAdvanceStudent ? 'Açık' : 'Kapalı'}
            </button>

            <button
              type="button"
              onClick={openMatrixView}
              className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 text-slate-800 border border-slate-300 hover:bg-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Table className="w-3.5 h-3.5 text-slate-700" />
              Toplu Matris Özeti
            </button>

            {downloadControl}
          </div>
        </div>

        {pendingRubricChange && (
          <div
            role="alert"
            className="mb-2 p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs"
          >
            <div className="font-semibold">
              <span>
                Rubrik Değiştirme Koruması: {pendingRubricChange.reason}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  createNewSessionWithRubric(pendingRubricChange.targetRubric)
                }
                className="px-2.5 py-1 rounded bg-blue-900 text-white font-bold hover:bg-blue-950 cursor-pointer"
              >
                Yeni Oturumda Aç (Mevcut Notları Koru)
              </button>
              <button
                type="button"
                onClick={() =>
                  confirmResetAndChangeRubric(pendingRubricChange.targetRubric)
                }
                className="px-2.5 py-1 rounded bg-white border border-amber-400 text-amber-950 font-semibold hover:bg-amber-100 cursor-pointer"
              >
                Puanları Sıfırlayarak Değiştir
              </button>
              <button
                type="button"
                onClick={dismissPendingRubricChange}
                className="px-2 py-1 text-slate-700 font-medium hover:underline cursor-pointer"
              >
                İptal
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-12 gap-3 flex-1 min-h-0 overflow-hidden">
          {/* Left Column: Student Roster */}
          <div className="col-span-4 lg:col-span-3 flex flex-col min-h-0 border-r border-slate-200 pr-2.5">
            <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-100 shrink-0">
              <span className="text-xs font-bold text-slate-700">
                Öğrenciler ({classStudents.length})
              </span>
              <span className="text-[11px] font-mono-num font-semibold text-slate-800">
                {progressStats.fullyEvaluatedCount}/{classStudents.length} Tamam
              </span>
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
                    className={`w-full rounded-xl border transition-all flex items-center gap-1 pr-1.5 h-[56px] ${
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
                        <span
                          title={stu.fullName}
                          className="min-w-0 text-xs font-bold truncate"
                        >
                          {stu.fullName}
                        </span>
                      </div>

                      <div
                        className={`w-full truncate text-[10px] font-semibold ${
                          isSelected ? 'text-blue-100' : 'text-slate-600'
                        }`}
                      >
                        {calc.completedCriteriaCount}/{calc.totalCriteriaCount}{' '}
                        ölçüt
                        {calc.dualResult ? (
                          <span
                            title={`Kitap: ${calc.dualResult.finalBookPresentationScoreOutOf100 ?? 'Taslak'}; Konuşma: ${calc.dualResult.finalSpeakingScoreOutOf100 ?? 'Taslak'}`}
                          >
                            {' '}
                            · K:{' '}
                            {calc.dualResult
                              .finalBookPresentationScoreOutOf100 ?? '—'}{' '}
                            · Kn:{' '}
                            {calc.dualResult.finalSpeakingScoreOutOf100 ?? '—'}
                          </span>
                        ) : calc.isComplete &&
                          calc.finalScoreOutOf100 !== null ? (
                          <span> · {calc.finalScoreOutOf100} puan</span>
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
                      aria-label={
                        hasObsData
                          ? `${stu.fullName}: gözlem notunu düzenle`
                          : lowScoreRem.shouldRemind
                          ? `${stu.fullName}: gözlem notu ekle hatırlatması`
                          : `${stu.fullName}: gözlem notu ekle`
                      }
                      title={
                        hasObsData
                          ? `Hızlı Gözlem Notunu Düzenle (${stu.fullName})${
                              ev?.note ? `: "${ev.note}"` : ''
                            }`
                          : lowScoreRem.shouldRemind
                          ? `${stu.fullName}: Üst üste 3 düşük puan — gözlem notu ekle`
                          : `${stu.fullName} için Hızlı Gözlem Notu Ekle`
                      }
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

          {/* Right Column: Selected Student Header + Shared EvaluationCriterionDeck */}
          <div className="col-span-8 lg:col-span-9 flex flex-col min-h-0 overflow-hidden">
            {selectedStudent && currentScoreCalc ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-200 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-num text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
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
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold bg-slate-100 text-slate-800 border border-slate-300 font-mono-num">
                          {deductSummary.isDraft
                            ? 'Taslak Puan'
                            : 'Kesin Not'}
                          : {deductSummary.displayScoreOutOf100} / 100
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
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold bg-blue-900 text-white border border-blue-950 font-mono-num">
                        <Check className="w-3.5 h-3.5 text-blue-200 stroke-[2.5]" />
                        Kesin Not: {currentScoreCalc.finalScoreOutOf100} / 100 ·{' '}
                        {currentScoreCalc.performanceLabel}
                      </span>
                    ) : currentScoreCalc.completedCriteriaCount > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold bg-slate-100 text-slate-800 border border-slate-300 font-mono-num">
                        Toplam Puan (Taslak):{' '}
                        {currentScoreCalc.provisionalScoreOutOf100} / 100 ·{' '}
                        {currentScoreCalc.completedCriteriaCount}/
                        {currentScoreCalc.totalCriteriaCount} ölçüt
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-600">
                        Puanlanmadı (0/{currentScoreCalc.totalCriteriaCount})
                      </span>
                    )}

                    {activeLowScoreRem?.shouldRemind && (
                      <button
                        type="button"
                        onClick={() => openQuickNoteModal(selectedStudent.id)}
                        data-testid="low-score-observation-reminder"
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 cursor-pointer"
                        title="Üst üste 3 değerlendirmede düşük puan (1 veya 2) — Gözlem notu eklemek için tıklayın"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span>Gözlem notu ekle</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openQuickNoteModal(selectedStudent.id)}
                      data-testid="fast-active-student-quick-note-btn"
                      aria-label={`${selectedStudent.fullName} için Hızlı Gözlem Notu`}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                        hasStudentObservationData(currentStudentEval)
                          ? 'bg-slate-800 text-white border-slate-900 hover:bg-slate-900'
                          : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                      }`}
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>Hızlı Gözlem Notu</span>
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
                          className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold hover:bg-slate-200 flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowLeft className="w-3 h-3" />
                          Önceki: {fastCompletionBanner.completedStudentName} (
                          {fastCompletionBanner.scoreOutOf100}P)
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
                          className="px-2.5 py-1 rounded-lg bg-blue-900 text-white text-xs font-bold hover:bg-blue-950 cursor-pointer"
                        >
                          Sıradaki: {fastCompletionBanner.nextStudentName} →
                        </button>
                      )}

                    <button
                      type="button"
                      onClick={() => resetStudentScores(selectedStudent.id)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-100 flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Sıfırla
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
                  <div className="pt-2.5 mt-2 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                    <span className="text-xs font-medium text-slate-500">
                      {deductSummary.isDraft
                        ? deductSummary.deductedCriteriaCount > 0
                          ? `Taslak · ${deductSummary.deductedCriteriaCount} ölçütte -${deductSummary.totalDeductionOutOf100} puan`
                          : 'Taslak · Eksik yok (100 puan)'
                        : 'Onaylandı · Kaydedildi'}
                    </span>
                    <button
                      type="button"
                      onClick={confirmDeductStudentAndAdvance}
                      data-testid="fast-deduct-confirm-next-btn"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors whitespace-nowrap shrink-0"
                    >
                      <span className="font-mono-num">
                        {deductSummary.displayScoreOutOf100}
                      </span>
                      <span>Onayla &amp; Sonraki →</span>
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
