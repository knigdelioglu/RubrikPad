import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FastForward,
  MessageSquare,
  RotateCcw,
  Search,
  Sliders,
  Tag,
  Users,
  X,
} from 'lucide-react';
import { QUICK_OBSERVATION_TAGS } from '../../data/seedData.ts';
import { hasStudentObservationData } from '../../domain/index.ts';
import { evaluateDeductDraftState } from '../../scoring/index.ts';
import { CriterionFocusToolbar } from './RubricCriterionCard.tsx';
import {
  DualResultsStrip,
  EvaluationCriterionDeck,
  getPersonInitials,
} from './EvaluationSharedBlocks.tsx';
import { ScoringEntryModeSwitch } from './ScoringEntryModeSwitch.tsx';
import type { EvaluationController } from './useEvaluationController.ts';

interface IndividualEvaluationViewProps {
  controller: EvaluationController;
}

export const IndividualEvaluationView: React.FC<
  IndividualEvaluationViewProps
> = ({ controller }) => {
  const {
    activeSession,
    activeRubric,
    isDualRubric,
    classStudents,
    sessionClassrooms,
    activeClassroom,
    selectSessionClassroom,
    selectedStudent,
    selectStudent,
    studentFilter,
    setStudentFilter,
    filteredStudents,
    cardViewMode,
    autoAdvanceStudent,
    toggleAutoAdvanceStudent,
    precisionScoringMode,
    togglePrecisionScoringMode,
    scoringEntryMode,
    setScoringEntryMode,
    focusModeEnabled,
    setFocusModeEnabled,
    focusDisplayMode,
    setFocusDisplayMode,
    setFocusedCriterionIndex,
    toggleFocusModeForSheet,
    syncFocusToFirstUnscored,
    getFocusStepSummaryForSheet,
    advanceFocusAfterEdit,
    selectCriterionLevel,
    setDirectCriterionScore,
    clearCriterionScore,
    stepDownCriterionInDeductMode,
    restoreCriterionFullInDeductMode,
    confirmDeductStudentAndAdvance,
    resetStudentScores,
    switchActiveScoreSource,
    updateSelectedStudentNote,
    toggleSelectedStudentTag,
    justCompletedBanner,
    dismissJustCompletedBanner,
    openQuickNoteModal,
    progressStats,
    pendingStudentsCount,
    getStudentBreakdown,
    getStudentEffectiveSheet,
    getCriterionValuesFromSheet,
    getReflectedGroupEarnedPoints,
    getLowScoreReminder,
  } = controller;

  const [searchQuery, setSearchQuery] = useState('');
  const [showPortraitRosterDrawer, setShowPortraitRosterDrawer] =
    useState(false);
  const rosterRef = useRef<HTMLElement>(null);
  const [rosterHeight, setRosterHeight] = useState<number>();

  useEffect(() => {
    const updateRosterHeight = () => {
      const roster = rosterRef.current;
      if (!roster || window.innerWidth < 1024) {
        setRosterHeight(undefined);
        return;
      }
      setRosterHeight(
        Math.max(
          180,
          window.innerHeight - Math.max(76, roster.getBoundingClientRect().top) - 16
        )
      );
    };
    updateRosterHeight();
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(updateRosterHeight);
    observer?.observe(document.body);
    window.addEventListener('scroll', updateRosterHeight, { passive: true });
    window.addEventListener('resize', updateRosterHeight);
    return () => {
      window.removeEventListener('scroll', updateRosterHeight);
      window.removeEventListener('resize', updateRosterHeight);
      observer?.disconnect();
    };
  }, []);

  const activeSheet = useMemo(
    () =>
      selectedStudent ? getStudentEffectiveSheet(selectedStudent.id) : {},
    [selectedStudent, getStudentEffectiveSheet]
  );

  useEffect(() => {
    syncFocusToFirstUnscored(activeSheet);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStudent?.id, activeRubric?.id]);

  const searchedStudents = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    if (!q) return filteredStudents;
    return filteredStudents.filter(
      (stu) =>
        stu.fullName.toLocaleLowerCase('tr-TR').includes(q) ||
        stu.studentNumber.toLocaleLowerCase('tr-TR').includes(q)
    );
  }, [filteredStudents, searchQuery]);

  const currentStudentIndex = useMemo(
    () => classStudents.findIndex((s) => s.id === selectedStudent?.id),
    [classStudents, selectedStudent]
  );

  const prevStudent =
    currentStudentIndex > 0 ? classStudents[currentStudentIndex - 1] : null;
  const nextStudent =
    currentStudentIndex >= 0 && currentStudentIndex < classStudents.length - 1
      ? classStudents[currentStudentIndex + 1]
      : null;

  if (!activeSession || !activeRubric) return null;

  const currentStudentEval = selectedStudent
    ? activeSession.evaluations[selectedStudent.id]
    : undefined;
  const activeLowScoreReminder = selectedStudent
    ? getLowScoreReminder(selectedStudent.id)
    : null;
  const breakdown = selectedStudent
    ? getStudentBreakdown(selectedStudent.id)
    : null;
  const effectiveCalc = breakdown?.effectiveCalc;
  const groupCalc = breakdown?.groupCalc;
  const activeSource = breakdown?.activeSource ?? 'individual';
  const hasGroupData =
    Boolean(groupCalc && groupCalc.completedCriteriaCount > 0) ||
    Boolean(currentStudentEval?.groupNote);

  const isDeductMode = scoringEntryMode === 'deduct_from_100';
  const deductSummary =
    isDeductMode && selectedStudent && effectiveCalc
      ? evaluateDeductDraftState(activeRubric, activeSheet)
      : null;

  const focusStepSummary = getFocusStepSummaryForSheet(activeSheet);
  const completedStudentsCount = progressStats.fullyEvaluatedCount;

  const focusObservationNoteInput = () => {
    const el = document.getElementById(
      'student-obs-note'
    ) as HTMLTextAreaElement | null;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus();
    }
  };

  const isScoreFinal = deductSummary
    ? !deductSummary.isDraft
    : Boolean(effectiveCalc?.isComplete);
  const displayScore = deductSummary
    ? deductSummary.displayScoreOutOf100
    : effectiveCalc?.finalScoreOutOf100 ??
      effectiveCalc?.provisionalScoreOutOf100 ??
      0;

  return (
    <div className="space-y-3">
      {/* Portrait Tablet / Mobile Quick Student Switcher Bar (< 1024px) */}
      <div className="lg:hidden bg-white border border-slate-200 rounded-xl p-2 shadow-xs flex items-center justify-between gap-2">
        <button
          type="button"
          disabled={!prevStudent}
          onClick={() => {
            if (prevStudent) {
              selectStudent(prevStudent.id);
              dismissJustCompletedBanner();
            }
          }}
          aria-label="Önceki"
          className="w-10 h-10 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 disabled:opacity-40 flex items-center justify-center cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setShowPortraitRosterDrawer(!showPortraitRosterDrawer)}
          className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-300 text-left flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="text-xs font-bold text-slate-900 truncate">
            {selectedStudent
              ? `#${selectedStudent.studentNumber} ${selectedStudent.fullName}`
              : '—'}
          </span>
          <span className="font-mono-num text-[11px] font-bold text-blue-900 bg-white px-2 py-0.5 rounded-md border border-slate-300 shrink-0">
            {currentStudentIndex + 1}/{classStudents.length}
          </span>
        </button>

        <button
          type="button"
          disabled={!nextStudent}
          onClick={() => {
            if (nextStudent) {
              selectStudent(nextStudent.id);
              dismissJustCompletedBanner();
            }
          }}
          aria-label="Sonraki"
          className="w-10 h-10 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 disabled:opacity-40 flex items-center justify-center cursor-pointer shrink-0"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Roster Panel */}
        <aside
          ref={rosterRef}
          style={rosterHeight === undefined ? undefined : { height: rosterHeight }}
          className={`${
            showPortraitRosterDrawer ? 'block' : 'hidden'
          } lg:flex lg:col-span-4 xl:col-span-3 min-w-0 flex-col bg-white border border-slate-300 rounded-2xl overflow-hidden shadow-xs lg:sticky lg:top-[76px] lg:max-h-[calc(100dvh-92px)]`}
        >
          <div className="p-3 border-b border-slate-200 bg-slate-50 space-y-2 shrink-0">
            {sessionClassrooms.length > 1 && (
              <div
                data-testid="individual-view-class-switcher"
                className="flex min-w-0 gap-1 overflow-x-auto overscroll-x-contain pb-0.5"
              >
                {sessionClassrooms.map((cls) => {
                  const isSelectedCls = activeClassroom?.id === cls.id;
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      data-testid={`individual-class-tab-${cls.id}`}
                      onClick={() => {
                        selectSessionClassroom(cls.id);
                        dismissJustCompletedBanner();
                      }}
                      className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        isSelectedCls
                          ? 'bg-blue-900 text-white shadow-xs'
                          : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                      }`}
                    >
                      {cls.name}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              {activeClassroom ? (
                <span
                  data-testid="individual-active-classroom-badge"
                  className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-xs font-bold text-blue-900"
                >
                  {activeClassroom.name}
                </span>
              ) : (
                <Users className="w-4 h-4 text-slate-500" />
              )}
              <span className="text-xs font-mono-num font-bold text-slate-700">
                {completedStudentsCount}/{classStudents.length}
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Ara"
                placeholder="Ara"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Temizle"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-200/80 rounded-xl text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setStudentFilter('all')}
                className={`py-1.5 rounded-lg transition-colors cursor-pointer ${
                  studentFilter === 'all'
                    ? 'bg-blue-900 text-white shadow-xs font-bold'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Tümü {classStudents.length}
              </button>
              <button
                type="button"
                onClick={() => setStudentFilter('pending')}
                className={`py-1.5 rounded-lg transition-colors cursor-pointer ${
                  studentFilter === 'pending'
                    ? 'bg-blue-900 text-white shadow-xs font-bold'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Bekleyen {pendingStudentsCount}
              </button>
              <button
                type="button"
                onClick={() => setStudentFilter('completed')}
                className={`py-1.5 rounded-lg transition-colors cursor-pointer ${
                  studentFilter === 'completed'
                    ? 'bg-blue-900 text-white shadow-xs font-bold'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Bitti {completedStudentsCount}
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-200/80 max-h-[60dvh] lg:max-h-none lg:flex-1 min-h-0 overflow-y-auto overscroll-contain pb-4">
            {searchedStudents.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">—</div>
            ) : (
              searchedStudents.map((stu) => {
                const ev = activeSession.evaluations[stu.id];
                const stuBreakdown = getStudentBreakdown(stu.id);
                const calc = stuBreakdown.effectiveCalc;
                const isSelected = stu.id === selectedStudent?.id;
                const hasObsData = hasStudentObservationData(ev);
                const lowScoreRem = getLowScoreReminder(stu.id);

                return (
                  <div
                    key={stu.id}
                    data-testid={`student-card-${stu.id}`}
                    className={`w-full h-[64px] flex items-center gap-1.5 pr-2.5 transition-colors ${
                      isSelected
                        ? 'bg-blue-50/90 ring-2 ring-inset ring-blue-900'
                        : calc.isComplete
                        ? 'bg-slate-50/60 hover:bg-slate-100/70'
                        : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        selectStudent(stu.id);
                        dismissJustCompletedBanner();
                        setShowPortraitRosterDrawer(false);
                      }}
                      className="flex-1 min-w-0 h-full text-left pl-3 pr-1 flex items-center gap-2.5 cursor-pointer"
                    >
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                          isSelected
                            ? 'bg-blue-900 text-white shadow-2xs'
                            : calc.isComplete
                            ? 'bg-slate-700 text-white'
                            : calc.completedCriteriaCount > 0
                            ? 'bg-slate-200 text-slate-800 border border-slate-300'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {getPersonInitials(stu.fullName)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center min-w-0 gap-1.5">
                          <span
                            className={`font-mono-num text-xs font-bold shrink-0 ${
                              isSelected ? 'text-blue-900' : 'text-slate-400'
                            }`}
                          >
                            #{stu.studentNumber}
                          </span>
                          <span
                            className={`min-w-0 text-sm font-bold truncate ${
                              isSelected ? 'text-slate-950' : 'text-slate-800'
                            }`}
                          >
                            {stu.fullName}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-mono-num text-slate-500 whitespace-nowrap overflow-hidden">
                          <span>
                            {calc.completedCriteriaCount}/{calc.totalCriteriaCount}
                          </span>
                          {stuBreakdown.individualCalc.completedCriteriaCount >
                            0 &&
                            stuBreakdown.groupCalc.completedCriteriaCount > 0 && (
                              <Users className="w-3 h-3 shrink-0" />
                            )}
                          {calc.dualResult ? (
                            <span className="font-semibold text-slate-700">
                              · {calc.dualResult.finalBookPresentationScoreOutOf100 ?? '—'}/
                              {calc.dualResult.finalSpeakingScoreOutOf100 ?? '—'}
                            </span>
                          ) : calc.isComplete &&
                            calc.finalScoreOutOf100 !== null ? (
                            <span className="font-bold text-slate-800">
                              · {calc.finalScoreOutOf100}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openQuickNoteModal(stu.id);
                      }}
                      data-testid={`quick-note-icon-${stu.id}`}
                      aria-label={`${stu.fullName} not`}
                      className={`shrink-0 w-8 h-8 rounded-xl border transition-colors cursor-pointer flex items-center justify-center relative ${
                        hasObsData
                          ? 'bg-slate-800 text-white border-slate-900 hover:bg-slate-900'
                          : lowScoreRem.shouldRemind
                          ? 'bg-amber-100 text-amber-950 border-amber-300 hover:bg-amber-200'
                          : 'bg-white text-slate-500 border-slate-200 hover:border-blue-900 hover:text-blue-900 hover:bg-slate-50'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {hasObsData && (
                        <span className="w-2 h-2 rounded-full bg-blue-400 border border-slate-900 absolute -top-0.5 -right-0.5" />
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Active Student Rubric Deck */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-3.5">
          {justCompletedBanner && (
            <div
              role="status"
              aria-live="polite"
              className="bg-slate-900 text-white rounded-2xl px-4 py-2.5 shadow-sm border border-slate-800 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0 text-xs sm:text-sm font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="truncate">
                  {justCompletedBanner.completedStudentName}
                </span>
                <span className="font-mono-num text-blue-300 shrink-0">
                  {justCompletedBanner.scoreOutOf100}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {justCompletedBanner.completedStudentId !==
                  selectedStudent?.id && (
                  <button
                    type="button"
                    onClick={() => {
                      selectStudent(justCompletedBanner.completedStudentId);
                      dismissJustCompletedBanner();
                    }}
                    aria-label="Geri"
                    className="px-2.5 py-1.5 rounded-xl bg-white text-slate-900 text-xs font-bold hover:bg-slate-100 flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Geri</span>
                  </button>
                )}

                {justCompletedBanner.completedStudentId ===
                  selectedStudent?.id &&
                  justCompletedBanner.nextStudentId && (
                    <button
                      type="button"
                      onClick={() => {
                        if (justCompletedBanner.nextStudentId) {
                          selectStudent(justCompletedBanner.nextStudentId);
                          dismissJustCompletedBanner();
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white text-slate-900 text-xs font-bold hover:bg-slate-100 flex items-center gap-1 cursor-pointer"
                    >
                      <span className="truncate max-w-[140px]">
                        {justCompletedBanner.nextStudentName}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}

                <button
                  type="button"
                  onClick={dismissJustCompletedBanner}
                  aria-label="Kapat"
                  className="p-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {selectedStudent && effectiveCalc ? (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 space-y-5 shadow-xs">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight truncate max-w-[260px] sm:max-w-[400px]">
                      {selectedStudent.fullName}
                    </h2>
                    <span className="font-mono-num text-sm font-semibold text-slate-400 shrink-0">
                      #{selectedStudent.studentNumber}
                    </span>

                    {activeLowScoreReminder?.shouldRemind && (
                      <button
                        type="button"
                        onClick={focusObservationNoteInput}
                        data-testid="low-score-observation-reminder"
                        aria-label="Düşük puan uyarısı"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-mono-num font-bold bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 transition-colors cursor-pointer shrink-0"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-800 shrink-0" />
                        <span>{activeLowScoreReminder.consecutiveCount}×</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-baseline gap-1 shrink-0 ml-auto" aria-live="polite">
                    <span
                      data-testid="student-header-total-score"
                      className={`font-mono-num text-2xl sm:text-3xl font-extrabold tracking-tight ${
                        isScoreFinal ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      {displayScore}
                    </span>
                    <span className="font-mono-num text-sm font-medium text-slate-400">
                      /100
                    </span>
                  </div>
                </div>

                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isScoreFinal ? 'bg-slate-900' : 'bg-blue-900/60'
                    }`}
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(
                          100,
                          deductSummary
                            ? deductSummary.displayScoreOutOf100
                            : effectiveCalc.completedCriteriaCount === 0
                            ? 0
                            : displayScore
                        )
                      )}%`,
                    }}
                  />
                </div>

                <div
                  data-testid="evaluation-controls-toolbar"
                  className="flex flex-wrap items-center justify-between gap-2 pt-0.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <ScoringEntryModeSwitch
                      mode={scoringEntryMode}
                      onChange={setScoringEntryMode}
                    />
                    <CriterionFocusToolbar
                      focusModeEnabled={focusModeEnabled}
                      onToggleFocusMode={() =>
                        toggleFocusModeForSheet(activeSheet)
                      }
                      focusDisplayMode={focusDisplayMode}
                      onChangeFocusDisplayMode={setFocusDisplayMode}
                    />

                    {hasGroupData && (
                      <div className="inline-flex items-center gap-0.5 bg-slate-100 border border-slate-200 rounded-xl p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            switchActiveScoreSource(
                              selectedStudent.id,
                              'individual'
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                            activeSource === 'individual'
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Bireysel
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            switchActiveScoreSource(selectedStudent.id, 'group')
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                            activeSource === 'group'
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Grup
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => openQuickNoteModal(selectedStudent.id)}
                      data-testid="active-student-quick-note-btn"
                      aria-label="Not"
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer min-h-[34px] ${
                        hasStudentObservationData(currentStudentEval)
                          ? 'bg-slate-900 text-white border-slate-950 hover:bg-slate-950'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Not</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleAutoAdvanceStudent}
                      aria-pressed={autoAdvanceStudent}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer min-h-[34px] flex items-center gap-1.5 ${
                        autoAdvanceStudent
                          ? 'bg-slate-900 text-white border-slate-950'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <FastForward className="w-3.5 h-3.5" />
                      <span>Oto</span>
                    </button>

                    <button
                      type="button"
                      onClick={togglePrecisionScoringMode}
                      aria-pressed={precisionScoringMode}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer min-h-[34px] ${
                        precisionScoringMode
                          ? 'bg-slate-900 text-white border-slate-950'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Hassas</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => resetStudentScores(selectedStudent.id)}
                      aria-label="Sıfırla"
                      className="w-9 h-[34px] rounded-xl border border-slate-200 text-slate-500 hover:text-rose-700 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {(deductSummary?.displayDualResult ||
                  effectiveCalc.dualResult) && (
                  <DualResultsStrip
                    dualResult={
                      (deductSummary?.displayDualResult ||
                        effectiveCalc.dualResult)!
                    }
                    completedCriteriaCount={
                      effectiveCalc.completedCriteriaCount
                    }
                    totalCriteriaCount={effectiveCalc.totalCriteriaCount}
                    showContentCount
                  />
                )}
              </div>

              <EvaluationCriterionDeck
                rubric={activeRubric}
                sheet={activeSheet}
                isDualRubric={isDualRubric}
                viewMode={cardViewMode}
                precisionScoringMode={precisionScoringMode}
                focusModeEnabled={focusModeEnabled}
                focusDisplayMode={focusDisplayMode}
                focusStepSummary={focusStepSummary}
                onSelectFocusStep={setFocusedCriterionIndex}
                onExitFocusMode={() => setFocusModeEnabled(false)}
                getCriterionValues={getCriterionValuesFromSheet}
                getReflectedGroupPoints={(criterion) =>
                  getReflectedGroupEarnedPoints(selectedStudent.id, criterion)
                }
                scoringEntryMode={scoringEntryMode}
                onSelectLevel={(critId, pts, cIdx) => {
                  selectCriterionLevel(critId, pts, {
                    advanceStudentOnComplete: isDeductMode
                      ? false
                      : autoAdvanceStudent,
                  });
                  advanceFocusAfterEdit(activeSheet, cIdx, critId, {
                    type: 'level',
                    points: pts,
                  });
                }}
                onSetDirectScore={(critId, dPts, cIdx) => {
                  setDirectCriterionScore(critId, dPts, {
                    advanceStudentOnComplete: isDeductMode
                      ? false
                      : autoAdvanceStudent,
                  });
                  advanceFocusAfterEdit(activeSheet, cIdx, critId, {
                    type: 'direct',
                    directPoints: dPts,
                  });
                }}
                onClearScore={clearCriterionScore}
                onStepDownDeduct={stepDownCriterionInDeductMode}
                onRestoreFullDeduct={restoreCriterionFullInDeductMode}
              />

              {/* Inline Observation Note Input Bar */}
              <div className="space-y-2">
                <div className="bg-white border border-slate-200/90 rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5 shadow-2xs">
                  <label htmlFor="student-obs-note" className="sr-only">
                    Not
                  </label>
                  <MessageSquare className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    id="student-obs-note"
                    type="text"
                    value={currentStudentEval?.note || ''}
                    onChange={(e) => updateSelectedStudentNote(e.target.value)}
                    placeholder="Not"
                    className={`flex-1 px-3 py-1.5 text-xs sm:text-sm text-slate-800 bg-white rounded-lg focus:outline-none focus:ring-2 ${
                      activeLowScoreReminder?.shouldRemind &&
                      !activeLowScoreReminder.hasObservationNote
                        ? 'border-2 border-amber-400 focus:ring-amber-600'
                        : 'border border-slate-300 focus:ring-slate-900'
                    }`}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 px-1">
                  <Tag className="w-3.5 h-3.5 text-slate-400 shrink-0 mr-0.5" />
                  {QUICK_OBSERVATION_TAGS.map((tag) => {
                    const active = (currentStudentEval?.tags || []).some(
                      (savedTag) =>
                        savedTag === tag ||
                        (tag === 'Çözüm Odaklı' &&
                          savedTag === 'Yaratıcı Çözüm')
                    );
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleSelectedStudentTag(tag)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-white border-slate-950'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-400 hover:bg-white'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Navigation Footer Bar */}
              <div className="pt-3 border-t border-slate-200/80 flex items-center justify-between gap-4">
                <button
                  type="button"
                  disabled={!prevStudent}
                  onClick={() => {
                    if (prevStudent) {
                      selectStudent(prevStudent.id);
                      dismissJustCompletedBanner();
                    }
                  }}
                  aria-label="Önceki"
                  className="h-10 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 text-xs font-bold cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Önceki</span>
                </button>

                {deductSummary ? (
                  <div className="flex items-center gap-3">
                    {deductSummary.isDraft &&
                      deductSummary.deductedCriteriaCount > 0 && (
                        <span className="font-mono-num text-xs font-bold text-rose-700">
                          -{deductSummary.totalDeductionOutOf100}
                        </span>
                      )}
                    <button
                      type="button"
                      onClick={confirmDeductStudentAndAdvance}
                      data-testid="deduct-confirm-next-btn"
                      className="inline-flex items-center gap-2 px-4 h-10 rounded-xl bg-blue-900 hover:bg-blue-950 text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer transition-colors whitespace-nowrap shrink-0"
                    >
                      <span className="font-mono-num">
                        {deductSummary.displayScoreOutOf100}
                      </span>
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!nextStudent}
                    onClick={() => {
                      if (nextStudent) {
                        selectStudent(nextStudent.id);
                        dismissJustCompletedBanner();
                      }
                    }}
                    aria-label="Sonraki"
                    className="inline-flex items-center gap-1.5 px-4 h-10 rounded-xl bg-slate-900 hover:bg-slate-950 text-white text-xs sm:text-sm font-bold shadow-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    <span>Sonraki</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
