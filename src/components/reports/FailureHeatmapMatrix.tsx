import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Download,
  FileSpreadsheet,
  FileWarning,
  Grid2x2,
  TrendingDown,
  X,
} from 'lucide-react';
import type { EvaluationSession, Rubric, Student } from '../../types.ts';
import {
  getStudentProgressHistory,
  sortSessionHeatmap,
  type ClassDiagnosticReport,
  type HeatBand,
  type HeatmapSortMode,
} from '../../domain/index.ts';
import {
  compactToMaxWords,
  formatCriterionTitle,
  formatSessionTitle,
  formatStudentShortName,
} from '../../utils/compactUiText.ts';

interface FailureHeatmapMatrixProps {
  report: ClassDiagnosticReport;
  sessions: EvaluationSession[];
  students: Student[];
  rubricMap: Record<string, Rubric>;
  focusSessionId: string;
  onChangeFocusSession: (sessionId: string) => void;
  focusedCriterionId: string | null;
  onFocusCriterion: (criterionId: string | null) => void;
  selectedStudentId: string | null;
  onSelectStudent: (studentId: string | null) => void;
  downloading: boolean;
  onDownloadSessionPdf: (session: EvaluationSession) => void;
  onDownloadSessionCsv: (session: EvaluationSession) => void;
  onDownloadStudentPdf: (student: Student) => void;
}

type MatrixView = 'criteria' | 'trajectory';
type CellUnit = 'percent' | 'points';

const BAND_CLASS: Record<HeatBand, string> = {
  critical: 'heat-critical',
  weak: 'heat-weak',
  proficient: 'heat-proficient',
  strong: 'heat-strong',
  empty: 'heat-empty',
};

const BAND_GLYPH: Record<HeatBand, string> = {
  critical: '×',
  weak: '▾',
  proficient: '',
  strong: '',
  empty: '·',
};

/**
 * Larger editorial SVG ink-trajectory curve for the inline student inspection drawer.
 * Pure slope curve (NOT a bar chart or pie chart).
 */
