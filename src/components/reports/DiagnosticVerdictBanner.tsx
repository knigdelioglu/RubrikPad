import React from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  CheckCircle2,
  ChevronRight,
  Flame,
  TrendingDown,
} from 'lucide-react';
import type {
  ClassDiagnosticReport,
  CriterionHotspot,
  HeatBand,
  StudentAnomalyCard,
} from '../../domain/reportDiagnostics.ts';
import {
  formatCriterionTitle,
  formatSessionTitle,
  formatStudentShortName,
} from '../../utils/compactUiText.ts';

interface DiagnosticVerdictBannerProps {
  report: ClassDiagnosticReport;
  focusedCriterionId: string | null;
  onFocusCriterion: (criterionId: string) => void;
  onSelectStudent: (studentId: string) => void;
}

const BAND_TILE_CLASS: Record<HeatBand, string> = {
  critical: 'heat-critical',
  weak: 'heat-weak',
  proficient: 'heat-proficient',
  strong: 'heat-strong',
  empty: 'heat-empty',
};

const BAND_LABEL: Record<HeatBand, string> = {
  critical: 'Kritik',
  weak: 'Sınırda',
  proficient: 'Yetkin',
  strong: 'Güçlü',
  empty: 'Puanlanmadı',
};

export const DiagnosticVerdictBanner: React.FC<DiagnosticVerdictBannerProps> = ({
  report,
  focusedCriterionId,
  onFocusCriterion,
  onSelectStudent,
}) => {
  const primaryHotspot: CriterionHotspot | undefined = report.topHotspots[0];
  const secondaryHotspots = report.topHotspots
    .slice(1, 3)
    .filter((h) => h.struggleCount > 0);
  const hasClassCrash = Boolean(primaryHotspot && primaryHotspot.struggleCount > 0);

  const declining = [...report.decliningStudents].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'silent_drop' ? -1 : 1;
    return b.priority - a.priority;
  });
  const fallbackAnomalies: StudentAnomalyCard[] =
    declining.length > 0 ? declining.slice(0, 3) : report.anomalies.slice(0, 3);

  return (
    <section
      aria-label="3 Saniyelik Sınıf Teşhisi"
      data-testid="diagnostic-verdict-banner"
      className="folio-sheet grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--ink-rule)]"
    >
      {/* LEFT ANCHOR: Sınıf nerede çuvalladı? */}
      <div className="p-5 sm:p-6 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-carmine)]">
              <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              En Sert Kırılma
            </span>
            {report.focusHeatmap && (
              <span className="text-xs font-mono-num text-[var(--ink-muted)] truncate max-w-[200px]">
                {formatSessionTitle(report.focusHeatmap.sessionTitle)}
              </span>
            )}
          </div>

          {hasClassCrash && primaryHotspot ? (
            <>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => onFocusCriterion(primaryHotspot.criterionId)}
                  aria-pressed={focusedCriterionId === primaryHotspot.criterionId}
                  className="text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--accent-stamp)]"
                >
                  <h2 className="font-display text-2xl sm:text-[26px] leading-tight font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-stamp)] transition-colors">
                    {formatCriterionTitle(primaryHotspot.criterionTitle)}
                  </h2>
                </button>
                <div className="flex flex-wrap items-center gap-2 font-mono-num text-xs">
                  <span className="px-2 py-0.5 rounded-[3px] bg-[var(--accent-carmine-soft)] border border-[var(--accent-carmine-rule)] font-bold text-[var(--accent-carmine)]">
                    {primaryHotspot.struggleCount}/{primaryHotspot.scoredCount}
                  </span>
                  <span className="px-2 py-0.5 rounded-[3px] heat-critical font-semibold">
                    × {primaryHotspot.criticalCount}
                  </span>
                  <span className="px-2 py-0.5 rounded-[3px] heat-weak font-semibold">
                    ▾ {primaryHotspot.weakCount}
                  </span>
                  <span className="font-semibold text-[var(--ink-muted)]">
                    %{primaryHotspot.struggleRatePct}
                  </span>
                </div>
              </div>

              {/* 1-Tile-Per-Student Class Pulse Strip */}
              <div className="space-y-1.5">
                <div
                  className="flex flex-wrap gap-1"
                  role="img"
                  aria-label={`${formatCriterionTitle(primaryHotspot.criterionTitle)} ${primaryHotspot.struggleCount}/${primaryHotspot.scoredCount}`}
                >
                  {primaryHotspot.studentBands.map((item) => (
                    <button
                      key={item.studentId}
                      type="button"
                      onClick={() => onSelectStudent(item.studentId)}
                      aria-label={`${formatStudentShortName(item.studentName)} ${BAND_LABEL[item.band]}`}
                      className={`h-6 min-w-[20px] flex-1 max-w-[34px] rounded-[2px] text-[10px] font-mono-num font-bold flex items-center justify-center cursor-pointer transition-transform hover:-translate-y-0.5 ${BAND_TILE_CLASS[item.band]}`}
                    >
                      {item.band === 'critical'
                        ? '×'
                        : item.band === 'weak'
                        ? '▾'
                        : item.band === 'empty'
                        ? '·'
                        : ''}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-3 text-[11px] font-mono-num">
                  <span className="font-semibold text-[var(--accent-carmine)]">
                    × Kritik
                  </span>
                  <span className="font-semibold text-[var(--accent-ochre)]">
                    ▾ Sınırda
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div className="py-3">
              <div className="inline-flex items-center gap-2 text-[var(--accent-pine)] font-display text-xl font-semibold">
                <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                Kırılma yok
              </div>
            </div>
          )}
        </div>

        {/* Runner-up failure hotspots */}
        {secondaryHotspots.length > 0 && (
          <div className="pt-3 border-t border-[var(--ink-rule-soft)] space-y-1">
            {secondaryHotspots.map((hotspot, idx) => {
              const isFocused = focusedCriterionId === hotspot.criterionId;
              return (
                <button
                  key={hotspot.criterionId}
                  type="button"
                  onClick={() => onFocusCriterion(hotspot.criterionId)}
                  aria-pressed={isFocused}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-[3px] text-xs transition-colors cursor-pointer ${
                    isFocused
                      ? 'bg-[var(--accent-stamp-soft)] text-[var(--ink-primary)]'
                      : 'hover:bg-[var(--paper-hover)] text-[var(--ink-secondary)]'
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-1.5">
                    <span className="font-mono-num text-[var(--ink-muted)]">
                      {idx + 2}.
                    </span>
                    <span className="truncate font-medium">
                      {formatCriterionTitle(hotspot.criterionTitle)}
                    </span>
                  </div>
                  <div className="shrink-0 font-mono-num font-semibold text-[var(--accent-carmine)] flex items-center gap-1.5">
                    <span>
                      {hotspot.struggleCount}/{hotspot.scoredCount}
                    </span>
                    <span className="text-[var(--ink-muted)]">
                      %{hotspot.struggleRatePct}
                    </span>
                    <ChevronRight className="w-3 h-3 text-[var(--ink-muted)]" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* RIGHT ANCHOR: Kim sessizce düşüşte? */}
      <div className="p-5 sm:p-6 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-stamp)]">
              <TrendingDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Sessiz Düşüş
            </span>
            <span className="text-xs font-mono-num text-[var(--ink-muted)]">
              {report.evaluatedSessionCount} oturum
            </span>
          </div>

          {declining.length > 0 ? (
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h2 className="font-display text-2xl sm:text-[26px] leading-tight font-semibold text-[var(--ink-primary)]">
                <span className="font-mono-num text-[var(--accent-stamp)]">
                  {declining.length}
                </span>{' '}
                düşüş
              </h2>
              {declining.filter((d) => d.kind === 'silent_drop').length > 0 && (
                <span className="px-2 py-0.5 rounded-[3px] bg-[var(--accent-stamp-soft)] border border-[var(--accent-stamp-rule)] text-[11px] font-mono-num font-semibold text-[var(--accent-stamp)]">
                  {declining.filter((d) => d.kind === 'silent_drop').length} sessiz
                </span>
              )}
            </div>
          ) : !report.canDetectLongitudinalDrop ? (
            <div className="flex items-center gap-2">
              <h2 className="font-display text-xl sm:text-2xl leading-tight font-semibold text-[var(--ink-primary)]">
                {report.anomalies.length > 0
                  ? `${report.anomalies.length} sapma`
                  : 'Temiz'}
              </h2>
              <span className="px-2 py-0.5 rounded-[3px] bg-[var(--paper-recessed)] border border-[var(--ink-rule)] text-[11px] font-mono-num text-[var(--ink-muted)]">
                1/2
              </span>
            </div>
          ) : (
            <div className="py-3">
              <div className="inline-flex items-center gap-2 text-[var(--accent-pine)] font-display text-xl font-semibold">
                <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                Düşüş yok
              </div>
            </div>
          )}

          {/* Immediate Top-3 Offenders Preview */}
          {fallbackAnomalies.length > 0 && (
            <div className="divide-y divide-[var(--ink-rule-soft)] border-t border-[var(--ink-rule-soft)] pt-1">
              {fallbackAnomalies.map((item) => {
                const isDrop =
                  item.kind === 'silent_drop' || item.kind === 'sharp_drop';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectStudent(item.studentId)}
                    className="w-full py-2 px-1.5 -mx-1.5 rounded-[3px] flex items-center justify-between gap-3 text-left hover:bg-[var(--paper-hover)] transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      {isDrop ? (
                        <ArrowDownRight
                          className={`w-3.5 h-3.5 shrink-0 ${
                            item.kind === 'sharp_drop'
                              ? 'text-[var(--accent-carmine)]'
                              : 'text-[var(--accent-stamp)]'
                          }`}
                          aria-hidden="true"
                        />
                      ) : (
                        <AlertTriangle
                          className="w-3.5 h-3.5 shrink-0 text-[var(--accent-ochre)]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                        {formatStudentShortName(item.fullName)}
                      </span>
                      <span className="text-[11px] font-mono-num text-[var(--ink-muted)] shrink-0">
                        #{item.studentNumber}
                      </span>
                    </div>
                    <div className="shrink-0 flex items-center gap-2">
                      {isDrop && item.sparklinePoints.length >= 2 && (
                        <span className="hidden sm:inline text-[11px] font-mono-num text-[var(--ink-muted)]">
                          {item.sparklinePoints.slice(-3).join('→')}
                        </span>
                      )}
                      <span className="text-xs font-mono-num font-semibold text-[var(--accent-carmine)] whitespace-nowrap">
                        {item.deltaPoints !== null
                          ? `${item.deltaPoints}p`
                          : item.kindLabel}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
