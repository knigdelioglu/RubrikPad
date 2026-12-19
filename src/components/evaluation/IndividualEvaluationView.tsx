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
import { formatStudentShortName } from '../../utils/compactUiText.ts';
import { CriterionFocusToolbar } from './RubricCriterionCard.tsx';
import {
  DualResultsStrip,
  EvaluationCriterionDeck,
  getPersonInitials,
} from './EvaluationSharedBlocks.tsx';
import { ScoringEntryModeSwitch } from './ScoringEntryModeSwitch.tsx';
import {
  MechanicalScoreReadout,
  useStudentTransitionDirection,
} from './MechanicalScoreReadout.tsx';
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

  const orderedStudentIds = useMemo(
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
  const isPerfect100 = isScoreFinal && displayScore === 100;
  const meterRatio = Math.max(
    0,
    Math.min(
      100,
      deductSummary
        ? deductSummary.displayScoreOutOf100
        : effectiveCalc?.completedCriteriaCount === 0
        ? 0
        : displayScore
    )
  ) / 100;

  return (
    <div className="space-y-4">
      {/* Portrait Tablet / Mobile Quick Student Switcher Bar (< 1024px) */}
      <div className="lg:hidden folio-sheet p-2 flex items-center justify-between gap-2">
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
          className="ink-btn-secondary w-11 h-11 disabled:opacity-35 flex items-center justify-center cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setShowPortraitRosterDrawer(!showPortraitRosterDrawer)}
          className="flex-1 min-h-[44px] px-3 py-1.5 folio-inset text-left flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="flex items-center gap-1.5 min-w-0">
            {selectedStudent ? (
              <>
                <span className="font-mono-num text-[11px] font-semibold text-[var(--accent-stamp)] shrink-0">
                  #{selectedStudent.studentNumber}
                </span>
                <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                  {formatStudentShortName(selectedStudent.fullName)}
                </span>
              </>
            ) : (
              <span className="text-xs font-semibold text-[var(--ink-primary)]">—</span>
            )}
          </span>
          <span className="font-mono-num text-[11px] font-semibold text-[var(--accent-stamp)] shrink-0">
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
          className="ink-btn-secondary w-11 h-11 disabled:opacity-35 flex items-center justify-center cursor-pointer shrink-0"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Roster Ledger */}
        <aside
          ref={rosterRef}
          style={rosterHeight === undefined ? undefined : { height: rosterHeight }}
          className={`${
            showPortraitRosterDrawer ? 'block' : 'hidden'
          } lg:flex lg:col-span-4 xl:col-span-3 min-w-0 flex-col folio-sheet overflow-hidden lg:sticky lg:top-[72px] lg:max-h-[calc(100dvh-88px)]`}
        >
          <div className="p-3.5 border-b border-[var(--ink-rule)] bg-[var(--paper-recessed)]/55 space-y-2.5 shrink-0">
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
                      className={`shrink-0 whitespace-nowrap px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                        isSelectedCls ? 'ink-btn-primary' : 'ink-btn-secondary'
                      }`}
                    >
                      {cls.name}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-xs">
              {activeClassroom ? (
                <span
                  data-testid="individual-active-classroom-badge"
                  className="font-semibold text-[var(--ink-primary)] tracking-tight"
                >
                  {activeClassroom.name}
                </span>
              ) : (
                <Users className="w-4 h-4 text-[var(--ink-muted)]" />
              )}
              <span className="font-mono-num font-semibold text-[var(--ink-muted)]">
                {completedStudentsCount}/{classStudents.length}
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Ara"
                placeholder="Öğrenci ara..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="ink-input w-full pl-8 pr-7 py-1.5 text-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Temizle"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="ink-segment-track grid grid-cols-3 gap-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setStudentFilter('all')}
                className={`py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  studentFilter === 'all'
                    ? 'ink-segment-active'
                    : 'ink-segment-idle'
                }`}
              >
                Tümü {classStudents.length}
              </button>
              <button
                type="button"
                onClick={() => setStudentFilter('pending')}
                className={`py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  studentFilter === 'pending'
                    ? 'ink-segment-active'
                    : 'ink-segment-idle'
                }`}
              >
                Bekleyen {pendingStudentsCount}
              </button>
              <button
                type="button"
                onClick={() => setStudentFilter('completed')}
                className={`py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  studentFilter === 'completed'
                    ? 'ink-segment-active'
                    : 'ink-segment-idle'
                }`}
              >
                Bitti {completedStudentsCount}
              </button>
            </div>
          </div>

          <div className="divide-y divide-[var(--ink-rule-soft)] max-h-[60dvh] lg:max-h-none lg:flex-1 min-h-0 overflow-y-auto overscroll-contain pb-4">
            {searchedStudents.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--ink-faint)] font-mono-num">
                —
              </div>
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
                        ? 'bg-[var(--paper-recessed)]'
                        : calc.isComplete
                        ? 'bg-[var(--accent-pine-soft)]/50 hover:bg-[var(--paper-hover)]'
                        : 'bg-transparent hover:bg-[var(--paper-hover)]'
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
                        className={`w-8 h-8 rounded-[3px] flex items-center justify-center text-[11px] font-mono-num font-semibold shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-[var(--accent-stamp)] text-[#FAF6EE]'
                            : calc.isComplete
                            ? 'bg-[var(--accent-pine)] text-[#FAF6EE]'
                            : calc.completedCriteriaCount > 0
                            ? 'bg-[var(--paper-recessed)] text-[var(--ink-primary)] border border-[var(--ink-rule-strong)]'
                            : 'bg-[var(--paper-canvas)] text-[var(--ink-secondary)] border border-[var(--ink-rule)]'
                        }`}
                      >
                        {getPersonInitials(stu.fullName)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline min-w-0 gap-1.5">
                          <span
                            className={`font-mono-num text-[11px] font-semibold shrink-0 ${
                              isSelected
                                ? 'text-[var(--accent-stamp)]'
                                : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            #{stu.studentNumber}
                          </span>
                          <span
                            className={`min-w-0 text-[13px] truncate ${
                              isSelected
                                ? 'font-bold text-[var(--ink-primary)]'
                                : 'font-semibold text-[var(--ink-primary)]'
                            }`}
                          >
                            {formatStudentShortName(stu.fullName)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-mono-num text-[var(--ink-muted)] whitespace-nowrap overflow-hidden">
                          <span>
                            {calc.completedCriteriaCount}/{calc.totalCriteriaCount}
                          </span>
                          {stuBreakdown.individualCalc.completedCriteriaCount >
                            0 &&
                            stuBreakdown.groupCalc.completedCriteriaCount > 0 && (
                              <Users className="w-3 h-3 shrink-0" />
                            )}
                          {calc.dualResult ? (
                            <span className="font-semibold text-[var(--ink-primary)]">
                              {calc.dualResult
                                .finalBookPresentationScoreOutOf100 ?? '—'}
                              /
                              {calc.dualResult.finalSpeakingScoreOutOf100 ?? '—'}
                            </span>
                          ) : calc.isComplete &&
                            calc.finalScoreOutOf100 !== null ? (
                            <span className="font-semibold text-[var(--accent-pine)]">
                              {calc.finalScoreOutOf100}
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
                      className={`shrink-0 w-8 h-8 rounded-[4px] border transition-colors cursor-pointer flex items-center justify-center relative ${
                        hasObsData
                          ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)]'
                          : lowScoreRem.shouldRemind
                          ? 'ink-notice-ochre'
                          : 'bg-[var(--paper-sheet)] text-[var(--ink-muted)] border-[var(--ink-rule)] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Active Student Rubric Sheet */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-4">
          {justCompletedBanner && (
            <div
              key={`${justCompletedBanner.completedStudentId}-${justCompletedBanner.scoreOutOf100}`}
              role="status"
              aria-live="polite"
              className={`bg-[var(--ink-primary)] text-[var(--paper-sheet)] rounded-[4px] px-4 py-2.5 flex items-center justify-between gap-3 border mech-stamp-banner ${
                justCompletedBanner.scoreOutOf100 === 100
                  ? 'border-[var(--accent-pine)] mech-seal-100-ring'
                  : 'border-[var(--ink-primary)]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0 text-xs sm:text-sm font-semibold">
                <CheckCircle2
                  className={`w-4 h-4 text-[var(--accent-pine)] shrink-0 ${
                    justCompletedBanner.scoreOutOf100 === 100
                      ? 'mech-seal-100'
                      : ''
                  }`}
                />
                <span className="truncate">
                  {formatStudentShortName(justCompletedBanner.completedStudentName)}
                </span>
                <span
                  className={`font-mono-num shrink-0 ${
                    justCompletedBanner.scoreOutOf100 === 100
                      ? 'text-[var(--accent-pine)] font-bold'
                      : 'text-[var(--accent-ochre)]'
                  }`}
                >
                  {justCompletedBanner.scoreOutOf100}/100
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
                    className="px-2.5 py-1.5 rounded-[3px] bg-[var(--paper-sheet)] text-[var(--ink-primary)] text-xs font-semibold hover:opacity-90 flex items-center gap-1 cursor-pointer"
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
                      className="px-3 py-1.5 rounded-[3px] bg-[var(--paper-sheet)] text-[var(--ink-primary)] text-xs font-semibold hover:opacity-90 flex items-center gap-1 cursor-pointer"
                    >
                      <span className="truncate max-w-[140px]">
                        {formatStudentShortName(justCompletedBanner.nextStudentName)}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}

                <button
                  type="button"
                  onClick={dismissJustCompletedBanner}
                  aria-label="Kapat"
                  className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {selectedStudent && effectiveCalc ? (
            <div
              className={`folio-sheet p-5 sm:p-7 space-y-6 transition-colors duration-150 ${
                isPerfect100 ? 'mech-seal-100-ring' : ''
              }`}
            >
              {/* Student Folio Masthead */}
              <div
                key={`masthead-${selectedStudent.id}-${studentTransition.tick}`}
                className={`space-y-4 ${sheetTransitionClass}`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-4">
                  <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
                    <span className="font-mono-num text-sm font-semibold text-[var(--accent-stamp)] shrink-0">
                      #{selectedStudent.studentNumber}
                    </span>
                    <h2 className="font-display text-2xl sm:text-[28px] font-semibold text-[var(--ink-primary)] tracking-[-0.02em] truncate max-w-[260px] sm:max-w-[440px]">
                      {formatStudentShortName(selectedStudent.fullName)}
                    </h2>

                    {activeLowScoreReminder?.shouldRemind && (
                      <button
                        type="button"
                        onClick={focusObservationNoteInput}
                        data-testid="low-score-observation-reminder"
                        aria-label="Düşük puan uyarısı"
                        className="ink-notice-ochre inline-flex items-center gap-1 px-2 py-0.5 text-xs font-mono-num font-semibold cursor-pointer shrink-0"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{activeLowScoreReminder.consecutiveCount}×</span>
                      </button>
                    )}
                  </div>

                  <div
                    className="flex items-baseline gap-1 shrink-0 ml-auto"
                    aria-live="polite"
                  >
                    <MechanicalScoreReadout
                      data-testid="student-header-total-score"
                      value={displayScore}
                      resetKey={selectedStudent.id}
                      isPerfectSeal={isPerfect100}
                      className={`font-mono-num text-3xl sm:text-4xl font-semibold tracking-tight ${
                        isPerfect100
                          ? 'text-[var(--accent-pine)]'
                          : isScoreFinal
                          ? 'text-[var(--ink-primary)]'
                          : 'text-[var(--ink-muted)]'
                      }`}
                    />
                    <span className="font-mono-num text-sm font-medium text-[var(--ink-faint)]">
                      /100
                    </span>
                  </div>
                </div>

                {/* Hairline Architectural Ink Meter */}
                <div className="w-full h-[3px] bg-[var(--paper-recessed)] overflow-hidden">
                  <div
                    className={`h-full w-full mech-meter-fill ${
                      isScoreFinal
                        ? 'bg-[var(--accent-pine)]'
                        : 'bg-[var(--accent-stamp)]'
                    }`}
                    style={{
                      transform: `scaleX(${meterRatio})`,
                    }}
                  />
                </div>

                {/* Instrument Control Bar */}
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
                      <div className="ink-segment-track inline-flex items-center gap-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            switchActiveScoreSource(
                              selectedStudent.id,
                              'individual'
                            )
                          }
                          className={`px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                            activeSource === 'individual'
                              ? 'ink-segment-active'
                              : 'ink-segment-idle'
                          }`}
                        >
                          Bireysel
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            switchActiveScoreSource(selectedStudent.id, 'group')
                          }
                          className={`px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                            activeSource === 'group'
                              ? 'ink-segment-active'
                              : 'ink-segment-idle'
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
                      className={`px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer min-h-[34px] whitespace-nowrap ${
                        hasStudentObservationData(currentStudentEval)
                          ? 'ink-btn-primary'
                          : 'ink-btn-secondary'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Not</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleAutoAdvanceStudent}
                      aria-pressed={autoAdvanceStudent}
                      className={`px-2.5 py-1.5 text-xs font-semibold cursor-pointer min-h-[34px] flex items-center gap-1.5 whitespace-nowrap ${
                        autoAdvanceStudent
                          ? 'ink-btn-primary'
                          : 'ink-btn-secondary'
                      }`}
                    >
                      <FastForward className="w-3.5 h-3.5" />
                      <span>Oto</span>
                    </button>

                    <button
                      type="button"
                      onClick={togglePrecisionScoringMode}
                      aria-pressed={precisionScoringMode}
                      className={`px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer min-h-[34px] whitespace-nowrap ${
                        precisionScoringMode
                          ? 'ink-btn-primary'
                          : 'ink-btn-secondary'
                      }`}
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Hassas</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => resetStudentScores(selectedStudent.id)}
                      aria-label="Sıfırla"
                      className="ink-btn-secondary w-9 h-[34px] text-[var(--ink-muted)] hover:text-[var(--accent-carmine)] flex items-center justify-center cursor-pointer"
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

              {/* Inline Observation Margin Note */}
              <div className="space-y-2.5 pt-2 border-t border-[var(--ink-rule)]">
                <div className="flex items-center gap-2.5">
                  <label htmlFor="student-obs-note" className="sr-only">
                    Not
                  </label>
                  <MessageSquare className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
                  <input
                    id="student-obs-note"
                    type="text"
                    value={currentStudentEval?.note || ''}
                    onChange={(e) => updateSelectedStudentNote(e.target.value)}
                    placeholder="Gözlem notu yazın..."
                    className={`ink-input flex-1 px-3 py-2 text-xs sm:text-sm ${
                      activeLowScoreReminder?.shouldRemind &&
                      !activeLowScoreReminder.hasObservationNote
                        ? 'border-[var(--accent-ochre)]'
                        : ''
                    }`}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pl-6">
                  <Tag className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0 mr-0.5" />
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
                        className={`px-2.5 py-1 rounded-[3px] text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)]'
                            : 'bg-transparent text-[var(--ink-secondary)] border-[var(--ink-rule)] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Student Navigation Ledger Bar */}
              <div className="pt-4 border-t border-[var(--ink-rule)] flex items-center justify-between gap-4">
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
                  className="ink-btn-secondary h-10 px-3.5 disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Önceki</span>
                </button>

                {deductSummary ? (
                  <div className="flex items-center gap-3">
                    {deductSummary.isDraft &&
                      deductSummary.deductedCriteriaCount > 0 && (
                        <MechanicalScoreReadout
                          value={`-${deductSummary.totalDeductionOutOf100}`}
                          resetKey={selectedStudent.id}
                          className="font-mono-num text-xs font-semibold text-[var(--accent-carmine)]"
                        />
                      )}
                    <button
                      type="button"
                      onClick={confirmDeductStudentAndAdvance}
                      data-testid="deduct-confirm-next-btn"
                      className={`${
                        deductSummary.displayScoreOutOf100 === 100
                          ? 'ink-btn-pine'
                          : 'ink-btn-stamp'
                      } mech-key inline-flex items-center gap-2 px-4 h-10 text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0`}
                    >
                      <MechanicalScoreReadout
                        value={deductSummary.displayScoreOutOf100}
                        resetKey={selectedStudent.id}
                        className="font-mono-num"
                      />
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
                    className="ink-btn-primary inline-flex items-center gap-1.5 px-4 h-10 text-xs sm:text-sm font-semibold disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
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
