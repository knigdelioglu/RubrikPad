import React, { useState } from 'react';

type RollDirection = 'up' | 'down' | 'neutral' | 'none';

interface DigitSlotState {
  prevText: string;
  prevNum: number | null;
  prevResetKey: string | number | undefined;
  direction: RollDirection;
  /** Revision counter keyed by position from the right edge (0 = ones place). */
  revsByRightIndex: Record<number, number>;
  /** Revision counter for 100 perfect-score mechanical seal. */
  sealRev: number;
  prevSealed: boolean;
}

function parseNumericScore(val: number | string): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  const cleaned = val.trim().replace(/,/g, '.');
  if (!cleaned || cleaned === '—' || cleaned === '-') return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export interface MechanicalScoreReadoutProps {
  value: number | string;
  /** Changing this key (e.g. studentId) suppresses directional score roll on context switch. */
  resetKey?: string | number;
  /** When true on a finalized 100 score, triggers the restrained 230ms mechanical seal detent. */
  isPerfectSeal?: boolean;
  className?: string;
  'data-testid'?: string;
}

/**
 * Swiss mechanical watch odometer/counter readout:
 * - Unchanged digits stay rock-solid; only changed digits tick vertically (185ms, compositor-only).
 * - Uses tabular-nums so horizontal width never jitters.
 * - Preserves exact plain textContent for screen readers and DOM tests.
 */
export const MechanicalScoreReadout: React.FC<MechanicalScoreReadoutProps> = ({
  value,
  resetKey,
  isPerfectSeal = false,
  className = '',
  'data-testid': dataTestId,
}) => {
  const displayText = String(value);
  const currentNum = parseNumericScore(value);

  const [slotState, setSlotState] = useState<DigitSlotState>(() => ({
    prevText: displayText,
    prevNum: currentNum,
    prevResetKey: resetKey,
    direction: 'none',
    revsByRightIndex: {},
    sealRev: 0,
    prevSealed: isPerfectSeal,
  }));

  if (
    slotState.prevResetKey !== resetKey ||
    slotState.prevText !== displayText ||
    slotState.prevSealed !== isPerfectSeal
  ) {
    const contextSwitched = slotState.prevResetKey !== resetKey;
    const textChanged = slotState.prevText !== displayText;
    const sealJustLocked = !contextSwitched && isPerfectSeal && !slotState.prevSealed;

    let nextDirection: RollDirection = 'none';
    const nextRevs: Record<number, number> = contextSwitched
      ? {}
      : { ...slotState.revsByRightIndex };

    if (!contextSwitched && textChanged) {
      if (currentNum !== null && slotState.prevNum !== null) {
        if (currentNum > slotState.prevNum) nextDirection = 'up';
        else if (currentNum < slotState.prevNum) nextDirection = 'down';
        else nextDirection = 'neutral';
      } else {
        nextDirection = 'neutral';
      }

      const prevChars = Array.from(slotState.prevText);
      const nextChars = Array.from(displayText);
      const nextLen = nextChars.length;
      const prevLen = prevChars.length;

      for (let i = 0; i < nextLen; i++) {
        const rightIdx = nextLen - 1 - i;
        const prevIdx = prevLen - 1 - rightIdx;
        const prevChar = prevIdx >= 0 ? prevChars[prevIdx] : undefined;
        if (nextChars[i] !== prevChar) {
          nextRevs[rightIdx] = (nextRevs[rightIdx] || 0) + 1;
        }
      }
    }

    setSlotState({
      prevText: displayText,
      prevNum: currentNum,
      prevResetKey: resetKey,
      direction: nextDirection,
      revsByRightIndex: nextRevs,
      sealRev: sealJustLocked
        ? slotState.sealRev + 1
        : contextSwitched
        ? 0
        : slotState.sealRev,
      prevSealed: isPerfectSeal,
    });
  }

  const chars = Array.from(displayText);
  const animClass =
    slotState.direction === 'up'
      ? 'mech-digit-up'
      : slotState.direction === 'down'
      ? 'mech-digit-down'
      : slotState.direction === 'neutral'
      ? 'mech-digit-neutral'
      : '';

  return (
    <span
      data-testid={dataTestId}
      className={`inline-flex items-baseline overflow-hidden align-baseline transition-colors duration-150 ${className}`}
    >
      <span
        key={slotState.sealRev > 0 ? `seal-${slotState.sealRev}` : 'base'}
        className={`inline-flex items-baseline ${
          slotState.sealRev > 0 ? 'mech-seal-100' : ''
        }`}
      >
        {chars.map((ch, idx) => {
          const rightIdx = chars.length - 1 - idx;
          const rev = slotState.revsByRightIndex[rightIdx] || 0;
          return (
            <span
              key={`${rightIdx}-${rev}`}
              className={`inline-block ${rev > 0 ? animClass : ''}`}
            >
              {ch}
            </span>
          );
        })}
      </span>
    </span>
  );
};

export interface StudentTransitionState {
  direction: 'next' | 'prev' | null;
  tick: number;
}

/**
 * Tracks directional student switches (next vs prev) so the active folio sheet
 * can seat into place with a crisp 180ms ±14px mechanical index-card shift.
 */
export function useStudentTransitionDirection(
  activeStudentId: string | null | undefined,
  orderedStudentIds: string[]
): StudentTransitionState {
  const [state, setState] = useState<{
    prevId: string | null | undefined;
    prevIndex: number;
    direction: 'next' | 'prev' | null;
    tick: number;
  }>(() => ({
    prevId: activeStudentId,
    prevIndex: activeStudentId ? orderedStudentIds.indexOf(activeStudentId) : -1,
    direction: null,
    tick: 0,
  }));

  if (state.prevId !== activeStudentId) {
    const nextIndex = activeStudentId
      ? orderedStudentIds.indexOf(activeStudentId)
      : -1;
    let direction: 'next' | 'prev' | null = null;
    if (state.prevId && activeStudentId) {
      if (nextIndex !== -1 && state.prevIndex !== -1) {
        direction = nextIndex < state.prevIndex ? 'prev' : 'next';
      } else {
        direction = 'next';
      }
    }

    setState({
      prevId: activeStudentId,
      prevIndex: nextIndex,
      direction,
      tick: direction ? state.tick + 1 : state.tick,
    });
  }

  return { direction: state.direction, tick: state.tick };
}
