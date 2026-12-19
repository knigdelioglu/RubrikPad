import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  RotateCcw,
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
import {
  MechanicalScoreReadout,
  useStudentTransitionDirection,
} from './MechanicalScoreReadout.tsx';
import {
  formatCategoryLabel,
  formatCriterionTitle,
  formatStudentShortName,
} from '../../utils/compactUiText.ts';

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

      if (
        e.key === 'Backspace' ||
        ((e.key === 'z' || e.key === 'Z') && !e.metaKey && !e.ctrlKey)
      ) {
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

  const orderedStudentIds = useMemo(
    () => classStudents.map((s) => s.id),
    [classStudents]
  );
  const studentTransition = useStudentTransitionDirection(
    selectedStudent?.id,
    orderedStudentIds
  );
  const studentHeaderShiftClass =
    studentTransition.direction === 'next'
      ? 'mech-sheet-next'
      : studentTransition.direction === 'prev'
      ? 'mech-sheet-prev'
      : '';

  if (!activeSession || !activeRubric) return null;

  if (!selectedStudent || classStudents.length === 0) {
    return (
      <div
        data-testid="swipe-mode-empty"
        className="w-full max-w-lg mx-auto px-4 py-16 flex flex-col items-center justify-center gap-4"
      >
        <button
          type="button"
          onClick={onExitSwipeMode}
          className="ink-btn-primary px-4 py-2.5 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Geri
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
  let cardTransition =
    'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease';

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
    cardTransform = `translate3d(${drag.dx}px, ${drag.dy}px, 0px) rotate(${
      activeGesture?.rotationDeg ?? 0
    }deg)`;
    cardTransition = 'none';
  }

  const cardBorderTone =
    visualDirection === 'right' && visualProgress > 0.2
      ? 'border-[var(--accent-pine)] ring-2 ring-[var(--accent-pine-soft)]'
      : visualDirection === 'up' && visualProgress > 0.2
      ? 'border-[var(--accent-ochre)] ring-2 ring-[var(--accent-ochre-soft)]'
      : visualDirection === 'left' && visualProgress > 0.2
      ? 'border-[var(--accent-carmine)] ring-2 ring-[var(--accent-carmine-soft)]'
      : 'border-[var(--ink-rule-strong)]';

  const remainingCardCount =
    deckProgress !== null
      ? Math.max(0, deckProgress.totalCount - deckProgress.completedCount - 1)
      : 0;

  const canUndoNow =
    Boolean(pendingCommitRef.current) ||
    lastSwipeHistory.length > 0 ||
    canUndoSession;

  return (
    <div
      data-testid="swipe-card-evaluation-stage"
      className="w-full min-h-[calc(100dvh-64px)] flex flex-col items-center justify-between px-4 sm:px-6 py-4 sm:py-6"
    >
      {/* Top Single-Student Identity & Progress Strip */}
      <div className="w-full max-w-xl space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div
            key={`swipe-stu-${selectedStudent.id}-${studentTransition.tick}`}
            className={`flex items-baseline gap-2.5 min-w-0 ${studentHeaderShiftClass}`}
          >
            <span className="font-mono-num text-sm font-bold text-[var(--accent-stamp)] shrink-0">
              #{selectedStudent.studentNumber}
            </span>
            <h1
              data-testid="swipe-active-student-name"
              className="font-display text-xl sm:text-2xl font-semibold text-[var(--ink-primary)] tracking-tight truncate"
            >
              {selectedStudent.fullName}
            </h1>
            <span className="font-mono-num text-xs text-[var(--ink-muted)] shrink-0">
              {currentStudentIndex + 1}/{classStudents.length}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="text-right" aria-live="polite">
              <div
                data-testid="swipe-live-score"
                className={`font-mono-num text-2xl sm:text-3xl font-bold leading-none transition-colors duration-150 ${
                  !activeCriterion &&
                  (deckProgress?.displayScoreOutOf100 ?? 0) === 100
                    ? 'text-[var(--accent-pine)]'
                    : 'text-[var(--ink-primary)]'
                }`}
              >
                <MechanicalScoreReadout
                  value={deckProgress?.displayScoreOutOf100 ?? 0}
                  resetKey={selectedStudent.id}
                  isPerfectSeal={
                    !activeCriterion &&
                    (deckProgress?.displayScoreOutOf100 ?? 0) === 100
                  }
                />
                <span className="text-xs font-medium text-[var(--ink-muted)] ml-0.5">
                  /100
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onExitSwipeMode}
              data-testid="exit-swipe-mode-btn"
              aria-label="Kapat"
              className="w-9 h-9 ink-btn-secondary inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Minimal Criterion Segment Progress Rail */}
        {deckProgress && (
          <div className="space-y-1">
            <div
              className="flex items-center gap-1"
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
                    ? 'bg-[var(--accent-pine)]'
                    : seg.state === 'up'
                    ? 'bg-[var(--accent-ochre)]'
                    : seg.state === 'left'
                    ? 'bg-[var(--accent-carmine)]'
                    : isCurrent
                    ? 'bg-[var(--accent-stamp)]'
                    : 'bg-[var(--ink-rule)]';
                const isStamped =
                  seg.state === 'right' ||
                  seg.state === 'up' ||
                  seg.state === 'left';
                return (
                  <div
                    key={`${seg.criterionId}-${seg.state}`}
                    className={`h-1 flex-1 rounded-[1px] transition-colors duration-150 ${tone} ${
                      isStamped ? 'mech-segment-lock' : ''
                    }`}
                  />
                );
              })}
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono-num font-semibold text-[var(--ink-muted)]">
              <span data-testid="swipe-criterion-counter">
                {activeCriterionIndex !== null
                  ? `${activeCriterionIndex + 1}/${deckProgress.totalCount}`
                  : `${deckProgress.totalCount}/${deckProgress.totalCount}`}
              </span>
              <span>
                {progressStats.fullyEvaluatedCount}/
                {progressStats.totalStudents}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Center Single-Card Interactive Stage (Archival Index Card Stack) */}
      <div className="w-full max-w-xl flex-1 flex flex-col items-center justify-center py-5 sm:py-6">
        {activeCriterion && directionMapping ? (
          <div className="relative w-full max-w-[440px] min-h-[340px] sm:min-h-[370px] flex items-center justify-center">
            {remainingCardCount >= 2 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-6 top-6 bottom-0 rounded-[6px] bg-[var(--paper-recessed)] border border-[var(--ink-rule)] translate-y-4 scale-[0.93]"
              />
            )}
            {remainingCardCount >= 1 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-3 top-3 bottom-0 rounded-[6px] bg-[var(--paper-sheet)]/90 border border-[var(--ink-rule)] translate-y-2 scale-[0.965]"
              />
            )}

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
                boxShadow: 'var(--shadow-float)',
              }}
              className={`relative w-full min-h-[330px] sm:min-h-[360px] rounded-[6px] bg-[var(--paper-sheet)] border-2 ${cardBorderTone} ${
                !drag.active && !flyOut ? 'mech-card-seat' : ''
              } p-6 sm:p-8 flex flex-col justify-between touch-none select-none cursor-grab active:cursor-grabbing will-change-transform`}
            >
              {visualDirection && visualProgress > 0.14 && (
                <div
                  aria-hidden="true"
                  style={{ opacity: Math.min(1, visualProgress * 1.25) }}
                  className={`pointer-events-none absolute z-10 top-5 ${
                    visualDirection === 'right'
                      ? 'left-5 border-[var(--accent-pine)] bg-[var(--accent-pine-soft)] text-[var(--accent-pine)] -rotate-6'
                      : visualDirection === 'left'
                      ? 'right-5 border-[var(--accent-carmine)] bg-[var(--accent-carmine-soft)] text-[var(--accent-carmine)] rotate-6'
                      : 'left-1/2 -translate-x-1/2 border-[var(--accent-ochre)] bg-[var(--accent-ochre-soft)] text-[var(--accent-ochre)]'
                  } border-2 rounded-[4px] px-3 py-1 flex items-center gap-1.5 font-mono-num`}
                >
                  {visualDirection === 'right' && (
                    <>
                      <Check className="w-4 h-4 stroke-[2.75]" />
                      <span className="text-xs font-extrabold whitespace-nowrap">
                        +{directionMapping.right.earnedPoints}
                      </span>
                    </>
                  )}
                  {visualDirection === 'up' && (
                    <>
                      <ArrowUp className="w-4 h-4 stroke-[2.75]" />
                      <span className="text-xs font-extrabold whitespace-nowrap">
                        +{directionMapping.up.earnedPoints}
                      </span>
                    </>
                  )}
                  {visualDirection === 'left' && (
                    <>
                      <X className="w-4 h-4 stroke-[2.75]" />
                      <span className="text-xs font-extrabold whitespace-nowrap">
                        {directionMapping.left.earnedPoints}
                      </span>
                    </>
                  )}
                </div>
              )}

              {/* Card Top Metadata */}
              <div className="flex items-center justify-between pb-2 border-b border-[var(--ink-rule-soft)] text-xs font-mono-num font-semibold text-[var(--ink-muted)]">
                <span>
                  ÖLÇÜT {String((activeCriterionIndex ?? 0) + 1).padStart(2, '0')}
                </span>
                <span>{directionMapping.right.maxPoints} PUAN</span>
              </div>

              {/* Card Center Criterion Focus */}
              <div className="my-auto py-6 space-y-3 text-center">
                {activeCriterion.category && (
                  <div className="text-[11px] font-semibold text-[var(--ink-muted)] tracking-wide">
                    {formatCategoryLabel(activeCriterion.category)}
                  </div>
                )}
                <h2
                  data-testid="swipe-active-criterion-title"
                  className="font-display text-2xl sm:text-[28px] font-semibold text-[var(--ink-primary)] leading-tight tracking-tight text-balance"
                >
                  {formatCriterionTitle(activeCriterion.title)}
                </h2>
              </div>

              {/* Card Bottom Directional Vector Cue */}
              <div className="pt-3.5 border-t border-[var(--ink-rule)] flex items-center justify-between text-xs font-mono-num font-bold">
                <span className="text-[var(--accent-carmine)]">
                  ← {directionMapping.left.earnedPoints}
                </span>
                <span className="text-[var(--accent-ochre)]">
                  ↑ {directionMapping.up.earnedPoints}
                </span>
                <span className="text-[var(--accent-pine)]">
                  → {directionMapping.right.earnedPoints}
                </span>
              </div>
            </div>
          </div>
        ) : (
          /* Completed Card */
          <div
            key={`swipe-complete-${selectedStudent.id}`}
            data-testid="swipe-student-complete-card"
            className={`w-full max-w-[440px] folio-modal p-7 sm:p-9 text-center space-y-5 mech-stamp-banner ${
              (deckProgress?.displayScoreOutOf100 ?? 0) === 100
                ? 'mech-seal-100-ring'
                : ''
            }`}
          >
            <div
              className={`w-12 h-12 rounded-[4px] ink-notice-pine flex items-center justify-center mx-auto ${
                (deckProgress?.displayScoreOutOf100 ?? 0) === 100
                  ? 'mech-seal-100'
                  : ''
              }`}
            >
              <CheckCircle2 className="w-7 h-7" />
            </div>

            <div className="space-y-1">
              <h2 className="font-display text-2xl font-semibold text-[var(--ink-primary)] tracking-tight">
                {formatStudentShortName(selectedStudent.fullName)}
              </h2>
              <div className="flex items-baseline justify-center gap-1 pt-1">
                <MechanicalScoreReadout
                  data-testid="swipe-complete-final-score"
                  value={deckProgress?.displayScoreOutOf100 ?? 0}
                  resetKey={selectedStudent.id}
                  isPerfectSeal={
                    (deckProgress?.displayScoreOutOf100 ?? 0) === 100
                  }
                  className={`font-mono-num text-5xl font-bold tracking-tight ${
                    (deckProgress?.displayScoreOutOf100 ?? 0) === 100
                      ? 'text-[var(--accent-pine)]'
                      : 'text-[var(--ink-primary)]'
                  }`}
                />
                <span className="font-mono-num text-base font-medium text-[var(--ink-muted)]">
                  /100
                </span>
              </div>
              {studentBreakdown?.effectiveCalc.performanceLabel && (
                <p className="text-sm font-semibold text-[var(--accent-stamp)]">
                  {studentBreakdown.effectiveCalc.performanceLabel}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2 pt-1">
              {nextPendingStudent ? (
                <button
                  type="button"
                  onClick={handleAdvanceToNextPending}
                  data-testid="swipe-next-student-btn"
                  className="ink-btn-stamp w-full min-h-[46px] px-5 py-3 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span className="truncate">
                    {formatStudentShortName(nextPendingStudent.fullName)}
                  </span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onExitSwipeMode}
                  data-testid="swipe-finish-class-btn"
                  className="ink-btn-stamp w-full min-h-[46px] px-5 py-3 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Bitir</span>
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
                className="ink-btn-secondary w-full min-h-[40px] px-4 py-2 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Sıfırla</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="w-full max-w-xl space-y-2.5">
        {activeCriterion && directionMapping && (
          <div
            className="grid grid-cols-3 gap-2.5 sm:gap-3"
            role="group"
            aria-label="Puan seç"
          >
            <button
              type="button"
              onClick={() => triggerSwipeDecision('left')}
              data-testid="swipe-action-left"
              aria-label={`${directionMapping.left.shortActionLabel} ${directionMapping.left.earnedPoints}`}
              className="min-h-[56px] rounded-[4px] bg-[var(--paper-sheet)] border border-[var(--accent-carmine-rule)] hover:border-[var(--accent-carmine)] hover:bg-[var(--accent-carmine-soft)] text-[var(--accent-carmine)] px-2.5 py-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer mech-key"
            >
              <div className="flex items-center gap-1 text-xs sm:text-sm font-bold">
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>{directionMapping.left.shortActionLabel}</span>
              </div>
              <span className="font-mono-num text-[11px] font-semibold">
                {directionMapping.left.earnedPoints}
              </span>
            </button>

            <button
              type="button"
              onClick={() => triggerSwipeDecision('up')}
              data-testid="swipe-action-up"
              aria-label={`${directionMapping.up.shortActionLabel} ${directionMapping.up.earnedPoints}`}
              className="min-h-[56px] rounded-[4px] bg-[var(--paper-sheet)] border border-[var(--accent-ochre-rule)] hover:border-[var(--accent-ochre)] hover:bg-[var(--accent-ochre-soft)] text-[var(--accent-ochre)] px-2.5 py-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer mech-key"
            >
              <div className="flex items-center gap-1 text-xs sm:text-sm font-bold">
                <ArrowUp className="w-4 h-4 shrink-0" />
                <span>{directionMapping.up.shortActionLabel}</span>
              </div>
              <span className="font-mono-num text-[11px] font-semibold">
                {directionMapping.up.earnedPoints}
              </span>
            </button>

            <button
              type="button"
              onClick={() => triggerSwipeDecision('right')}
              data-testid="swipe-action-right"
              aria-label={`${directionMapping.right.shortActionLabel} +${directionMapping.right.earnedPoints}`}
              className="min-h-[56px] ink-btn-pine mech-key px-2.5 py-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer"
            >
              <div className="flex items-center gap-1 text-xs sm:text-sm font-bold">
                <span>{directionMapping.right.shortActionLabel}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </div>
              <span className="font-mono-num text-[11px] font-semibold opacity-90">
                +{directionMapping.right.earnedPoints}
              </span>
            </button>
          </div>
        )}

        <div className="flex items-center justify-center">
          <button
            type="button"
            disabled={!canUndoNow}
            onClick={handleUndoLastSwipe}
            data-testid="swipe-undo-btn"
            aria-label="Geri al"
            className="w-10 h-10 ink-btn-secondary disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
