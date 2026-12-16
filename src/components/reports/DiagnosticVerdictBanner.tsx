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
              Sınıf nerede çuvalladı?
            </span>
            {report.focusHeatmap && (
              <span className="text-xs font-mono-num text-[var(--ink-muted)] truncate max-w-[220px]">
                {report.focusHeatmap.sessionTitle}
              </span>
            )}
          </div>

          {hasClassCrash && primaryHotspot ? (
            <>
              <div>
                <button
                  type="button"
                  onClick={() => onFocusCriterion(primaryHotspot.criterionId)}
                  aria-pressed={focusedCriterionId === primaryHotspot.criterionId}
                  className="text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--accent-stamp)]"
                >
                  <h2 className="font-display text-2xl sm:text-[26px] leading-tight font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-stamp)] transition-colors">
                    {primaryHotspot.criterionTitle}
                  </h2>
                </button>
                <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
                  <strong className="font-mono-num font-bold text-[var(--accent-carmine)]">
                    {primaryHotspot.struggleCount}/{primaryHotspot.scoredCount}
                  </strong>{' '}
                  öğrenci bu ölçütte kırıldı
                  <span className="mx-1.5 text-[var(--ink-faint)]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono-num text-xs text-[var(--ink-muted)]">
                    {primaryHotspot.criticalCount} kritik, {primaryHotspot.weakCount} sınırda (%
                    {primaryHotspot.struggleRatePct})
                  </span>
                </p>
              </div>

              {/* 1-Tile-Per-Student Class Pulse Strip (NOT a bar chart — exact student tiles) */}
              <div className="space-y-1.5">
                <div
                  className="flex flex-wrap gap-1"
                  role="img"
                  aria-label={`${primaryHotspot.criterionTitle}: ${primaryHotspot.criticalCount} kritik, ${primaryHotspot.weakCount} sınırda, ${primaryHotspot.scoredCount - primaryHotspot.struggleCount} yetkin`}
                >
                  {primaryHotspot.studentBands.map((item) => (
                    <button
                      key={item.studentId}
                      type="button"
                      onClick={() => onSelectStudent(item.studentId)}
                      title={`${item.studentName} · ${BAND_LABEL[item.band]}${
                        item.ratioPct !== null ? ` (%${item.ratioPct})` : ''
                      }`}
                      aria-label={`${item.studentName}, ${BAND_LABEL[item.band]}${
                        item.ratioPct !== null ? `, yüzde ${item.ratioPct}` : ''
                      }`}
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
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Her kare bir öğrenci ·{' '}
                  <span className="font-mono-num font-semibold text-[var(--accent-carmine)]">
                    × kritik
                  </span>{' '}
                  /
                  <span className="font-mono-num font-semibold text-[var(--accent-ochre)] ml-1">
                    ▾ sınırda
                  </span>{' '}
                  · Öğrenciye veya ölçüte tıkla
                </p>
              </div>
            </>
          ) : (
            <div className="py-2 space-y-1.5">
              <div className="inline-flex items-center gap-2 text-[var(--accent-pine)] font-display text-xl font-semibold">
                <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                Sınıf genelinde kırılma yok
              </div>
              <p className="text-xs text-[var(--ink-secondary)]">
                Bu oturumda puanlanan tüm ölçütlerde öğrenciler yetkin veya güçlü bantta.
              </p>
            </div>
          )}
        </div>

        {/* Runner-up failure hotspots (clickable 1-line rows) */}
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
                  <span className="truncate font-medium">
                    <span className="font-mono-num text-[var(--ink-muted)] mr-1.5">
                      {idx + 2}.
                    </span>
                    {hotspot.criterionTitle}
                  </span>
                  <span className="shrink-0 font-mono-num font-semibold text-[var(--accent-carmine)] flex items-center gap-1">
                    {hotspot.struggleCount}/{hotspot.scoredCount} (%
                    {hotspot.struggleRatePct})
                    <ChevronRight className="w-3 h-3 text-[var(--ink-muted)]" />
                  </span>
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
              Kim sessizce düşüşte?
            </span>
            <span className="text-xs font-mono-num text-[var(--ink-muted)]">
              {report.evaluatedSessionCount} oturum tarandı
            </span>
          </div>

          {declining.length > 0 ? (
            <div>
              <h2 className="font-display text-2xl sm:text-[26px] leading-tight font-semibold text-[var(--ink-primary)]">
                <span className="font-mono-num text-[var(--accent-stamp)]">
                  {declining.length}
                </span>{' '}
                öğrenci iniş eğiliminde
              </h2>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                {declining.filter((d) => d.kind === 'silent_drop').length > 0
                  ? `${
                      declining.filter((d) => d.kind === 'silent_drop').length
                    } öğrenci hâlâ geçer notta ama art arda puan kaybediyor.`
                  : 'Son oturumlarda keskin puan kaybı yaşayan öğrenciler öne çıkarıldı.'}
              </p>
            </div>
          ) : !report.canDetectLongitudinalDrop ? (
            <div>
              <h2 className="font-display text-xl sm:text-2xl leading-tight font-semibold text-[var(--ink-primary)]">
                {report.anomalies.length > 0
                  ? `${report.anomalies.length} tek oturum anomalisi`
                  : 'İlk oturum temiz görünüyor'}
              </h2>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                Sessiz düşüş eğimi 2. oturumla aktifleşir; şimdilik tek ölçüt çöküşü ve grup maskesi taranıyor.
              </p>
            </div>
          ) : (
            <div className="py-2 space-y-1.5">
              <div className="inline-flex items-center gap-2 text-[var(--accent-pine)] font-display text-xl font-semibold">
                <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                Sessiz düşüş tespit edilmedi
              </div>
              <p className="text-xs text-[var(--ink-secondary)]">
                Oturumlar arasında art arda gerileyen veya gizli kayıp yaşayan öğrenci yok.
              </p>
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
                        {item.fullName}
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

        <p className="text-[11px] text-[var(--ink-muted)] pt-2 border-t border-[var(--ink-rule-soft)]">
          Ortalama puanlar yerine bireysel eğim, kırılma ve grup farkı izlenir.
        </p>
      </div>
    </section>
  );
};