const StudentTrajectoryCurve: React.FC<{
  items: Array<{ date: string; sessionTitle: string; scoreOutOf100: number }>;
}> = ({ items }) => {
  if (items.length < 2) return null;

  const width = 340;
  const height = 82;
  const padX = 26;
  const padTop = 20;
  const padBottom = 12;
  const scores = items.map((i) => i.scoreOutOf100);
  const rawMin = Math.min(...scores);
  const rawMax = Math.max(...scores);
  const span = Math.max(rawMax - rawMin, 28);
  const center = (rawMin + rawMax) / 2;
  const minVal = Math.max(0, center - span / 2 - 4);
  const maxVal = Math.min(100, center + span / 2 + 4);
  const range = Math.max(maxVal - minVal, 1);

  const coords = items.map((item, idx) => {
    const x =
      padX + (idx / Math.max(items.length - 1, 1)) * (width - padX * 2);
    const y =
      height -
      padBottom -
      ((item.scoreOutOf100 - minVal) / range) * (height - padTop - padBottom);
    return { ...item, x, y };
  });

  const first = coords[0];
  const last = coords[coords.length - 1];
  const isDeclining = last.scoreOutOf100 < first.scoreOutOf100;
  const stroke = isDeclining ? 'var(--accent-carmine)' : 'var(--accent-pine)';
  const pathPoints = coords
    .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(' ');

  return (
    <div className="folio-inset px-3 py-2.5">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
          Seyir
        </span>
        <div
          className={`flex items-center gap-1.5 text-xs font-mono-num font-bold ${
            isDeclining
              ? 'text-[var(--accent-carmine)]'
              : 'text-[var(--accent-pine)]'
          }`}
        >
          <span>
            {first.scoreOutOf100}→{last.scoreOutOf100}
          </span>
          <span>
            {last.scoreOutOf100 - first.scoreOutOf100 > 0 ? '+' : ''}
            {last.scoreOutOf100 - first.scoreOutOf100}p
          </span>
        </div>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[82px] overflow-visible"
        role="img"
        aria-label={`Puan seyri: ${items.map((i) => `${i.sessionTitle} ${i.scoreOutOf100}`).join(', ')}`}
      >
        <line
          x1={padX}
          y1={height - padBottom}
          x2={width - padX}
          y2={height - padBottom}
          stroke="var(--ink-rule)"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <polyline
          fill="none"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pathPoints}
        />
        {coords.map((pt, idx) => (
          <g key={`${pt.date}-${idx}`}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r="3.2"
              fill={idx === coords.length - 1 ? stroke : 'var(--paper-sheet)'}
              stroke={stroke}
              strokeWidth="1.8"
            />
            <text
              x={pt.x}
              y={pt.y - 7}
              textAnchor="middle"
              fill="var(--ink-primary)"
              fontSize="10"
              fontFamily="var(--font-mono)"
              fontWeight="600"
            >
              {pt.scoreOutOf100}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};

export const FailureHeatmapMatrix: React.FC<FailureHeatmapMatrixProps> = ({
  report,
  sessions,
  students,
  rubricMap,
  focusSessionId,
  onChangeFocusSession,
  focusedCriterionId,
  onFocusCriterion,
  selectedStudentId,
  onSelectStudent,
  downloading,
  onDownloadSessionPdf,
  onDownloadSessionCsv,
  onDownloadStudentPdf,
}) => {
  const [matrixView, setMatrixView] = useState<MatrixView>('criteria');
  const [sortMode, setSortMode] = useState<HeatmapSortMode>('severity');
  const [cellUnit, setCellUnit] = useState<CellUnit>('percent');

  const heatmap = report.focusHeatmap;
  const focusSession = sessions.find((s) => s.id === (heatmap?.sessionId || focusSessionId));

  const sorted = useMemo(
    () => (heatmap ? sortSessionHeatmap(heatmap, sortMode) : null),
    [heatmap, sortMode]
  );

  const focusedHotspot = useMemo(
    () =>
      focusedCriterionId && sorted
        ? sorted.criteria.find((c) => c.criterionId === focusedCriterionId) || null
        : null,
    [focusedCriterionId, sorted]
  );

  const selectedStudent = useMemo(
    () =>
      selectedStudentId
        ? students.find((s) => s.id === selectedStudentId) || null
        : null,
    [selectedStudentId, students]
  );

  const selectedHeatmapRow = useMemo(
    () =>
      selectedStudentId && sorted
        ? sorted.rows.find((r) => r.studentId === selectedStudentId) || null
        : null,
    [selectedStudentId, sorted]
  );

  const selectedStudentHistory = useMemo(
    () =>
      selectedStudent
        ? getStudentProgressHistory(selectedStudent.id, sessions, rubricMap)
        : [],
    [selectedStudent, sessions, rubricMap]
  );

  const selectedStudentAnomaly = useMemo(
    () =>
      selectedStudentId
        ? report.anomalies.find((a) => a.studentId === selectedStudentId) || null
        : null,
    [selectedStudentId, report.anomalies]
  );

  if (!heatmap || !sorted) return null;

  const canShowTrajectory = report.trajectorySessions.length >= 2;
  const effectiveMatrixView: MatrixView =
    matrixView === 'trajectory' && !canShowTrajectory ? 'criteria' : matrixView;

  const brokenCriteriaForSelected =
    selectedHeatmapRow && sorted
      ? sorted.criteria
          .map((crit) => ({
            crit,
            cell: selectedHeatmapRow.cells[crit.criterionId],
          }))
          .filter(
            ({ cell }) =>
              cell && (cell.band === 'critical' || cell.band === 'weak')
          )
      : [];

  return (
    <section
      aria-label="Kırılma Isı Haritası"
      data-testid="failure-heatmap-matrix"
      className="space-y-3"
    >
      {/* Matrix Header & Controls */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
          {effectiveMatrixView === 'criteria'
            ? 'Kırılma Haritası'
            : 'Dönem Seyri'}
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          {/* Matrix Mode Switcher */}
          <div
            role="group"
            aria-label="Isı haritası modu"
            className="ink-segment-track inline-flex gap-0.5"
          >
            <button
              type="button"
              aria-pressed={effectiveMatrixView === 'criteria'}
              onClick={() => setMatrixView('criteria')}
              className={`px-2.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                effectiveMatrixView === 'criteria'
                  ? 'ink-segment-active'
                  : 'ink-segment-idle'
              }`}
            >
              <Grid2x2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Ölçüt Haritası
            </button>
            <button
              type="button"
              disabled={!canShowTrajectory}
              aria-pressed={effectiveMatrixView === 'trajectory'}
              onClick={() => setMatrixView('trajectory')}
              className={`px-2.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                effectiveMatrixView === 'trajectory'
                  ? 'ink-segment-active'
                  : 'ink-segment-idle'
              }`}
            >
              <TrendingDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Dönem Seyri
            </button>
          </div>

          {effectiveMatrixView === 'criteria' && (
            <>
              {/* Focus Session Selector */}
              {report.trajectorySessions.length > 1 && (
                <select
                  aria-label="Odak oturum"
                  value={heatmap.sessionId}
                  onChange={(e) => {
                    onChangeFocusSession(e.target.value);
                    onFocusCriterion(null);
                  }}
                  className="ink-input px-2.5 py-1.5 text-xs font-medium max-w-[210px]"
                >
                  {[...report.trajectorySessions].reverse().map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.date.slice(5)} {compactToMaxWords(s.title, 2)}
                    </option>
                  ))}
                </select>
              )}

              {/* Sort Toggle */}
              <button
                type="button"
                onClick={() =>
                  setSortMode((prev) =>
                    prev === 'severity' ? 'roster' : 'severity'
                  )
                }
                aria-label="Sırala"
                className="ink-btn-secondary px-2.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <ArrowDownUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {sortMode === 'severity' ? 'Kırılma' : 'Okul No'}
              </button>

              {/* Percent vs Points Unit Toggle */}
              <div
                role="group"
                aria-label="Hücre gösterimi"
                className="ink-segment-track inline-flex gap-0.5"
              >
                <button
                  type="button"
                  aria-pressed={cellUnit === 'percent'}
                  onClick={() => setCellUnit('percent')}
                  className={`px-2 py-1 text-xs font-mono-num font-semibold cursor-pointer ${
                    cellUnit === 'percent'
                      ? 'ink-segment-active'
                      : 'ink-segment-idle'
                  }`}
                >
                  %
                </button>
                <button
                  type="button"
                  aria-pressed={cellUnit === 'points'}
                  onClick={() => setCellUnit('points')}
                  className={`px-2 py-1 text-xs font-mono-num font-semibold cursor-pointer ${
                    cellUnit === 'points'
                      ? 'ink-segment-active'
                      : 'ink-segment-idle'
                  }`}
                >
                  Puan
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Focused Criterion Spotlight Strip (appears when teacher clicks a hotspot or column) */}
      {effectiveMatrixView === 'criteria' && focusedHotspot && (
        <div
          role="region"
          aria-label="Seçili ölçüt kırılma özeti"
          className="folio-flat px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-[var(--accent-stamp-soft)] border-[var(--accent-stamp-rule)]"
        >
          <div className="min-w-0 flex flex-wrap items-center gap-2 text-xs">
            <strong className="font-semibold text-[var(--ink-primary)]">
              {formatCriterionTitle(focusedHotspot.criterionTitle)}
            </strong>
            <span className="px-1.5 py-0.5 rounded-[2px] heat-critical font-mono-num font-semibold">
              × {focusedHotspot.criticalCount}
            </span>
            <span className="px-1.5 py-0.5 rounded-[2px] heat-weak font-mono-num font-semibold">
              ▾ {focusedHotspot.weakCount}
            </span>
            <span className="font-mono-num font-semibold text-[var(--accent-carmine)]">
              {focusedHotspot.struggleCount}/{focusedHotspot.scoredCount}
            </span>
            {focusedHotspot.strugglingStudentIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                {focusedHotspot.strugglingStudentIds.slice(0, 6).map((id) => {
                  const stu = students.find((s) => s.id === id);
                  if (!stu) return null;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelectStudent(id)}
                      className="px-1.5 py-0.5 rounded-[2px] bg-[var(--paper-sheet)] border border-[var(--ink-rule)] font-mono-num text-[11px] font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-stamp)] cursor-pointer"
                    >
                      #{stu.studentNumber}
                    </button>
                  );
                })}
                {focusedHotspot.strugglingStudentIds.length > 6 && (
                  <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                    +{focusedHotspot.strugglingStudentIds.length - 6}
                  </span>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => onFocusCriterion(null)}
            aria-label="Temizle"
            className="ink-btn-ghost px-2 py-1 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            Temizle
          </button>
        </div>
      )}

      {/* Inline Student Diagnostic Inspection Sheet */}
      {selectedStudent && selectedHeatmapRow && (
        <aside
          aria-label="Öğrenci kartı"
          data-testid="student-diagnostic-drawer"
          className="folio-sheet p-5 space-y-4 border-[var(--accent-stamp-rule)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[var(--ink-rule)]">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
                <span className="text-[var(--ink-muted)]">
                  #{selectedStudent.studentNumber}
                </span>
                {selectedStudentAnomaly && (
                  <span className="px-1.5 py-0.5 rounded-[3px] bg-[var(--accent-carmine-soft)] border border-[var(--accent-carmine-rule)] font-sans font-semibold text-[var(--accent-carmine)]">
                    {selectedStudentAnomaly.kindLabel}
                  </span>
                )}
                {selectedStudentAnomaly?.sparklinePoints &&
                  selectedStudentAnomaly.sparklinePoints.length >= 2 && (
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {selectedStudentAnomaly.sparklinePoints.slice(-4).join('→')}
                    </span>
                  )}
                {selectedStudentAnomaly?.deltaPoints !== null &&
                  selectedStudentAnomaly?.deltaPoints !== undefined && (
                    <span className="font-bold text-[var(--accent-carmine)]">
                      {selectedStudentAnomaly.deltaPoints > 0
                        ? `+${selectedStudentAnomaly.deltaPoints}p`
                        : `${selectedStudentAnomaly.deltaPoints}p`}
                    </span>
                  )}
              </div>
              <h3 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
                {formatStudentShortName(selectedStudent.fullName)}
              </h3>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={downloading}
                onClick={() => onDownloadStudentPdf(selectedStudent)}
                className="ink-btn-secondary px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Öğrenci PDF
              </button>
              <button
                type="button"
                onClick={() => onSelectStudent(null)}
                aria-label="Öğrenci kartını kapat"
                className="w-8 h-8 ink-btn-ghost inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[var(--ink-secondary)]">
                Kırılan Ölçütler
              </div>
              {brokenCriteriaForSelected.length > 0 ? (
                <div className="divide-y divide-[var(--ink-rule-soft)] border border-[var(--ink-rule)] rounded-[4px]">
                  {brokenCriteriaForSelected.map(({ crit, cell }) => (
                    <div
                      key={crit.criterionId}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-1.5">
                        <span
                          className={`font-mono-num font-bold shrink-0 ${
                            cell.band === 'critical'
                              ? 'text-[var(--accent-carmine)]'
                              : 'text-[var(--accent-ochre)]'
                          }`}
                        >
                          {BAND_GLYPH[cell.band]}
                        </span>
                        <span className="font-medium text-[var(--ink-primary)] truncate">
                          {formatCriterionTitle(crit.criterionTitle)}
                        </span>
                      </div>
                      <div className="shrink-0 flex items-center gap-1.5 font-mono-num">
                        <span className="font-bold text-[var(--ink-primary)]">
                          {cell.earnedPoints}/{cell.maxPoints}
                        </span>
                        <span className="text-[var(--ink-muted)]">
                          %{cell.ratioPct}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--accent-pine)] font-medium">
                  Kırılma yok
                </p>
              )}
            </div>

            <div className="space-y-3">
              {selectedStudentHistory.length >= 2 && (
                <StudentTrajectoryCurve items={selectedStudentHistory} />
              )}

              <div className="folio-inset px-3 py-2.5 text-xs space-y-1">
                <div className="font-semibold text-[var(--ink-secondary)]">
                  Not
                </div>
                {selectedHeatmapRow.note || selectedHeatmapRow.groupNote ? (
                  <>
                    {selectedHeatmapRow.note && (
                      <p className="text-[var(--ink-primary)]">
                        {compactToMaxWords(selectedHeatmapRow.note, 3)}
                      </p>
                    )}
                    {selectedHeatmapRow.groupNote && (
                      <p className="text-[var(--ink-muted)]">
                        {compactToMaxWords(selectedHeatmapRow.groupNote, 3)}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-[var(--accent-ochre)] flex items-center gap-1.5 font-semibold">
                    <FileWarning
                      className="w-3.5 h-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    Not yok
                  </p>
                )}
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* Main Heatmap Surface */}
      <div className="folio-sheet overflow-hidden">
        {/* Legend & Quick Session Export Strip */}
        <div className="px-4 py-2.5 border-b border-[var(--ink-rule)] bg-[var(--paper-recessed)]/60 flex flex-wrap items-center justify-between gap-3 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[var(--ink-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-[2px] heat-critical inline-flex items-center justify-center font-mono-num font-bold text-[10px]">
                ×
              </span>
              Kritik (≤%45)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-[2px] heat-weak inline-flex items-center justify-center font-mono-num font-bold text-[10px]">
                ▾
              </span>
              Sınırda (%46–65)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-[2px] heat-proficient inline-block" />
              Yetkin (%66–84)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-[2px] heat-strong inline-block" />
              Güçlü (≥%85)
            </span>
          </div>

          {effectiveMatrixView === 'criteria' && focusSession && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={downloading}
                onClick={() => onDownloadSessionPdf(focusSession)}
                className="ink-btn-secondary px-2.5 py-1 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                Oturum PDF
              </button>
              <button
                type="button"
                onClick={() => onDownloadSessionCsv(focusSession)}
                className="ink-btn-secondary px-2.5 py-1 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3 h-3" aria-hidden="true" />
                CSV
              </button>
            </div>
          )}
        </div>

        {/* VIEW A: Student × Criterion Heatmap */}
        {effectiveMatrixView === 'criteria' && (
          <div className="overflow-x-auto">
            <div
              className="min-w-[680px] p-3 sm:p-4"
              role="grid"
              aria-label={`${heatmap.sessionTitle} kırılma ısı haritası`}
            >
              {/* Column Header Row */}
              <div
                role="row"
                className="grid items-end gap-1.5 pb-2.5 mb-1.5 border-b border-[var(--ink-rule)]"
                style={{
                  gridTemplateColumns: `minmax(168px, 210px) repeat(${sorted.criteria.length}, minmax(72px, 1fr)) 54px`,
                }}
              >
                <div
                  role="columnheader"
                  className="text-[11px] font-semibold text-[var(--ink-muted)] pl-1 flex items-center gap-1.5"
                >
                  <span>Öğrenci</span>
                  <span className="font-mono-num">
                    {heatmap.evaluatedStudentCount}/{heatmap.totalStudentCount}
                  </span>
                </div>

                {sorted.criteria.map((crit) => {
                  const isFocused = focusedCriterionId === crit.criterionId;
                  return (
                    <div key={crit.criterionId} role="columnheader">
                      <button
                        type="button"
                        onClick={() =>
                          onFocusCriterion(isFocused ? null : crit.criterionId)
                        }
                        aria-pressed={isFocused}
                        className={`w-full text-left px-1.5 py-1 rounded-[3px] transition-colors cursor-pointer ${
                          isFocused
                            ? 'bg-[var(--accent-stamp-soft)]'
                            : 'hover:bg-[var(--paper-hover)]'
                        }`}
                      >
                        <div className="text-[11px] font-semibold text-[var(--ink-primary)] line-clamp-2 leading-snug min-h-[30px]">
                          {formatCriterionTitle(crit.criterionTitle)}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] font-mono-num">
                          <span
                            className={
                              crit.struggleCount > 0
                                ? 'font-bold text-[var(--accent-carmine)]'
                                : 'text-[var(--accent-pine)]'
                            }
                          >
                            {crit.struggleCount > 0
                              ? `${crit.struggleCount}/${crit.scoredCount}`
                              : 'Temiz'}
                          </span>
                          <span className="text-[var(--ink-faint)]">
                            {crit.maxPoints}p
                          </span>
                        </div>
                      </button>
                    </div>
                  );
                })}

                <div
                  role="columnheader"
                  className="text-[11px] font-semibold text-right text-[var(--ink-muted)] pr-1"
                >
                  Puan
                </div>
              </div>

              {/* Student Matrix Rows */}
              <div className="space-y-1">
                {sorted.rows.map((row) => {
                  const isRowSelected = selectedStudentId === row.studentId;
                  const rowScore =
                    row.finalScoreOutOf100 ??
                    (row.scoredCount > 0 ? row.provisionalScoreOutOf100 : null);

                  return (
                    <div
                      key={row.studentId}
                      role="row"
                      className={`grid items-center gap-1.5 py-1 px-1 -mx-1 rounded-[3px] transition-colors ${
                        isRowSelected
                          ? 'bg-[var(--accent-stamp-soft)]'
                          : 'hover:bg-[var(--paper-hover)]/70'
                      }`}
                      style={{
                        gridTemplateColumns: `minmax(168px, 210px) repeat(${sorted.criteria.length}, minmax(72px, 1fr)) 54px`,
                      }}
                    >
                      <div role="rowheader" className="min-w-0 pr-1">
                        <button
                          type="button"
                          onClick={() =>
                            onSelectStudent(isRowSelected ? null : row.studentId)
                          }
                          aria-pressed={isRowSelected}
                          className="w-full text-left flex items-center gap-1.5 min-w-0 cursor-pointer group"
                        >
                          <span className="text-[11px] font-mono-num text-[var(--ink-muted)] w-8 shrink-0">
                            {row.studentNumber}
                          </span>
                          <span className="text-xs font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-stamp)] truncate">
                            {formatStudentShortName(row.fullName)}
                          </span>
                          {!row.hasObservationNote && row.criticalCount > 0 && (
                            <FileWarning
                              className="w-3 h-3 shrink-0 text-[var(--accent-ochre)]"
                              aria-label="Gözlem notu eksik"
                            />
                          )}
                        </button>
                      </div>

                      {sorted.criteria.map((crit) => {
                        const cell = row.cells[crit.criterionId];
                        const isDimmed =
                          focusedCriterionId !== null &&
                          focusedCriterionId !== crit.criterionId;
                        const glyph = BAND_GLYPH[cell.band];
                        const displayValue =
                          cell.band === 'empty'
                            ? '·'
                            : cellUnit === 'percent'
                            ? `${glyph ? `${glyph} ` : ''}${cell.ratioPct}`
                            : `${glyph ? `${glyph} ` : ''}${cell.earnedPoints}/${cell.maxPoints}`;

                        return (
                          <div key={crit.criterionId} role="gridcell">
                            <button
                              type="button"
                              onClick={() => onSelectStudent(row.studentId)}
                              aria-label={`${formatStudentShortName(row.fullName)} ${formatCriterionTitle(crit.criterionTitle)}`}
                              className={`w-full h-9 rounded-[3px] font-mono-num text-xs font-semibold flex items-center justify-center cursor-pointer transition-opacity ${
                                BAND_CLASS[cell.band]
                              } ${isDimmed ? 'opacity-30' : 'opacity-100'}`}
                            >
                              {displayValue}
                            </button>
                          </div>
                        );
                      })}

                      <div
                        role="gridcell"
                        className={`text-right font-mono-num text-xs font-bold pr-1 ${
                          rowScore !== null && rowScore <= 55
                            ? 'text-[var(--accent-carmine)]'
                            : 'text-[var(--ink-primary)]'
                        }`}
                      >
                        {rowScore !== null ? rowScore : '—'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* VIEW B: Cross-Session Student × Session Trajectory Heatmap */}
        {effectiveMatrixView === 'trajectory' && canShowTrajectory && (
          <div className="overflow-x-auto">
            <div
              className="min-w-[600px] p-3 sm:p-4"
              role="grid"
              aria-label="Dönem boyu öğrenci seyir ısı haritası"
            >
              <div
                role="row"
                className="grid items-end gap-1.5 pb-2.5 mb-1.5 border-b border-[var(--ink-rule)]"
                style={{
                  gridTemplateColumns: `minmax(168px, 210px) repeat(${report.trajectorySessions.length}, minmax(94px, 1fr)) 68px`,
                }}
              >
                <div
                  role="columnheader"
                  className="text-[11px] font-semibold text-[var(--ink-muted)] pl-1 inline-flex items-center gap-1"
                >
                  <TrendingDown className="w-3 h-3 text-[var(--accent-stamp)]" aria-hidden="true" />
                  <span>Öğrenci</span>
                </div>
                {report.trajectorySessions.map((ses) => (
                  <div key={ses.id} role="columnheader" className="px-1">
                    <div className="text-[11px] font-semibold text-[var(--ink-primary)] truncate">
                      {formatSessionTitle(ses.title)}
                    </div>
                    <div className="text-[10px] font-mono-num text-[var(--ink-muted)]">
                      {ses.date}
                    </div>
                  </div>
                ))}
                <div
                  role="columnheader"
                  className="text-[11px] font-semibold text-right text-[var(--ink-muted)] pr-1"
                >
                  Net Fark
                </div>
              </div>

              <div className="space-y-1">
                {report.trajectoryRows.map((row) => {
                  const isRowSelected = selectedStudentId === row.studentId;
                  return (
                    <div
                      key={row.studentId}
                      role="row"
                      className={`grid items-center gap-1.5 py-1 px-1 -mx-1 rounded-[3px] transition-colors ${
                        isRowSelected
                          ? 'bg-[var(--accent-stamp-soft)]'
                          : 'hover:bg-[var(--paper-hover)]/70'
                      }`}
                      style={{
                        gridTemplateColumns: `minmax(168px, 210px) repeat(${report.trajectorySessions.length}, minmax(94px, 1fr)) 68px`,
                      }}
                    >
                      <div role="rowheader" className="min-w-0 pr-1">
                        <button
                          type="button"
                          onClick={() =>
                            onSelectStudent(isRowSelected ? null : row.studentId)
                          }
                          aria-pressed={isRowSelected}
                          className="w-full text-left flex items-center gap-1.5 min-w-0 cursor-pointer group"
                        >
                          <span className="text-[11px] font-mono-num text-[var(--ink-muted)] w-8 shrink-0">
                            {row.studentNumber}
                          </span>
                          <span className="text-xs font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-stamp)] truncate">
                            {formatStudentShortName(row.fullName)}
                          </span>
                        </button>
                      </div>

                      {row.cells.map((cell) => {
                        const isSlip =
                          cell.deltaFromPrevious !== null &&
                          cell.deltaFromPrevious <= -6;
                        return (
                          <div key={cell.sessionId} role="gridcell">
                            <button
                              type="button"
                              onClick={() => onSelectStudent(row.studentId)}
                              className={`w-full h-9 rounded-[3px] px-2 font-mono-num text-xs font-semibold flex items-center justify-between cursor-pointer ${
                                BAND_CLASS[cell.band]
                              }`}
                            >
                              <span>
                                {cell.scoreOutOf100 !== null
                                  ? cell.scoreOutOf100
                                  : '·'}
                              </span>
                              {cell.deltaFromPrevious !== null && (
                                <span
                                  className={`text-[10px] ${
                                    isSlip
                                      ? cell.band === 'critical'
                                        ? 'text-[#FAF6EE]'
                                        : 'text-[var(--accent-carmine)] font-bold'
                                      : 'opacity-75'
                                  }`}
                                >
                                  {cell.deltaFromPrevious > 0
                                    ? `+${cell.deltaFromPrevious}`
                                    : cell.deltaFromPrevious}
                                </span>
                              )}
                            </button>
                          </div>
                        );
                      })}

                      <div
                        role="gridcell"
                        className={`text-right font-mono-num text-xs font-bold pr-1 ${
                          row.netDelta !== null && row.netDelta < 0
                            ? 'text-[var(--accent-carmine)]'
                            : row.netDelta !== null && row.netDelta > 0
                            ? 'text-[var(--accent-pine)]'
                            : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {row.netDelta === null
                          ? '—'
                          : `${row.netDelta > 0 ? '+' : ''}${row.netDelta}p`}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

    </section>
  );
};
