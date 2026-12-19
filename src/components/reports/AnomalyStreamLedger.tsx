import React from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  CheckCircle2,
  ChevronRight,
  EyeOff,
  FileWarning,
  Layers,
  TrendingDown,
} from 'lucide-react';
import type {
  AnomalyFilter,
  AnomalyKind,
  StudentAnomalyCard,
} from '../../domain/reportDiagnostics.ts';
import { filterAnomalies } from '../../domain/reportDiagnostics.ts';
import { formatStudentShortName } from '../../utils/compactUiText.ts';

interface AnomalyStreamLedgerProps {
  anomalies: StudentAnomalyCard[];
  activeFilter: AnomalyFilter;
  onChangeFilter: (filter: AnomalyFilter) => void;
  selectedStudentId: string | null;
  onSelectStudent: (studentId: string) => void;
}

/**
 * Minimalist ink-stroke trajectory sparkline (pure slope line, NOT a bar chart).
 */
const InkSlopeSparkline: React.FC<{
  points: number[];
  kind: AnomalyKind;
}> = ({ points, kind }) => {
  if (points.length < 2) {
    return (
      <span
        aria-hidden="true"
        className="w-[64px] h-5 inline-flex items-center justify-center font-mono-num text-[11px] text-[var(--ink-faint)]"
      >
        —
      </span>
    );
  }

  const width = 64;
  const height = 22;
  const padX = 4;
  const padY = 4;
  const rawMin = Math.min(...points);
  const rawMax = Math.max(...points);
  const span = Math.max(rawMax - rawMin, 25);
  const center = (rawMin + rawMax) / 2;
  const minVal = Math.max(0, center - span / 2 - 4);
  const maxVal = Math.min(100, center + span / 2 + 4);
  const range = Math.max(maxVal - minVal, 1);

  const coords = points.map((val, idx) => {
    const x =
      padX + (idx / Math.max(points.length - 1, 1)) * (width - padX * 2);
    const y =
      height - padY - ((val - minVal) / range) * (height - padY * 2);
    return { x, y };
  });

  const polylinePoints = coords
    .map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');
  const last = coords[coords.length - 1];
  const strokeColor =
    kind === 'sharp_drop' || kind === 'chronic_stall'
      ? 'var(--accent-carmine)'
      : kind === 'silent_drop'
      ? 'var(--accent-stamp)'
      : 'var(--accent-ochre)';

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <line
        x1={padX}
        y1={height - padY}
        x2={width - padX}
        y2={height - padY}
        stroke="var(--ink-rule)"
        strokeWidth="1"
        strokeDasharray="2 2"
      />
      <polyline
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={polylinePoints}
      />
      <circle
        cx={last.x}
        cy={last.y}
        r="2.4"
        fill={strokeColor}
      />
    </svg>
  );
};

function renderKindIcon(kind: AnomalyKind) {
  switch (kind) {
    case 'silent_drop':
      return (
        <ArrowDownRight
          className="w-3.5 h-3.5 shrink-0 text-[var(--accent-stamp)]"
          aria-hidden="true"
        />
      );
    case 'sharp_drop':
      return (
        <TrendingDown
          className="w-3.5 h-3.5 shrink-0 text-[var(--accent-carmine)]"
          aria-hidden="true"
        />
      );
    case 'group_masking':
      return (
        <Layers
          className="w-3.5 h-3.5 shrink-0 text-[var(--accent-ochre)]"
          aria-hidden="true"
        />
      );
    case 'criterion_blindspot':
      return (
        <EyeOff
          className="w-3.5 h-3.5 shrink-0 text-[var(--accent-ochre)]"
          aria-hidden="true"
        />
      );
    case 'chronic_stall':
      return (
        <AlertTriangle
          className="w-3.5 h-3.5 shrink-0 text-[var(--accent-carmine)]"
          aria-hidden="true"
        />
      );
  }
}

