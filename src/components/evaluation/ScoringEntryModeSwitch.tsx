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
      className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-300 shrink-0"
      role="group"
      aria-label="Puanlama Modu"
      data-testid="scoring-entry-mode-switch"
    >
      <button
        type="button"
        onClick={() => onChange('classic')}
        aria-pressed={mode === 'classic'}
        data-testid="scoring-mode-classic-btn"
        className={`px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[28px] ${
          mode === 'classic'
            ? 'bg-blue-900 text-white shadow-2xs'
            : 'text-slate-700 hover:text-slate-950 hover:bg-white/80'
        }`}
      >
        Klasik
      </button>
      <button
        type="button"
        onClick={() => onChange('deduct_from_100')}
        aria-pressed={mode === 'deduct_from_100'}
        data-testid="scoring-mode-deduct-btn"
        className={`px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[28px] ${
          mode === 'deduct_from_100'
            ? 'bg-blue-900 text-white shadow-2xs'
            : 'text-slate-700 hover:text-slate-950 hover:bg-white/80'
        }`}
      >
        100&apos;den Düş
      </button>
    </div>
  );
};
