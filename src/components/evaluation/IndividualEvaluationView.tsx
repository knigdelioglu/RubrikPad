import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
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

  // Sync focus mode step to the first unscored criterion whenever active student or rubric changes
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

  return (
    <div className="space-y-3">
      {/* Portrait Tablet / Mobile Quick Student Switcher Bar (< 1024px) */}
      <div className="lg:hidden bg-white border border-slate-200 rounded-xl p-2.5 shadow-xs flex items-center justify-between gap-2">
        <button
          type="button"
          disabled={!prevStudent}
          onClick={() => {
            if (prevStudent) {
              selectStudent(prevStudent.id);
              dismissJustCompletedBanner();
            }
          }}
          className="min-h-[42px] px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 disabled:opacity-40 flex items-center gap-1 cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
          Önceki
        </button>

        <button
          type="button"
          onClick={() => setShowPortraitRosterDrawer(!showPortraitRosterDrawer)}
          className="flex-1 min-h-[42px] px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-300 text-left flex items-center justify-between gap-2 cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-blue-900">
              Öğrenci Seçici ({currentStudentIndex + 1}/{classStudents.length})
            </div>
            <div className="text-xs font-bold text-slate-900 truncate">
              {selectedStudent
                ? `#${selectedStudent.studentNumber} ${selectedStudent.fullName}`
                : 'Öğrenci Seçin'}
            </div>
          </div>
          <span className="text-xs font-bold text-blue-900 bg-white px-2.5 py-1 rounded-md border border-slate-300 shrink-0">
            {showPortraitRosterDrawer ? 'Listeyi Kapat' : 'Listeyi Aç'}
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
          className="min-h-[42px] px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 disabled:opacity-40 flex items-center gap-1 cursor-pointer shrink-0"
        >
          Sıradaki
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
          <div className="p-3.5 border-b border-slate-200 bg-slate-50 space-y-2.5 shrink-0">
            {sessionClassrooms.length > 1 && (
              <div
                data-testid="individual-view-class-switcher"
                className="p-1.5 bg-white border border-slate-300 rounded-xl space-y-1.5"
              >
                <div className="text-[11px] font-bold text-slate-600 px-1 flex items-center justify-between">
                  <span>Sınıf Bazlı Değerlendirme (Şube Seçin)</span>
                  <span className="text-blue-900">
                    {sessionClassrooms.length} Şube
                  </span>
                </div>
                <div className="flex min-w-0 gap-1 overflow-x-auto overscroll-x-contain pb-1">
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
                        className={`shrink-0 whitespace-nowrap px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          isSelectedCls
                            ? 'bg-blue-900 text-white shadow-xs'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80 border border-slate-200'
                        }`}
                      >
                        {cls.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-sm font-bold text-slate-900 truncate">
                  Öğrenci Listesi
                </h2>
                {activeClassroom && (
                  <span
                    data-testid="individual-active-classroom-badge"
                    className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[11px] font-bold text-blue-900 shrink-0"
                  >
                    {activeClassroom.name}
                  </span>
                )}
              </div>
              <span className="text-xs font-mono-num font-bold text-slate-800 bg-white px-2.5 py-0.5 rounded-md border border-slate-300 shrink-0">
                {completedStudentsCount}/{classStudents.length} Tamam
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Öğrenci ara (isim veya okul numarası)"
                placeholder="İsim veya okul no ara..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-7 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Aramayı temizle"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/80 rounded-xl text-xs font-medium">
              <button
                type="button"
                onClick={() => setStudentFilter('all')}
                className={`py-1.5 rounded-lg transition-colors cursor-pointer ${
                  studentFilter === 'all'
                    ? 'bg-blue-900 text-white shadow-xs font-bold'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Tümü ({classStudents.length})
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
                Bekleyen ({pendingStudentsCount})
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
                Tamam ({completedStudentsCount})
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-200/80 max-h-[60dvh] lg:max-h-none lg:flex-1 min-h-0 overflow-y-auto overscroll-contain pb-4">
            {searchedStudents.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Arama veya filtre ölçütüne uygun öğrenci bulunamadı.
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
                    className={`w-full h-[68px] flex items-center gap-1.5 pr-2.5 transition-colors ${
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
                      className="flex-1 min-w-0 h-full text-left pl-3.5 pr-1.5 flex items-center gap-2 cursor-pointer"
                    >
                      <div className="flex flex-1 items-center gap-2.5 min-w-0">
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
                                isSelected ? 'text-blue-900' : 'text-slate-500'
                              }`}
                            >
                              #{stu.studentNumber}
                            </span>
                            <span
                              title={stu.fullName}
                              className={`min-w-0 text-sm font-bold truncate ${
                                isSelected ? 'text-slate-950' : 'text-slate-800'
                              }`}
                            >
                              {stu.fullName}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-500 whitespace-nowrap overflow-hidden">
                            <span>
                              {calc.completedCriteriaCount}/
                              {calc.totalCriteriaCount} ölçüt
                            </span>
                            {stuBreakdown.individualCalc
                              .completedCriteriaCount > 0 &&
                              stuBreakdown.groupCalc.completedCriteriaCount >
                                0 && (
                                <Users
                                  className="w-3 h-3 shrink-0"
                                  aria-label="Bireysel ve grup değerlendirmesi"
                                />
                              )}
                            {calc.dualResult ? (
                              <span
                                className="font-mono-num font-semibold"
                                title={`Kitap: ${calc.dualResult.finalBookPresentationScoreOutOf100 ?? 'Taslak'}; Konuşma: ${calc.dualResult.finalSpeakingScoreOutOf100 ?? 'Taslak'}`}
                              >
                                · K:{' '}
                                {calc.dualResult
                                  .finalBookPresentationScoreOutOf100 ?? '—'}{' '}
                                · Kn:{' '}
                                {calc.dualResult.finalSpeakingScoreOutOf100 ??
                                  '—'}
                              </span>
                            ) : calc.isComplete &&
                              calc.finalScoreOutOf100 !== null ? (
                              <span className="font-mono-num font-semibold">
                                · {calc.finalScoreOutOf100} puan
                              </span>
                            ) : null}
                          </div>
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
                      className={`shrink-0 p-2 rounded-xl border transition-colors cursor-pointer flex items-center justify-center relative min-w-[34px] min-h-[34px] ${
                        hasObsData
                          ? 'bg-slate-800 text-white border-slate-900 hover:bg-slate-900 shadow-2xs'
                          : lowScoreRem.shouldRemind
                          ? 'bg-amber-100 text-amber-950 border-amber-300 hover:bg-amber-200'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-blue-900 hover:text-blue-900 hover:bg-slate-50'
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
        <div className="lg:col-span-8 xl:col-span-9 space-y-4">
          {justCompletedBanner && (
            <div
              role="status"
              aria-live="polite"
              className="bg-slate-900 text-white rounded-2xl p-3.5 shadow-sm border border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-blue-300 shrink-0" />
                <div>
                  <div className="text-xs sm:text-sm font-bold">
                    {justCompletedBanner.completedStudentName} tamamlandı ·
                    Kesin Not: {justCompletedBanner.scoreOutOf100} / 100 (
                    {justCompletedBanner.performanceLabel})
                  </div>
                  <div className="text-[11px] text-slate-300">
                    {justCompletedBanner.autoAdvanced && selectedStudent
                      ? `Otomatik olarak sıradaki öğrenciye geçildi: ${selectedStudent.fullName}`
                      : 'Tüm zorunlu ölçütler tamamlandı.'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {justCompletedBanner.completedStudentId !==
                  selectedStudent?.id && (
                  <button
                    type="button"
                    onClick={() => {
                      selectStudent(justCompletedBanner.completedStudentId);
                      dismissJustCompletedBanner();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-white text-slate-900 text-xs font-bold hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    {justCompletedBanner.completedStudentName} Kaydına Dön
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
                      className="px-3.5 py-2 rounded-xl bg-white text-slate-900 text-xs font-bold hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      Sıradaki: {justCompletedBanner.nextStudentName}
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}

                <button
                  type="button"
                  onClick={dismissJustCompletedBanner}
                  aria-label="Bildirimi kapat"
                  className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {selectedStudent && effectiveCalc && (
            <div className="sticky top-[60px] z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 shadow-sm">
              <span className="min-w-0 truncate text-sm font-bold text-slate-900">
                {selectedStudent.fullName}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <ScoringEntryModeSwitch
                  mode={scoringEntryMode}
                  onChange={setScoringEntryMode}
                />
                <div
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-bold font-mono-num text-slate-900"
                  aria-live="polite"
                >
                  {deductSummary ? (
                    <>
                      <span data-testid="sticky-total-score">
                        {deductSummary.isDraft ? 'Toplam (Taslak)' : 'Toplam'}:{' '}
                        {deductSummary.displayScoreOutOf100} / 100
                      </span>
                      {deductSummary.displayDualResult && (
                        <span>
                          {deductSummary.displayDualResult.isSpeakingComplete
                            ? 'Konuşma'
                            : 'Konuşma (Taslak)'}
                          :{' '}
                          {deductSummary.displayDualResult
                            .finalSpeakingScoreOutOf100 ??
                            deductSummary.displayDualResult
                              .provisionalSpeakingScoreOutOf100}{' '}
                          / 100
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <span data-testid="sticky-total-score">
                        {effectiveCalc.finalScoreOutOf100 !== null
                          ? 'Toplam'
                          : 'Toplam (Taslak)'}
                        :{' '}
                        {effectiveCalc.finalScoreOutOf100 ??
                          effectiveCalc.provisionalScoreOutOf100}{' '}
                        / 100
                      </span>
                      {effectiveCalc.dualResult && (
                        <span>
                          {effectiveCalc.dualResult.isSpeakingComplete
                            ? 'Konuşma'
                            : 'Konuşma (Taslak)'}
                          :{' '}
                          {effectiveCalc.dualResult.finalSpeakingScoreOutOf100 ??
                            effectiveCalc.dualResult
                              .provisionalSpeakingScoreOutOf100}{' '}
                          / 100
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {selectedStudent && effectiveCalc ? (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-7 space-y-6 shadow-xs">
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-3 min-w-0">
                    <h2
                      className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight truncate max-w-[260px] sm:max-w-[380px] md:max-w-[480px]"
                      title={selectedStudent.fullName}
                    >
                      {selectedStudent.fullName}
                    </h2>
                    <span className="font-mono-num text-sm font-medium text-slate-500 shrink-0">
                      • No: {selectedStudent.studentNumber}
                    </span>
                    <span className="px-3 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold border border-slate-200/80 truncate max-w-[260px]">
                      {activeSession.title || activeRubric.title}
                    </span>

                    {activeLowScoreReminder?.shouldRemind && (
                      <button
                        type="button"
                        onClick={focusObservationNoteInput}
                        data-testid="low-score-observation-reminder"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 transition-colors cursor-pointer shrink-0"
                        title={`${activeLowScoreReminder.message}. Gözlem notu alanına gitmek için tıklayın.`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-800 shrink-0" />
                        <span>
                          Üst üste {activeLowScoreReminder.consecutiveCount}{' '}
                          düşük puan ·{' '}
                          <span className="underline">Gözlem notu ekle</span>
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-baseline gap-2 shrink-0 ml-auto">
                    <span className="text-xs sm:text-sm font-medium text-slate-500">
                      {(deductSummary ? !deductSummary.isDraft : effectiveCalc.isComplete)
                        ? 'Toplam Puan:'
                        : 'Toplam Puan (Taslak):'}
                    </span>
                    <span
                      data-testid="student-header-total-score"
                      className="font-mono-num text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight"
                    >
                      {deductSummary
                        ? deductSummary.displayScoreOutOf100
                        : effectiveCalc.finalScoreOutOf100 ??
                          effectiveCalc.provisionalScoreOutOf100 ??
                          0}
                    </span>
                    <span className="font-mono-num text-sm font-medium text-slate-400">
                      / 100
                    </span>
                  </div>
                </div>

                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-900 rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(
                          100,
                          deductSummary
                            ? deductSummary.displayScoreOutOf100
                            : effectiveCalc.completedCriteriaCount === 0
                            ? 0
                            : effectiveCalc.finalScoreOutOf100 ??
                                effectiveCalc.provisionalScoreOutOf100 ??
                                0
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
                    <CriterionFocusToolbar
                      focusModeEnabled={focusModeEnabled}
                      onToggleFocusMode={() =>
                        toggleFocusModeForSheet(activeSheet)
                      }
                      focusDisplayMode={focusDisplayMode}
                      onChangeFocusDisplayMode={setFocusDisplayMode}
                    />

                    {hasGroupData && (
                      <div className="inline-flex items-center gap-1.5 bg-slate-100 border border-slate-200 rounded-xl px-2.5 py-1 text-xs">
                        <Users className="w-3.5 h-3.5 text-slate-700" />
                        <button
                          type="button"
                          onClick={() =>
                            switchActiveScoreSource(
                              selectedStudent.id,
                              'individual'
                            )
                          }
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold cursor-pointer ${
                            activeSource === 'individual'
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Bireysel Puanı Yansıt
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            switchActiveScoreSource(selectedStudent.id, 'group')
                          }
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold cursor-pointer ${
                            activeSource === 'group'
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Grup Puanını Yansıt
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => openQuickNoteModal(selectedStudent.id)}
                      data-testid="active-student-quick-note-btn"
                      aria-label={`${selectedStudent.fullName} için Hızlı Gözlem Notu`}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer min-h-[34px] ${
                        hasStudentObservationData(currentStudentEval)
                          ? 'bg-slate-900 text-white border-slate-950 hover:bg-slate-950'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>
                        {hasStudentObservationData(currentStudentEval)
                          ? 'Hızlı Gözlem Notu (Düzenle)'
                          : 'Hızlı Gözlem Notu'}
                      </span>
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
                      Otomatik Geçiş: {autoAdvanceStudent ? 'Açık' : 'Kapalı'}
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
                      Hassas Puan
                    </button>

                    <button
                      type="button"
                      onClick={() => resetStudentScores(selectedStudent.id)}
                      title="Bireysel Puanları Sıfırla"
                      className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50 flex items-center gap-1 cursor-pointer min-h-[34px]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Sıfırla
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
              <div className="space-y-2.5">
                <div className="bg-white border border-slate-200/90 rounded-2xl px-4 py-3 flex items-center gap-3 shadow-2xs">
                  <label htmlFor="student-obs-note" className="sr-only">
                    Gözlem Notu
                  </label>
                  <MessageSquare className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    id="student-obs-note"
                    type="text"
                    value={currentStudentEval?.note || ''}
                    onChange={(e) => updateSelectedStudentNote(e.target.value)}
                    placeholder={
                      activeLowScoreReminder?.shouldRemind
                        ? 'Öğrenci üst üste düşük puan aldı. Destekleyici gözlem notu ekleyin...'
                        : 'Gözlem notu ekleyin...'
                    }
                    className={`flex-1 px-3.5 py-2 text-xs sm:text-sm text-slate-800 bg-white rounded-lg focus:outline-none focus:ring-2 ${
                      activeLowScoreReminder?.shouldRemind &&
                      !activeLowScoreReminder.hasObservationNote
                        ? 'border-2 border-amber-400 focus:ring-amber-600'
                        : 'border border-slate-300 focus:ring-slate-900'
                    }`}
                  />
                  <span className="text-xs font-medium text-slate-400 shrink-0">
                    Kaydedildi
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 px-1">
                  <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1 mr-1">
                    <Tag className="w-3 h-3" />
                    Etiketler:
                  </span>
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
                        {active ? '✓ ' : '+ '}
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Navigation Footer Bar */}
              <div className="pt-4 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-4">
                <button
                  type="button"
                  disabled={!prevStudent}
                  onClick={() => {
                    if (prevStudent) {
                      selectStudent(prevStudent.id);
                      dismissJustCompletedBanner();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer py-2 px-1 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Önceki Öğrenci</span>
                </button>

                {deductSummary ? (
                  <>
                    <div className="text-xs font-medium text-slate-500">
                      {deductSummary.isDraft ? (
                        deductSummary.deductedCriteriaCount > 0 ? (
                          <span>
                            Taslak · {deductSummary.deductedCriteriaCount} ölçütte{' '}
                            <span className="font-mono-num font-bold text-rose-700">
                              -{deductSummary.totalDeductionOutOf100}
                            </span>{' '}
                            puan
                          </span>
                        ) : (
                          <span>Taslak · Eksik yok (100 puan)</span>
                        )
                      ) : (
                        <span>Onaylandı · Kaydedildi</span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={confirmDeductStudentAndAdvance}
                      data-testid="deduct-confirm-next-btn"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-950 text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer transition-colors whitespace-nowrap shrink-0"
                    >
                      <span className="font-mono-num">
                        {deductSummary.displayScoreOutOf100}
                      </span>
                      <span>Onayla &amp; Sonraki →</span>
                    </button>
                  </>
                ) : (
                  <>
                    <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-500">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span>Otomatik Kaydedildi</span>
                    </div>

                    <button
                      type="button"
                      disabled={!nextStudent}
                      onClick={() => {
                        if (nextStudent) {
                          selectStudent(nextStudent.id);
                          dismissJustCompletedBanner();
                        }
                      }}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-950 text-white text-xs sm:text-sm font-bold shadow-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    >
                      <span>Sonraki Öğrenci</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