export const AnomalyStreamLedger: React.FC<AnomalyStreamLedgerProps> = ({
  anomalies,
  activeFilter,
  onChangeFilter,
  selectedStudentId,
  onSelectStudent,
}) => {
  const filtered = filterAnomalies(anomalies, activeFilter);

  const counts = {
    all: anomalies.length,
    decline: filterAnomalies(anomalies, 'decline').length,
    criterion: filterAnomalies(anomalies, 'criterion').length,
    no_note: filterAnomalies(anomalies, 'no_note').length,
  };

  const filters: Array<{ id: AnomalyFilter; label: string; count: number }> = [
    { id: 'all', label: 'Tümü', count: counts.all },
    { id: 'decline', label: 'Düşüş', count: counts.decline },
    { id: 'criterion', label: 'Kırılma', count: counts.criterion },
    { id: 'no_note', label: 'Notsuz', count: counts.no_note },
  ];

  return (
    <section
      aria-label="Anomaliler"
      data-testid="anomaly-stream-ledger"
      className="space-y-2.5"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
          Anomaliler
        </h2>

        <div
          role="group"
          aria-label="Filtre"
          className="ink-segment-track inline-flex flex-wrap gap-0.5"
        >
          {filters.map((f) => {
            const active = activeFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeFilter(f.id)}
                className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors inline-flex items-center gap-1 ${
                  active ? 'ink-segment-active' : 'ink-segment-idle'
                }`}
              >
                <span>{f.label}</span>
                <span className="font-mono-num opacity-80">{f.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="folio-flat px-5 py-5 flex items-center gap-2.5 text-xs text-[var(--ink-secondary)]">
          <CheckCircle2
            className="w-4 h-4 shrink-0 text-[var(--accent-pine)]"
            aria-hidden="true"
          />
          <span className="font-semibold">Anomali yok</span>
        </div>
      ) : (
        <div className="folio-sheet divide-y divide-[var(--ink-rule)] overflow-hidden">
          {filtered.map((item) => {
            const isSelected = selectedStudentId === item.studentId;
            const labelColor =
              item.kind === 'sharp_drop' || item.kind === 'chronic_stall'
                ? 'text-[var(--accent-carmine)]'
                : item.kind === 'silent_drop'
                ? 'text-[var(--accent-stamp)]'
                : 'text-[var(--accent-ochre)]';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectStudent(item.studentId)}
                aria-pressed={isSelected}
                data-testid={`anomaly-row-${item.studentId}`}
                className={`w-full text-left px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5 md:gap-4 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[var(--accent-stamp-soft)]'
                    : 'hover:bg-[var(--paper-hover)]'
                }`}
              >
                {/* Zone 1: Kind + Student Identity */}
                <div className="flex items-center gap-2.5 min-w-0 md:w-[300px] shrink-0">
                  {renderKindIcon(item.kind)}
                  <span
                    className={`text-xs font-semibold whitespace-nowrap shrink-0 ${labelColor}`}
                  >
                    {item.kindLabel}
                  </span>
                  <span
                    className="w-px h-3 bg-[var(--ink-rule-strong)] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-mono-num text-[var(--ink-muted)] shrink-0">
                    {item.studentNumber}
                  </span>
                  <span className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                    {formatStudentShortName(item.fullName)}
                  </span>
                </div>

                {/* Zone 2: Micro Ink Slope + Visual Numeric Trail */}
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <InkSlopeSparkline
                    points={item.sparklinePoints}
                    kind={item.kind}
                  />
                  <div className="flex items-center gap-2 min-w-0 font-mono-num text-xs">
                    {item.sparklinePoints.length >= 2 && (
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {item.sparklinePoints.slice(-3).join('→')}
                      </span>
                    )}
                    {item.deltaPoints !== null ? (
                      <span className="px-1.5 py-0.5 rounded-[3px] bg-[var(--accent-carmine-soft)] border border-[var(--accent-carmine-rule)] font-bold text-[var(--accent-carmine)]">
                        {item.deltaPoints > 0 ? `+${item.deltaPoints}p` : `${item.deltaPoints}p`}
                      </span>
                    ) : item.latestScore !== null ? (
                      <span className="px-1.5 py-0.5 rounded-[3px] bg-[var(--paper-recessed)] border border-[var(--ink-rule)] font-bold text-[var(--ink-primary)]">
                        {item.latestScore}p
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Zone 3: Observation Note Status & Inspect Affordance */}
                <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
                  {!item.hasObservationNote && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-ochre)] whitespace-nowrap">
                      <FileWarning className="w-3 h-3 shrink-0" aria-hidden="true" />
                      Not yok
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-secondary)] whitespace-nowrap">
                    İncele
                    <ChevronRight className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
