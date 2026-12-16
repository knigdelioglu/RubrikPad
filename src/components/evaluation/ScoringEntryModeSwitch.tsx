import React from 'react';
import type { ScoringEntryMode } from '../../storage/index.ts';

interface ScoringEntryModeSwitchProps {
  mode: ScoringEntryMode;
  onChange: (mode: ScoringEntryMode) => void;
}

export const ScoringEntryModeSwitch: React.FC<ScoringEntryModeSwitchProps> = ({
  mode,
  onChange,
}) => {
  return (
    <div
      className="ink-segment-track inline-flex items-center shrink-0 gap-0.5"
      role="group"
      aria-label="Mod"
      data-testid="scoring-entry-mode-switch"
    >
      <button
        type="button"
        onClick={() => onChange('classic')}
        aria-pressed={mode === 'classic'}
        data-testid="scoring-mode-classic-btn"
        className={`px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[28px] ${
          mode === 'classic' ? 'ink-segment-active' : 'ink-segment-idle'
        }`}
      >
        Klasik
      </button>
      <button
        type="button"
        onClick={() => onChange('deduct_from_100')}
        aria-pressed={mode === 'deduct_from_100'}
        data-testid="scoring-mode-deduct-btn"
        className={`px-2.5 py-1 text-xs font-mono-num font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[28px] ${
          mode === 'deduct_from_100' ? 'ink-segment-active' : 'ink-segment-idle'
        }`}
      >
        100−
      </button>
    </div>
  );
};
