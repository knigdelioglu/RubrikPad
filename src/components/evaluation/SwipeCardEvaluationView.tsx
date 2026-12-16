import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  RotateCcw,
  SlidersHorizontal,
  Undo2,
  X,
} from 'lucide-react';
import { getNextPendingStudent } from '../../domain/index.ts';
import {
  classifySwipeGesture,
  getSwipeDeckProgress,
  resolveActiveSwipeCriterionIndex,
  resolveSwipeDirectionMapping,
  type SwipeDirection,
} from '../../scoring/index.ts';
import type { EvaluationController } from './useEvaluationController.ts';

interface SwipeCardEvaluationViewProps {
  controller: EvaluationController;
  onExitSwipeMode: () => void;
}

interface DragState {
  active: boolean;
  pointerId: number | null;
  startX: number;
  startY: number;
  startTime: number;
  dx: number;
  dy: number;
}

interface FlyOutState {
  direction: SwipeDirection;
  criterionId: string;
}

const INITIAL_DRAG: DragState = {
  active: false,
  pointerId: null,
  startX: 0,
  startY: 0,
  startTime: 0,
  dx: 0,
  dy: 0,
};

const FLY_OUT_DURATION_MS = 145;
const STUDENT_HANDOFF_DELAY_MS = 850;

export const SwipeCardEvaluationView: React.FC<SwipeCardEvaluationViewProps> = ({
  controller,
  onExitSwipeMode,
}) => {
  const {
    activeSession,
    activeRubric,
    classStudents,
    selectedStudent,
    selectStudent,
    selectCriterionLevel,
    clearCriterionScore,
    resetStudentScores,
    undoLastSessionAction,
    canUndoSession,
    progressStats,
    getStudentEffectiveSheet,
    getStudentBreakdown,
  } = controller;

  const [drag, setDrag] = useState<DragState>(INITIAL_DRAG);
  const [flyOut, setFlyOut] = useState<FlyOutState | null>(null);
  const [justFinishedStudentId, setJustFinishedStudentId] = useState<
    string | null
  >(null);
  const [lastSwipeHistory, setLastSwipeHistory] = useState<
    Array<{ studentId: string; criterionId: string }>
  >([]);

  const flyOutTimerRef = useRef<number | null>(null);
  const handoffTimerRef = useRef<number | null>(null);
  const pendingCommitRef = useRef<{
    criterionId: string;
    points: number;
    studentId: string;
    completesStudent: boolean;
  } | null>(null);

  const activeSheet = useMemo(
    () => (selectedStudent ? getStudentEffectiveSheet(selectedStudent.id) : {}),
    [selectedStudent, getStudentEffectiveSheet]
  );

  const deckProgress = useMemo(() => {
    if (!activeRubric) return null;
    return getSwipeDeckProgress(activeRubric, activeSheet);
  }, [activeRubric, activeSheet]);

  const activeCriterionIndex = useMemo(() => {
    if (!activeRubric) return null;
    return resolveActiveSwipeCriterionIndex(activeRubric.criteria, activeSheet);
  }, [activeRubric, activeSheet]);

  const activeCriterion =
    activeRubric && activeCriterionIndex !== null
      ? activeRubric.criteria[activeCriterionIndex]
      : null;

  const directionMapping = useMemo(
    () => (activeCriterion ? resolveSwipeDirectionMapping(activeCriterion) : null),
    [activeCriterion]
  );

  const currentStudentIndex = useMemo(
    () => classStudents.findIndex((s) => s.id === selectedStudent?.id),
    [classStudents, selectedStudent]
  );

  const nextPendingStudent = useMemo(() => {
    if (!activeSession || !activeRubric || !selectedStudent) return null;
    return getNextPendingStudent(
      classStudents,
      activeSession.evaluations,
      activeRubric,
      selectedStudent.id
    );
  }, [activeSession, activeRubric, selectedStudent, classStudents]);

  const studentBreakdown = selectedStudent
    ? getStudentBreakdown(selectedStudent.id)
    : null;

  // Clean up pending timers on unmount
  useEffect(() => {
    return () => {
      if (flyOutTimerRef.current !== null) {
        window.clearTimeout(flyOutTimerRef.current);
      }
      if (handoffTimerRef.current !== null) {
        window.clearTimeout(handoffTimerRef.current);
      }
    };
  }, []);

  // Reset drag & completion beat when student changes
  useEffect(() => {
    setDrag(INITIAL_DRAG);
    setFlyOut(null);
    if (flyOutTimerRef.current !== null) {
      window.clearTimeout(flyOutTimerRef.current);
      flyOutTimerRef.current = null;
    }
    if (handoffTimerRef.current !== null) {
      window.clearTimeout(handoffTimerRef.current);
      handoffTimerRef.current = null;
    }
    pendingCommitRef.current = null;
  }, [selectedStudent?.id, activeRubric?.id]);

  // Automatic smooth hand-off to next pending student right after finishing the last card
  useEffect(() => {
    if (
      !justFinishedStudentId ||
      !selectedStudent ||
      selectedStudent.id !== justFinishedStudentId ||
      !deckProgress?.isComplete ||
      !nextPendingStudent
    ) {
      return;
    }

    handoffTimerRef.current = window.setTimeout(() => {
      handoffTimerRef.current = null;
      setJustFinishedStudentId(null);
      selectStudent(nextPendingStudent.id);
    }, STUDENT_HANDOFF_DELAY_MS);

    return () => {
      if (handoffTimerRef.current !== null) {
        window.clearTimeout(handoffTimerRef.current);
        handoffTimerRef.current = null;
      }
    };
  }, [
    justFinishedStudentId,
    selectedStudent,
    deckProgress?.isComplete,
    nextPendingStudent,
    selectStudent,
  ]);

  const flushPendingCommit = useCallback(() => {
    if (flyOutTimerRef.current !== null) {
      window.clearTimeout(flyOutTimerRef.current);
      flyOutTimerRef.current = null;
    }
    const pending = pendingCommitRef.current;
    if (!pending) return;
    pendingCommitRef.current = null;
    setFlyOut(null);
    selectCriterionLevel(pending.criterionId, pending.points, {
      advanceStudentOnComplete: false,
    });
    setLastSwipeHistory((prev) => [
      ...prev.slice(-24),
      { studentId: pending.studentId, criterionId: pending.criterionId },
    ]);
    if (pending.completesStudent) {
      setJustFinishedStudentId(pending.studentId);
    }
  }, [selectCriterionLevel]);

  const triggerSwipeDecision = useCallback(
    (direction: SwipeDirection) => {
      if (!selectedStudent || !activeRubric || !deckProgress) return;

      let effectiveSheet = activeSheet;
      if (pendingCommitRef.current) {
        const prevPending = pendingCommitRef.current;
        effectiveSheet = {
          ...activeSheet,
          [prevPending.criterionId]: {
            kind: 'level',
            levelPoints: prevPending.points,
          },
        };
        flushPendingCommit();
      }

      const targetIdx = resolveActiveSwipeCriterionIndex(
        activeRubric.criteria,
        effectiveSheet
      );
      if (targetIdx === null) return;

      const targetCriterion = activeRubric.criteria[targetIdx];
      if (!targetCriterion) return;

      const targetMapping = resolveSwipeDirectionMapping(targetCriterion);
      const target = targetMapping[direction];
      const remainingBeforeThis = activeRubric.criteria.reduce(
        (count, c) => (effectiveSheet[c.id] ? count : count + 1),
        0
      );
      const completesStudent = remainingBeforeThis <= 1;

      setDrag(INITIAL_DRAG);
      setFlyOut({ direction, criterionId: targetCriterion.id });

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      pendingCommitRef.current = {
        criterionId: targetCriterion.id,
        points: target.levelPoints,
        studentId: selectedStudent.id,
        completesStudent,
      };

      if (prefersReducedMotion) {
        flushPendingCommit();
      } else {
        flyOutTimerRef.current = window.setTimeout(() => {
          flushPendingCommit();
        }, FLY_OUT_DURATION_MS);
      }
    },
    [
      selectedStudent,
      activeRubric,
      deckProgress,
      activeSheet,
      flushPendingCommit,
    ]
  );

  const handleUndoLastSwipe = useCallback(() => {
    if (handoffTimerRef.current !== null) {
      window.clearTimeout(handoffTimerRef.current);
      handoffTimerRef.current = null;
    }
    setJustFinishedStudentId(null);

    if (pendingCommitRef.current) {
      if (flyOutTimerRef.current !== null) {
        window.clearTimeout(flyOutTimerRef.current);
        flyOutTimerRef.current = null;
      }
      pendingCommitRef.current = null;
      setFlyOut(null);
      return;
    }

    const last = lastSwipeHistory[lastSwipeHistory.length - 1];
    if (last && selectedStudent && last.studentId === selectedStudent.id) {
      setLastSwipeHistory((prev) => prev.slice(0, -1));
      clearCriterionScore(last.criterionId);
      return;
    }

    if (canUndoSession) {
      if (last && last.studentId !== selectedStudent?.id) {
        setLastSwipeHistory((prev) => prev.slice(0, -1));
        selectStudent(last.studentId);
      }
      undoLastSessionAction();
    }
  }, [
    lastSwipeHistory,
    selectedStudent,
    clearCriterionScore,
    canUndoSession,
    selectStudent,
    undoLastSessionAction,
  ]);

  const handleAdvanceToNextPending = useCallback(() => {
    if (handoffTimerRef.current !== null) {
      window.clearTimeout(handoffTimerRef.current);
      handoffTimerRef.current = null;
    }
    setJustFinishedStudentId(null);
    if (nextPendingStudent) {
      selectStudent(nextPendingStudent.id);
    }
  }, [nextPendingStudent, selectStudent]);

  // Fast keyboard controls (ArrowLeft / ArrowUp / ArrowRight, Z/Backspace to undo, Space/Enter on complete)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Backspace' || ((e.key === 'z' || e.key === 'Z') && !e.metaKey && !e.ctrlKey)) {
        e.preventDefault();
        handleUndoLastSwipe();
        return;
      }

      if (deckProgress?.isComplete) {
        if (
          (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') &&
          nextPendingStudent
        ) {
          e.preventDefault();
          handleAdvanceToNextPending();
        }
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        triggerSwipeDecision('left');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        triggerSwipeDecision('up');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        triggerSwipeDecision('right');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    deckProgress?.isComplete,
    nextPendingStudent,
    triggerSwipeDecision,
    handleUndoLastSwipe,
    handleAdvanceToNextPending,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (flyOut || !activeCriterion) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      dx: 0,
      dy: 0,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    setDrag((prev) => ({
      ...prev,
      dx: e.clientX - prev.startX,
      dy: e.clientY - prev.startY,
    }));
  };

  const handlePointerFinish = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    const elapsedMs = Math.max(16, performance.now() - drag.startTime);
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const velocityX = dx / elapsedMs;
    const velocityY = dy / elapsedMs;

    const gesture = classifySwipeGesture(dx, dy, velocityX, velocityY);
    if (gesture.direction) {
      triggerSwipeDecision(gesture.direction);
    } else {
      setDrag(INITIAL_DRAG);
    }
  };

  if (!activeSession || !activeRubric) return null;

  if (!selectedStudent || classStudents.length === 0) {
    return (
      <div
        data-testid="swipe-mode-empty"
        className="w-full max-w-lg mx-auto px-4 py-16 text-center space-y-4"
      >
        <h2 className="text-xl font-extrabold text-slate-900">
          Bu şubede henüz öğrenci bulunmuyor
        </h2>
        <p className="text-sm text-slate-600">
          Kart kaydırma akışına başlamak için sınıfa öğrenci ekleyin veya
          standart görünüme dönün.
        </p>
        <button
          type="button"
          onClick={onExitSwipeMode}
          className="px-4 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-950 text-white text-sm font-bold cursor-pointer"
        >
          Standart Görünüme Dön
        </button>
      </div>
    );
  }

  const activeGesture = drag.active
    ? classifySwipeGesture(drag.dx, drag.dy)
    : null;

  const visualDirection: SwipeDirection | null =
    flyOut?.direction ?? activeGesture?.previewDirection ?? null;
  const visualProgress = flyOut ? 1 : activeGesture?.progress ?? 0;

  let cardTransform = 'translate3d(0px, 0px, 0px) rotate(0deg)';
  let cardOpacity = 1;
  let cardTransition = 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease';

  if (flyOut) {
    if (flyOut.direction === 'right') {
      cardTransform = 'translate3d(440px, -24px, 0px) rotate(18deg)';
    } else if (flyOut.direction === 'left') {
      cardTransform = 'translate3d(-440px, -24px, 0px) rotate(-18deg)';
    } else {
      cardTransform = 'translate3d(0px, -360px, 0px) rotate(0deg) scale(0.95)';
    }
    cardOpacity = 0;
  } else if (drag.active) {
    cardTransform = `translate3d(${drag.dx}px, ${drag.dy}px, 0px) rotate(${activeGesture?.rotationDeg ?? 0}deg)`;
    cardTransition = 'none';
  }

  const cardBorderTone =
    visualDirection === 'right' && visualProgress > 0.2
      ? 'border-emerald-400 ring-2 ring-emerald-500/20'
      : visualDirection === 'up' && visualProgress > 0.2
      ? 'border-amber-400 ring-2 ring-amber-500/20'
      : visualDirection === 'left' && visualProgress > 0.2
      ? 'border-rose-400 ring-2 ring-rose-500/20'
      : 'border-slate-200';

  const topLevelDescriptor = activeCriterion
    ? activeCriterion.levels.reduce(
        (best, cur) => (cur.points > best.points ? cur : best),
        activeCriterion.levels[0]
      )?.description ?? ''
    : '';

  const remainingCardCount =
    deckProgress !== null
      ? Math.max(0, deckProgress.totalCount - deckProgress.completedCount - 1)
      : 0;

  const canUndoNow =
    Boolean(pendingCommitRef.current) ||
    lastSwipeHistory.length > 0 ||
    canUndoSession;

  const allStudentsCompleted =
    progressStats.totalStudents > 0 &&
    progressStats.fullyEvaluatedCount >= progressStats.totalStudents;

  return (
    <div
      data-testid="swipe-card-evaluation-stage"
      className="w-full min-h-[calc(100dvh-64px)] flex flex-col items-center justify-between px-4 sm:px-6 py-4 sm:py-6"
    >
      {/* Top Single-Student Identity & Progress Strip */}
      <div className="w-full max-w-xl space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="font-mono-num text-sm font-bold text-blue-900 shrink-0">
                #{selectedStudent.studentNumber}
              </span>
              <h1
                data-testid="swipe-active-student-name"
                className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight truncate"
              >
                {selectedStudent.fullName}
              </h1>
            </div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mt-0.5 truncate">
              <span className="font-mono-num shrink-0">
                Öğrenci {currentStudentIndex + 1} / {classStudents.length}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">
                {activeSession.title || activeRubric.title}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right" aria-live="polite">
              <div
                data-testid="swipe-live-score"
                className="font-mono-num text-xl sm:text-2xl font-extrabold text-slate-900 leading-none"
              >
                {deckProgress?.displayScoreOutOf100 ?? 0}
                <span className="text-xs font-semibold text-slate-400 ml-0.5">
                  /100
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onExitSwipeMode}
              data-testid="exit-swipe-mode-btn"
              title="Kart kaydırma modundan çık ve standart ekrana dön"
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-slate-400 text-xs font-bold text-slate-700 hover:text-slate-950 inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kart Modundan Çık</span>
              <span className="sm:hidden">Çık</span>
            </button>
          </div>
        </div>

        {/* Minimal Criterion Segment Progress Rail */}
        {deckProgress && (
          <div className="space-y-1.5">
            <div
              className="flex items-center gap-1.5"
              role="progressbar"
              aria-label="Ölçüt ilerlemesi"
              aria-valuenow={deckProgress.completedCount}
              aria-valuemin={0}
              aria-valuemax={deckProgress.totalCount}
            >
              {deckProgress.segments.map((seg, idx) => {
                const isCurrent = idx === activeCriterionIndex;
                const tone =
                  seg.state === 'right'
                    ? 'bg-emerald-600'
                    : seg.state === 'up'
                    ? 'bg-amber-500'
                    : seg.state === 'left'
                    ? 'bg-rose-500'
                    : isCurrent
                    ? 'bg-blue-900'
                    : 'bg-slate-200';
                return (
                  <div
                    key={seg.criterionId}
                    className={`h-1.5 flex-1 rounded-full transition-colors duration-150 ${tone}`}
                  />
                );
              })}
            </div>
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span data-testid="swipe-criterion-counter" className="font-mono-num">
                {activeCriterionIndex !== null
                  ? `Ölçüt ${activeCriterionIndex + 1} / ${deckProgress.totalCount}`
                  : `Tamamlandı · ${deckProgress.totalCount} / ${deckProgress.totalCount}`}
              </span>
              <span className="font-mono-num">
                Sınıf: {progressStats.fullyEvaluatedCount}/{progressStats.totalStudents}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Center Single-Card Interactive Stage */}
      <div className="w-full max-w-xl flex-1 flex flex-col items-center justify-center py-5 sm:py-6">
        {activeCriterion && directionMapping ? (
          <div className="relative w-full max-w-[440px] min-h-[340px] sm:min-h-[370px] flex items-center justify-center">
            {/* Blank physical deck depth layers underneath (zero extra criterion text visible) */}
            {remainingCardCount >= 2 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-6 top-6 bottom-0 rounded-3xl bg-white/60 border border-slate-200/80 shadow-xs translate-y-4 scale-[0.93]"
              />
            )}
            {remainingCardCount >= 1 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-3 top-3 bottom-0 rounded-3xl bg-white/85 border border-slate-200 shadow-xs translate-y-2 scale-[0.965]"
              />
            )}

            {/* Single Active Swipeable Criterion Card */}
            <div
              key={`${selectedStudent.id}:${activeCriterion.id}`}
              data-testid="swipe-active-card"
              data-criterion-id={activeCriterion.id}
              data-criterion-index={activeCriterionIndex ?? 0}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerFinish}
              onPointerCancel={handlePointerFinish}
              style={{
                transform: cardTransform,
                opacity: cardOpacity,
                transition: cardTransition,
              }}
              className={`relative w-full min-h-[330px] sm:min-h-[360px] rounded-3xl bg-white border-2 ${cardBorderTone} shadow-lg p-6 sm:p-8 flex flex-col justify-between touch-none select-none cursor-grab active:cursor-grabbing will-change-transform`}
            >
              {/* Live Directional Decision Stamp Overlay */}
              {visualDirection && visualProgress > 0.14 && (
                <div
                  aria-hidden="true"
                  style={{ opacity: Math.min(1, visualProgress * 1.25) }}
                  className={`pointer-events-none absolute z-10 top-5 ${
                    visualDirection === 'right'
                      ? 'left-5 border-emerald-600 bg-emerald-50 text-emerald-800 -rotate-6'
                      : visualDirection === 'left'
                      ? 'right-5 border-rose-600 bg-rose-50 text-rose-800 rotate-6'
                      : 'left-1/2 -translate-x-1/2 border-amber-600 bg-amber-50 text-amber-900'
                  } border-2 rounded-xl px-3.5 py-1.5 flex items-center gap-1.5 shadow-sm`}
                >
                  {visualDirection === 'right' && (
                    <>
                      <Check className="w-4 h-4 stroke-[2.75]" />
                      <span className="text-xs font-extrabold tracking-wide uppercase whitespace-nowrap">
                        {directionMapping.right.shortActionLabel} · +
                        {directionMapping.right.earnedPoints}P
                      </span>
                    </>
                  )}
                  {visualDirection === 'up' && (
                    <>
                      <ArrowUp className="w-4 h-4 stroke-[2.75]" />
                      <span className="text-xs font-extrabold tracking-wide uppercase whitespace-nowrap">
                        {directionMapping.up.shortActionLabel} · +
                        {directionMapping.up.earnedPoints}P
                      </span>
                    </>
                  )}
                  {visualDirection === 'left' && (
                    <>
                      <X className="w-4 h-4 stroke-[2.75]" />
                      <span className="text-xs font-extrabold tracking-wide uppercase whitespace-nowrap">
                        {directionMapping.left.shortActionLabel} ·{' '}
                        {directionMapping.left.earnedPoints}P
                      </span>
                    </>
                  )}
                </div>
              )}

              {/* Card Top Metadata (Quiet, unboxed) */}
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                <span className="font-mono-num">
                  Ölçüt {String((activeCriterionIndex ?? 0) + 1).padStart(2, '0')}
                </span>
                <span className="font-mono-num">
                  En fazla {directionMapping.right.maxPoints} puan
                </span>
              </div>

              {/* Card Center Criterion Focus */}
              <div className="my-auto py-6 space-y-3 text-center">
                <h2
                  data-testid="swipe-active-criterion-title"
                  className="text-2xl sm:text-[28px] font-extrabold text-slate-900 leading-tight tracking-tight text-balance"
                >
                  {activeCriterion.title}
                </h2>
                {topLevelDescriptor && (
                  <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-md mx-auto">
                    {topLevelDescriptor}
                  </p>
                )}
              </div>

              {/* Card Bottom Directional Vector Cue */}
              <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-[11px] font-semibold text-slate-500">
                <span className="text-rose-700 font-mono-num">
                  ← {directionMapping.left.earnedPoints}P
                </span>
                <span className="text-amber-700 font-mono-num">
                  ↑ {directionMapping.up.earnedPoints}P
                </span>
                <span className="text-emerald-700 font-mono-num">
                  → {directionMapping.right.earnedPoints}P
                </span>
              </div>
            </div>
          </div>
        ) : (
          /* Single Student Completed Beat / All Students Completed Card */
          <div
            data-testid="swipe-student-complete-card"
            className="w-full max-w-[440px] rounded-3xl bg-white border border-slate-200 shadow-lg p-7 sm:p-9 text-center space-y-6"
          >
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-500">
                {allStudentsCompleted
                  ? 'Tüm sınıf değerlendirmesi tamamlandı'
                  : 'Öğrenci puanlaması kaydedildi'}
              </p>
              <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
                {selectedStudent.fullName}
              </h2>
              <div className="flex items-baseline justify-center gap-1.5 pt-2">
                <span
                  data-testid="swipe-complete-final-score"
                  className="font-mono-num text-5xl font-extrabold text-slate-900 tracking-tight"
                >
                  {deckProgress?.displayScoreOutOf100 ?? 0}
                </span>
                <span className="font-mono-num text-base font-semibold text-slate-400">
                  / 100
                </span>
              </div>
              {studentBreakdown?.effectiveCalc.performanceLabel && (
                <p className="text-sm font-bold text-blue-900">
                  {studentBreakdown.effectiveCalc.performanceLabel}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2.5 pt-2">
              {nextPendingStudent ? (
                <button
                  type="button"
                  onClick={handleAdvanceToNextPending}
                  data-testid="swipe-next-student-btn"
                  className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-blue-900 hover:bg-blue-950 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs"
                >
                  <span>Sonraki: {nextPendingStudent.fullName}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onExitSwipeMode}
                  data-testid="swipe-finish-class-btn"
                  className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-blue-900 hover:bg-blue-950 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs"
                >
                  <span>Sonuçları ve Sınıf Listesini Gör</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setJustFinishedStudentId(null);
                  resetStudentScores(selectedStudent.id);
                }}
                data-testid="swipe-rescore-student-btn"
                className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Bu Öğrenciyi Baştan Puanla</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Ergonomic Thumb-Zone Single-Flick Controls */}
      <div className="w-full max-w-xl space-y-3">
        {activeCriterion && directionMapping && (
          <div
            className="grid grid-cols-3 gap-2.5 sm:gap-3"
            role="group"
            aria-label="Hızlı karar yönleri"
          >
            <button
              type="button"
              onClick={() => triggerSwipeDecision('left')}
              data-testid="swipe-action-left"
              aria-label={`Sola kaydır: ${directionMapping.left.shortActionLabel} (${directionMapping.left.earnedPoints} puan)`}
              className="min-h-[60px] rounded-2xl bg-white border-2 border-rose-200 hover:border-rose-500 hover:bg-rose-50 active:scale-[0.97] text-rose-800 px-2.5 py-2.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all shadow-2xs"
            >
              <div className="flex items-center gap-1 text-xs sm:text-sm font-extrabold">
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>{directionMapping.left.shortActionLabel}</span>
              </div>
              <span className="font-mono-num text-[11px] font-bold text-rose-700">
                {directionMapping.left.earnedPoints} P
              </span>
            </button>

            <button
              type="button"
              onClick={() => triggerSwipeDecision('up')}
              data-testid="swipe-action-up"
              aria-label={`Yukarı kaydır: ${directionMapping.up.shortActionLabel} (${directionMapping.up.earnedPoints} puan)`}
              className="min-h-[60px] rounded-2xl bg-white border-2 border-amber-200 hover:border-amber-500 hover:bg-amber-50 active:scale-[0.97] text-amber-900 px-2.5 py-2.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all shadow-2xs"
            >
              <div className="flex items-center gap-1 text-xs sm:text-sm font-extrabold">
                <ArrowUp className="w-4 h-4 shrink-0" />
                <span>{directionMapping.up.shortActionLabel}</span>
              </div>
              <span className="font-mono-num text-[11px] font-bold text-amber-800">
                {directionMapping.up.earnedPoints} P
              </span>
            </button>

            <button
              type="button"
              onClick={() => triggerSwipeDecision('right')}
              data-testid="swipe-action-right"
              aria-label={`Sağa kaydır: ${directionMapping.right.shortActionLabel} (${directionMapping.right.earnedPoints} puan)`}
              className="min-h-[60px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 border-2 border-emerald-800 active:scale-[0.97] text-white px-2.5 py-2.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all shadow-xs"
            >
              <div className="flex items-center gap-1 text-xs sm:text-sm font-extrabold">
                <span>{directionMapping.right.shortActionLabel}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </div>
              <span className="font-mono-num text-[11px] font-bold text-emerald-100">
                +{directionMapping.right.earnedPoints} P
              </span>
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-0.5">
          <button
            type="button"
            disabled={!canUndoNow}
            onClick={handleUndoLastSwipe}
            data-testid="swipe-undo-btn"
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-slate-400 text-xs font-bold text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Geri Al</span>
          </button>

          <p className="text-[11px] font-medium text-slate-500 text-right">
            <span className="hidden sm:inline">
              Kartı sürükleyin veya ← ↑ → tuşlarını kullanın · Z: Geri Al
            </span>
            <span className="sm:hidden">Sola, yukarı veya sağa kaydırın</span>
          </p>
        </div>
      </div>
    </div>
  );
};
