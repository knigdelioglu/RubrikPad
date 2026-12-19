import React, { useState, useEffect } from 'react';
import {
  FileDown,
  Printer,
  X,
  Calendar,
  BookOpen,
  Eye,
  SlidersHorizontal,
  Check,
} from 'lucide-react';
import type {
  Classroom,
  Student,
  Rubric,
  EvaluationSession,
  InstitutionSettings,
} from '../types.ts';
import {
  getCriterionEarnedPoints,
  getCriterionSection,
  getStudentEvaluationBreakdown,
  getStudentProgressHistory,
  isScoreAssigned,
  isDualBookSpeakingRubric,
} from '../domain/index.ts';
import {
  resolvePdfColumnOptions,
  type PdfColumnOptions,
  type PdfColumnPreset,
  type DualReportMode,
} from '../utils/pdfGenerator.ts';
import { loadInstitutionSettings } from '../storage/preferences.ts';
import {
  compactToMaxWords,
  formatCompactError,
  formatCriterionTitle,
  formatRubricTitle,
  formatSessionTitle,
  formatStudentShortName,
  formatSubjectLabel,
} from '../utils/compactUiText.ts';

type StudentProgressItem = ReturnType<typeof getStudentProgressHistory>[number];

export type ReportPreviewMode =
  | 'student_portfolio'
  | 'session_table'
  | 'classroom_overview';

interface ReportPreviewModalProps {
  isOpen: boolean;
  downloadError?: string | null;
  isDownloading?: boolean;
  previewMode: ReportPreviewMode;
  onChangePreviewMode: (mode: ReportPreviewMode) => void;
  onClose: () => void;
  onConfirmDownloadPdf: (
    mode: ReportPreviewMode,
    columnOptions: PdfColumnOptions
  ) => void;
  activeClassroom?: Classroom;
  activeStudent?: Student;
  studentHistory: StudentProgressItem[];
  studentSummaryMetrics: {
    avgScore: number;
    delta: number;
    latestScore: number;
    count: number;
  };
  activeReportSession?: EvaluationSession;
  activeReportRubric?: Rubric | null;
  classStudents: Student[];
  rubrics: Rubric[];
  reportDateFormatted: string;
  selectedAcademicTermLabel?: string;
  institutionSettings?: InstitutionSettings;
  initialDualReportMode?: DualReportMode;
  onChangeDualReportMode?: (mode: DualReportMode) => void;
}

const PRESET_DEFINITIONS: {
  id: PdfColumnPreset;
  label: string;
}[] = [
  { id: 'names_only', label: 'İsim' },
  { id: 'with_scores', label: 'Puan' },
  { id: 'with_notes', label: 'Not' },
];

export const ReportPreviewModal: React.FC<ReportPreviewModalProps> = ({
  isOpen,
  downloadError,
  isDownloading,
  previewMode,
  onChangePreviewMode,
  onClose,
  onConfirmDownloadPdf,
  activeClassroom,
  activeStudent,
  studentHistory,
  studentSummaryMetrics,
  activeReportSession,
  activeReportRubric,
  classStudents,
  rubrics,
  reportDateFormatted,
  selectedAcademicTermLabel = 'Tümü',
  institutionSettings,
  initialDualReportMode = 'both',
  onChangeDualReportMode,
}) => {
  const [columnOptions, setColumnOptions] = useState<PdfColumnOptions>({
    preset: 'with_scores',
    showCriterionScores: true,
    showFinalScoreAndLevel: true,
    showObservationNotes: false,
    showSignatures: true,
    dualReportMode: initialDualReportMode,
  });

  useEffect(() => {
    setColumnOptions((prev) => ({
      ...prev,
      dualReportMode: initialDualReportMode,
    }));
  }, [initialDualReportMode]);

  useEffect(() => {
    if (isOpen) setColumnOptions((prev) => ({ ...prev, preset: 'with_scores', showCriterionScores: true, showFinalScoreAndLevel: true, showObservationNotes: false }));
  }, [isOpen]);

  if (!isOpen) return null;

  const effectiveInstitution = institutionSettings || loadInstitutionSettings();
  const colOpts = resolvePdfColumnOptions({
    ...columnOptions,
    schoolName: effectiveInstitution.schoolName,
    teacherName: effectiveInstitution.teacherName,
    principalName: effectiveInstitution.principalName,
  });

  const handleSelectPreset = (preset: PdfColumnPreset) => {
    const resolved = resolvePdfColumnOptions({
      preset,
      showSignatures: colOpts.showSignatures,
      dualReportMode: colOpts.dualReportMode,
    });
    setColumnOptions(resolved);
  };

  const handleToggleColumn = (
    key:
      | 'showCriterionScores'
      | 'showFinalScoreAndLevel'
      | 'showObservationNotes'
      | 'showSignatures'
  ) => {
    const next = {
      ...colOpts,
      [key]: !colOpts[key],
    };
    let nextPreset: PdfColumnPreset = next.preset;
    if (
      !next.showCriterionScores &&
      !next.showFinalScoreAndLevel &&
      !next.showObservationNotes
    ) {
      nextPreset = 'names_only';
    } else if (next.showObservationNotes) {
      nextPreset = 'with_notes';
    } else {
      nextPreset = 'with_scores';
    }
    setColumnOptions({
      ...next,
      preset: nextPreset,
    });
  };

  const canPreviewStudent = Boolean(activeStudent);
  const canPreviewSession = Boolean(activeReportSession && activeReportRubric);

  const effectiveMode: ReportPreviewMode =
    previewMode === 'student_portfolio' && !canPreviewStudent
      ? canPreviewSession
        ? 'session_table'
        : 'classroom_overview'
      : previewMode === 'session_table' && !canPreviewSession
      ? canPreviewStudent
        ? 'student_portfolio'
        : 'classroom_overview'
      : previewMode;

  const activePresetMeta =
    PRESET_DEFINITIONS.find((p) => p.id === colOpts.preset) ||
    PRESET_DEFINITIONS[2];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rapor Önizleme"
      className="fixed inset-0 z-50 bg-[#151310]/70 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6"
    >
      <div className="folio-modal bg-[var(--paper-canvas)] max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="no-print bg-[var(--paper-sheet)] border-b border-[var(--ink-rule)] px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-[var(--accent-stamp)]" />
            <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
              Önizleme
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="ink-segment-track inline-flex gap-0.5">
              {canPreviewSession && (
                <button
                  type="button"
                  onClick={() => onChangePreviewMode('session_table')}
                  className={`px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                    effectiveMode === 'session_table'
                      ? 'ink-segment-active'
                      : 'ink-segment-idle'
                  }`}
                >
                  Oturum
                </button>
              )}
              <button
                type="button"
                onClick={() => onChangePreviewMode('classroom_overview')}
                className={`px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                  effectiveMode === 'classroom_overview'
                    ? 'ink-segment-active'
                    : 'ink-segment-idle'
                }`}
              >
                Sınıf
              </button>
              {canPreviewStudent && (
                <button
                  type="button"
                  onClick={() => onChangePreviewMode('student_portfolio')}
                  className={`px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                    effectiveMode === 'student_portfolio'
                      ? 'ink-segment-active'
                      : 'ink-segment-idle'
                  }`}
                >
                  Öğrenci
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              className="ink-btn-ghost p-1.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Column & Content Settings Panel */}
        <div
          aria-label="Sütunlar"
          className="no-print bg-[var(--paper-recessed)] border-b border-[var(--ink-rule)] px-5 py-2.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent-stamp)]" />
            <div
              role="group"
              aria-label="Şablon"
              className="ink-segment-track bg-[var(--paper-sheet)] inline-flex gap-0.5"
            >
              {PRESET_DEFINITIONS.map((preset) => {
                const isActive = colOpts.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    aria-pressed={isActive}
                    className={`px-2.5 py-1 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                      isActive ? 'ink-segment-active' : 'ink-segment-idle'
                    }`}
                  >
                    {isActive && <Check className="w-3 h-3 shrink-0" />}
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={colOpts.showCriterionScores}
                onChange={() => handleToggleColumn('showCriterionScores')}
                className="accent-[var(--accent-stamp)] cursor-pointer"
              />
              <span>Ölçüt</span>
            </label>

            <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={colOpts.showFinalScoreAndLevel}
                onChange={() => handleToggleColumn('showFinalScoreAndLevel')}
                className="accent-[var(--accent-stamp)] cursor-pointer"
              />
              <span>Puan</span>
            </label>

            <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={colOpts.showObservationNotes}
                onChange={() => handleToggleColumn('showObservationNotes')}
                className="accent-[var(--accent-stamp)] cursor-pointer"
              />
              <span>Not</span>
            </label>

            <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={colOpts.showSignatures}
                onChange={() => handleToggleColumn('showSignatures')}
                className="accent-[var(--accent-stamp)] cursor-pointer"
              />
              <span>İmza</span>
            </label>
          </div>
        </div>

        {/* Scrollable A4 Report Preview Canvas (Archival Cotton Paper Sheet) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-4xl mx-auto pdf-report-sheet p-6 sm:p-8 space-y-6">
            {/* MODE 1: STUDENT PORTFOLIO */}
            {effectiveMode === 'student_portfolio' && activeStudent && (
              <>
                <div className="pdf-report-banner rounded-[4px] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="space-y-1.5">
                    {colOpts.schoolName && (
                      <div
                        data-testid="preview-school-name-header"
                        className="text-xs font-mono-num font-semibold uppercase tracking-[0.14em] text-[#E2A94B]"
                      >
                        {compactToMaxWords(colOpts.schoolName, 3)}
                      </div>
                    )}
                    <div className="flex items-center gap-2 text-[11px] font-mono-num font-semibold uppercase tracking-[0.12em] text-[#DF5E46]">
                      <span>Öğrenci Raporu</span>
                      <span className="text-[#FAF6EE]/60">{activePresetMeta.label}</span>
                    </div>
                    <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#FAF6EE]">
                      {formatStudentShortName(activeStudent.fullName)}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#E9E1D2] pt-0.5">
                      <span className="font-mono-num font-semibold bg-[#FAF6EE]/12 border border-[#FAF6EE]/20 px-2 py-0.5 rounded-[3px]">
                        #{activeStudent.studentNumber}
                      </span>
                      {activeClassroom?.name && (
                        <span>{activeClassroom.name}</span>
                      )}
                      {activeClassroom?.subject && (
                        <span>{formatSubjectLabel(activeClassroom.subject)}</span>
                      )}
                      <span>{compactToMaxWords(selectedAcademicTermLabel, 2)}</span>
                      <span className="font-mono-num">{reportDateFormatted}</span>
                    </div>
                  </div>
                </div>

                {colOpts.showFinalScoreAndLevel ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pdf-report-card">
                    <div className="p-3.5 rounded-[4px] bg-[#F3EDE2] border border-[#1A1714]/15">
                      <div className="text-xs font-medium text-[#4D463D]">
                        Oturum
                      </div>
                      <div className="font-mono-num text-2xl font-semibold text-[#1A1714] mt-1">
                        {studentSummaryMetrics.count}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-[4px] bg-[#F3EDE2] border border-[#1A1714]/15">
                      <div className="text-xs font-medium text-[#4D463D]">
                        Ortalama
                      </div>
                      <div className="font-mono-num text-2xl font-semibold text-[#1A1714] mt-1">
                        {studentSummaryMetrics.avgScore}/100
                      </div>
                    </div>
                    <div className="p-3.5 rounded-[4px] bg-[#1A1714] text-[#FAF6EE] border border-[#1A1714]">
                      <div className="text-xs text-[#E9E1D2] font-semibold">
                        Son Puan
                      </div>
                      <div className="font-mono-num text-2xl font-semibold text-[#FAF6EE] mt-1">
                        {studentSummaryMetrics.latestScore}/100
                      </div>
                    </div>
                    <div className="p-3.5 rounded-[4px] bg-[#F3EDE2] border border-[#1A1714]/15">
                      <div className="text-xs font-medium text-[#4D463D]">
                        Fark
                      </div>
                      <div
                        className={`font-mono-num text-2xl font-semibold mt-1 ${
                          studentSummaryMetrics.delta >= 0
                            ? 'text-[#245B43]'
                            : 'text-[#B53924]'
                        }`}
                      >
                        {studentSummaryMetrics.delta > 0
                          ? `+${studentSummaryMetrics.delta}p`
                          : `${studentSummaryMetrics.delta}p`}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-[4px] bg-[#F3EDE2] border border-[#1A1714]/15 flex items-center justify-between text-xs text-[#4D463D]">
                    <strong className="text-[#1A1714]">{activePresetMeta.label}</strong>
                    <span className="font-mono-num font-semibold text-[#1A1714]">
                      {studentSummaryMetrics.count} oturum
                    </span>
                  </div>
                )}

                {studentHistory.length > 0 ? (
                  <div className="space-y-4">
                    {studentHistory.map((item) => (
                      <div
                        key={item.sessionId}
                        className="pdf-report-card p-4 rounded-[4px] border border-[#1A1714]/15 bg-[#FAF6EE] space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2.5 border-b border-[#1A1714]/15">
                          <div>
                            <div className="flex items-center gap-2 text-xs text-[#766D61]">
                              <Calendar className="w-3.5 h-3.5 text-[#B53924]" />
                              <span className="font-mono-num">{item.date}</span>
                              <span className="font-semibold text-[#4D463D]">
                                {formatRubricTitle(item.rubricTitle)}
                              </span>
                            </div>
                            <h4 className="font-display text-base font-semibold text-[#1A1714] mt-0.5">
                              {formatSessionTitle(item.sessionTitle)}
                            </h4>
                          </div>

                          {colOpts.showFinalScoreAndLevel && (
                            <div className="flex flex-wrap items-center gap-2">
                              {item.isDualEvaluation ? (
                                <>
                                  <span className="font-mono-num text-xs font-semibold px-2.5 py-1 rounded-[3px] bg-[#1A1714] text-[#FAF6EE]">
                                    Kitap {item.bookPresentationScoreOutOf100 ?? item.scoreOutOf100}/100
                                  </span>
                                  {item.speakingExamScoreOutOf100 !== null && (
                                    <span className="font-mono-num text-xs font-semibold px-2.5 py-1 rounded-[3px] bg-[#245B43] text-[#FAF6EE]">
                                      Konuşma {item.speakingExamScoreOutOf100}/100
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span className="font-mono-num text-sm font-semibold px-3 py-1 rounded-[3px] bg-[#1A1714] text-[#FAF6EE]">
                                  {item.scoreOutOf100}/100
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {colOpts.showCriterionScores && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {item.criterionBreakdown.map((cb) => (
                              <div
                                key={cb.criterionTitle}
                                className="p-2.5 rounded-[3px] bg-[#F3EDE2] border border-[#1A1714]/15 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-[#1A1714] truncate">
                                    {formatCriterionTitle(cb.criterionTitle)}
                                  </span>
                                  <div className="flex items-center gap-1.5 font-mono-num text-xs font-semibold shrink-0">
                                    <span className="text-[#B53924]">
                                      {cb.selectedPoints}/{cb.maxPoints}
                                    </span>
                                    <span className="text-[#766D61]">
                                      %{cb.scorePercent}
                                    </span>
                                  </div>
                                </div>
                                <div className="w-full h-1.5 bg-[#E9E1D2] rounded-[1px] overflow-hidden">
                                  <div
                                    className="h-full bg-[#B53924] rounded-[1px]"
                                    style={{
                                      width: `${Math.min(
                                        100,
                                        Math.max(0, cb.scorePercent)
                                      )}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {colOpts.showObservationNotes && (
                          <div className="text-xs text-[#4D463D] bg-[#F3EDE2] border border-[#1A1714]/20 rounded-[3px] p-2.5 flex items-center gap-2">
                            <span className="font-semibold text-[#1A1714]">Not</span>
                            <span>
                              {compactToMaxWords(item.note || item.groupNote, 3) || 'Not yok'}
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 text-center text-xs text-[#766D61] border border-dashed border-[#1A1714]/25 rounded-[4px]">
                    Kayıt yok
                  </div>
                )}
              </>
            )}

            {/* MODE 2: SESSION EVALUATION TABLE */}
            {effectiveMode === 'session_table' &&
              activeReportSession &&
              activeReportRubric && (
                <>
                  {isDualBookSpeakingRubric(activeReportRubric) && (
                    <div
                      data-testid="preview-dual-report-switcher"
                      className="no-print flex justify-end"
                    >
                      <div className="inline-flex rounded-[4px] bg-[#E9E1D2] border border-[#1A1714]/15 p-0.5 gap-0.5">
                        {(
                          [
                            { id: 'both', label: 'İkili' },
                            { id: 'book', label: 'Kitap' },
                            { id: 'speaking', label: 'Konuşma' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`preview-dual-mode-${opt.id}`}
                            onClick={() => {
                              setColumnOptions((prev) => ({
                                ...prev,
                                dualReportMode: opt.id,
                              }));
                              onChangeDualReportMode?.(opt.id);
                            }}
                            className={`px-2.5 py-1 rounded-[3px] text-xs font-semibold cursor-pointer transition-colors ${
                              colOpts.dualReportMode === opt.id
                                ? 'bg-[#1A1714] text-[#FAF6EE]'
                                : 'text-[#4D463D] hover:text-[#1A1714]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {(!isDualBookSpeakingRubric(activeReportRubric) ||
                    colOpts.dualReportMode === 'both' ||
                    colOpts.dualReportMode === 'book') && (
                    <div
                      data-testid="preview-book-report-section"
                      className="space-y-4"
                    >
                      <div className="pdf-report-banner rounded-[4px] p-5 space-y-1.5">
                        {colOpts.schoolName && (
                          <div
                            data-testid="preview-school-name-header"
                            className="text-xs font-mono-num font-semibold uppercase tracking-[0.14em] text-[#E2A94B]"
                          >
                            {compactToMaxWords(colOpts.schoolName, 3)}
                          </div>
                        )}
                        <div className="flex items-center gap-2 text-[11px] font-mono-num font-semibold uppercase tracking-[0.12em] text-[#DF5E46]">
                          <span>
                            {isDualBookSpeakingRubric(activeReportRubric)
                              ? 'Kitap Sunumu'
                              : 'Oturum Çizelgesi'}
                          </span>
                          <span className="text-[#FAF6EE]/60">{activePresetMeta.label}</span>
                        </div>
                        <div className="flex flex-wrap items-baseline gap-2">
                          {activeClassroom?.name && (
                            <span className="font-mono-num text-sm font-bold text-[#E2A94B]">
                              {activeClassroom.name}
                            </span>
                          )}
                          <h3 className="font-display text-xl font-semibold text-[#FAF6EE]">
                            {formatSessionTitle(activeReportSession.title)}
                          </h3>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-[#E9E1D2]">
                          <strong>{formatRubricTitle(activeReportRubric.title)}</strong>
                          <span className="font-mono-num">
                            {activeReportSession.date}
                          </span>
                          {isDualBookSpeakingRubric(activeReportRubric) && (
                            <span className="font-mono-num text-[#E2A94B]">
                              70+30
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="border border-[#1A1714]/20 rounded-[4px] overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-[#EFE8DA] border-b border-[#1A1714]/25 text-xs font-semibold text-[#1A1714]">
                              <th className="py-2.5 px-3 w-14">No</th>
                              <th className="py-2.5 px-3 w-44">Öğrenci</th>
                              {colOpts.showCriterionScores &&
                                activeReportRubric.criteria.map((c) => (
                                  <th
                                    key={c.id}
                                    className="py-2.5 px-2 text-center"
                                  >
                                    <div>{formatCriterionTitle(c.title)}</div>
                                    <div className="font-mono-num text-[10px] font-normal text-[#766D61]">
                                      {c.maxPoints ?? c.weight}P
                                    </div>
                                  </th>
                                ))}
                              {colOpts.showFinalScoreAndLevel && (
                                <>
                                  {isDualBookSpeakingRubric(
                                    activeReportRubric
                                  ) ? (
                                    <>
                                      <th className="py-2.5 px-2 text-center w-24">
                                        İçerik 70
                                      </th>
                                      <th className="py-2.5 px-2 text-center w-24">
                                        Sunum %30
                                      </th>
                                      <th className="py-2.5 px-2 text-center w-24">
                                        Kitap 100
                                      </th>
                                    </>
                                  ) : (
                                    <th className="py-2.5 px-2 text-center w-24">
                                      Kesin 100
                                    </th>
                                  )}
                                </>
                              )}
                              {colOpts.showObservationNotes && (
                                <th className="py-2.5 px-3">Not</th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#1A1714]/15 text-xs">
                            {classStudents.map((stu) => {
                              const ev =
                                activeReportSession.evaluations[stu.id];
                              const { effectiveCalc, activeSource } =
                                getStudentEvaluationBreakdown(
                                  activeReportRubric,
                                  ev
                                );
                              const isDual = isDualBookSpeakingRubric(
                                activeReportRubric
                              );
                              const dual = effectiveCalc.dualResult;
                              const activeScores =
                                activeSource === 'group'
                                  ? ev?.groupCriterionScores || {}
                                  : ev?.criterionScores || {};
                              const activeDirect =
                                activeSource === 'group'
                                  ? ev?.groupDirectScores || {}
                                  : ev?.directCriterionScores || {};
                              const combinedNote = [
                                ev?.note,
                                ev?.groupNote
                                  ? `[Grup]: ${ev.groupNote}`
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' | ');

                              return (
                                <tr key={stu.id}>
                                  <td className="py-2 px-3 font-mono-num font-semibold text-[#4D463D]">
                                    {stu.studentNumber}
                                  </td>
                                  <td className="py-2 px-3 font-semibold text-[#1A1714]">
                                    {formatStudentShortName(stu.fullName)}
                                  </td>
                                  {colOpts.showCriterionScores &&
                                    activeReportRubric.criteria.map((c) => {
                                      const directVal = activeDirect[c.id];
                                      const pts = activeScores[c.id];
                                      const earnedPts =
                                        getCriterionEarnedPoints(
                                          c,
                                          pts,
                                          directVal
                                        );
                                      return (
                                        <td
                                          key={c.id}
                                          className="py-2 px-2 text-center font-mono-num font-semibold text-[#1A1714]"
                                        >
                                          {earnedPts !== null
                                            ? earnedPts
                                            : '—'}
                                        </td>
                                      );
                                    })}
                                  {colOpts.showFinalScoreAndLevel && (
                                    <>
                                      {isDual && dual ? (
                                        <>
                                          <td className="py-2 px-2 text-center font-mono-num font-semibold text-[#4D463D]">
                                            {dual.completedContentCount > 0
                                              ? `${dual.contentScoreOutOf70}/70`
                                              : '—'}
                                          </td>
                                          <td className="py-2 px-2 text-center font-mono-num font-semibold text-[#4D463D]">
                                            {dual.completedSpeakingCount > 0
                                              ? `${dual.speakingContributionOutOf30}/30`
                                              : '—'}
                                          </td>
                                          <td className="py-2 px-2 text-center font-mono-num font-bold text-[#1A1714]">
                                            {dual.isBookPresentationComplete &&
                                            dual.finalBookPresentationScoreOutOf100 !==
                                              null
                                              ? dual.finalBookPresentationScoreOutOf100
                                              : '—'}
                                          </td>
                                        </>
                                      ) : (
                                        <td className="py-2 px-2 text-center font-mono-num font-bold text-[#1A1714]">
                                          {effectiveCalc.isComplete &&
                                          effectiveCalc.finalScoreOutOf100 !==
                                            null
                                            ? effectiveCalc.finalScoreOutOf100
                                            : '—'}
                                        </td>
                                      )}
                                    </>
                                  )}
                                  {colOpts.showObservationNotes && (
                                    <td className="py-2 px-3 text-[#4D463D]">
                                      {compactToMaxWords(combinedNote, 3) || '—'}
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* DEDICATED SPEAKING EXAM REPORT TABLE (100 PUAN) */}
                  {isDualBookSpeakingRubric(activeReportRubric) &&
                    (colOpts.dualReportMode === 'both' ||
                      colOpts.dualReportMode === 'speaking') && (
                      <div
                        data-testid="preview-speaking-report-section"
                        className="space-y-4 pt-2"
                      >
                        <div className="bg-[#1D3F30] border-b-[3px] border-[#5CB68D] text-[#FAF6EE] rounded-[4px] p-5 space-y-1.5">
                          {colOpts.schoolName && (
                            <div className="text-xs font-mono-num font-semibold uppercase tracking-[0.14em] text-[#E2A94B]">
                              {compactToMaxWords(colOpts.schoolName, 3)}
                            </div>
                          )}
                          <div className="flex items-center gap-2 text-[11px] font-mono-num font-semibold uppercase tracking-[0.12em] text-[#A9DFC4]">
                            <span>Konuşma Sınavı</span>
                            <span className="text-[#FAF6EE]/60">{activePresetMeta.label}</span>
                          </div>
                          <div className="flex flex-wrap items-baseline gap-2">
                            {activeClassroom?.name && (
                              <span className="font-mono-num text-sm font-bold text-[#A9DFC4]">
                                {activeClassroom.name}
                              </span>
                            )}
                            <h3 className="font-display text-xl font-semibold text-[#FAF6EE]">
                              {formatSessionTitle(activeReportSession.title)}
                            </h3>
                          </div>
                          <div className="flex items-center gap-3 text-xs text-[#D5EFE2] font-mono-num">
                            <span>6 Ölçüt</span>
                            <span>100 Puan</span>
                            <span>{activeReportSession.date}</span>
                          </div>
                        </div>

                        <div className="border border-[#245B43]/30 rounded-[4px] overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-[#245B43]/10 border-b border-[#245B43]/25 text-xs font-semibold text-[#1D3F30]">
                                <th className="py-2.5 px-3 w-14">No</th>
                                <th className="py-2.5 px-3 w-44">Öğrenci</th>
                                {colOpts.showCriterionScores &&
                                  activeReportRubric.criteria
                                    .filter(
                                      (c, idx) =>
                                        getCriterionSection(
                                          c,
                                          idx,
                                          activeReportRubric
                                        ) === 'speaking'
                                    )
                                    .map((c) => (
                                      <th
                                        key={c.id}
                                        className="py-2.5 px-2 text-center"
                                      >
                                        <div>{formatCriterionTitle(c.title)}</div>
                                        <div className="font-mono-num text-[10px] font-normal text-[#245B43]">
                                          {c.maxPoints ?? c.weight}P
                                        </div>
                                      </th>
                                    ))}
                                {colOpts.showFinalScoreAndLevel && (
                                  <th className="py-2.5 px-2 text-center w-28">
                                    Konuşma 100
                                  </th>
                                )}
                                {colOpts.showObservationNotes && (
                                  <th className="py-2.5 px-3">Not</th>
                                )}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#1A1714]/15 text-xs">
                              {classStudents.map((stu) => {
                                const ev =
                                  activeReportSession.evaluations[stu.id];
                                const { effectiveCalc, activeSource } =
                                  getStudentEvaluationBreakdown(
                                    activeReportRubric,
                                    ev
                                  );
                                const dual = effectiveCalc.dualResult;
                                const activeScores =
                                  activeSource === 'group'
                                    ? ev?.groupCriterionScores || {}
                                    : ev?.criterionScores || {};
                                const activeDirect =
                                  activeSource === 'group'
                                    ? ev?.groupDirectScores || {}
                                    : ev?.directCriterionScores || {};
                                const combinedNote = [
                                  ev?.note,
                                  ev?.groupNote
                                    ? `[Grup]: ${ev.groupNote}`
                                    : '',
                                ]
                                  .filter(Boolean)
                                  .join(' | ');
                                const speakingCriteria =
                                  activeReportRubric.criteria.filter(
                                    (c, idx) =>
                                      getCriterionSection(
                                        c,
                                        idx,
                                        activeReportRubric
                                      ) === 'speaking'
                                  );

                                return (
                                  <tr key={stu.id}>
                                    <td className="py-2 px-3 font-mono-num font-semibold text-[#4D463D]">
                                      {stu.studentNumber}
                                    </td>
                                    <td className="py-2 px-3 font-semibold text-[#1A1714]">
                                      {formatStudentShortName(stu.fullName)}
                                    </td>
                                    {colOpts.showCriterionScores &&
                                      speakingCriteria.map((c) => {
                                        const earnedPts =
                                          getCriterionEarnedPoints(
                                            c,
                                            activeScores[c.id],
                                            activeDirect[c.id]
                                          );
                                        return (
                                          <td
                                            key={c.id}
                                            className="py-2 px-2 text-center font-mono-num font-semibold text-[#1A1714]"
                                          >
                                            {earnedPts !== null
                                              ? earnedPts
                                              : '—'}
                                          </td>
                                        );
                                      })}
                                    {colOpts.showFinalScoreAndLevel && (
                                      <td className="py-2 px-2 text-center font-mono-num font-bold text-[#245B43]">
                                        {dual &&
                                        dual.isSpeakingComplete &&
                                        dual.finalSpeakingScoreOutOf100 !== null
                                          ? dual.finalSpeakingScoreOutOf100
                                          : '—'}
                                      </td>
                                    )}
                                    {colOpts.showObservationNotes && (
                                      <td className="py-2 px-3 text-[#4D463D]">
                                        {compactToMaxWords(combinedNote, 3) || '—'}
                                      </td>
                                    )}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                </>
              )}

            {/* MODE 3: CLASSROOM & RUBRIC OVERVIEW */}
            {effectiveMode === 'classroom_overview' && (
              <>
                <div className="pdf-report-banner rounded-[4px] p-5 space-y-1.5">
                  {colOpts.schoolName && (
                    <div
                      data-testid="preview-school-name-header"
                      className="text-xs font-mono-num font-semibold uppercase tracking-[0.14em] text-[#E2A94B]"
                    >
                      {compactToMaxWords(colOpts.schoolName, 3)}
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-[11px] font-mono-num font-semibold uppercase tracking-[0.12em] text-[#DF5E46]">
                    <span>Sınıf Raporu</span>
                    <span className="text-[#FAF6EE]/60">{activePresetMeta.label}</span>
                  </div>
                  <h3 className="font-display text-xl font-semibold text-[#FAF6EE]">
                    {activeClassroom
                      ? `${activeClassroom.name} ${formatSubjectLabel(activeClassroom.subject)}`
                      : 'Sınıf Özeti'}
                  </h3>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#E9E1D2]">
                    <strong>{compactToMaxWords(selectedAcademicTermLabel, 2)}</strong>
                    <span className="font-mono-num">{reportDateFormatted}</span>
                    <span className="font-mono-num">{rubrics.length} rubrik</span>
                  </div>
                </div>

                {classStudents.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-display text-base font-semibold text-[#1A1714] flex items-center gap-2">
                      <span>Öğrenciler</span>
                      <span className="font-mono-num text-xs text-[#766D61]">
                        {classStudents.length}
                      </span>
                    </h4>
                    <div className="border border-[#1A1714]/20 rounded-[4px] overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#EFE8DA] border-b border-[#1A1714]/25 font-semibold text-[#1A1714]">
                            <th className="py-2 px-3 w-16">No</th>
                            <th className="py-2 px-3">Öğrenci</th>
                            {colOpts.showFinalScoreAndLevel && (
                              <th className="py-2 px-3 text-center w-28">
                                Puan
                              </th>
                            )}
                            {colOpts.showObservationNotes && (
                              <th className="py-2 px-3">Not</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1A1714]/15">
                          {classStudents.map((stu) => (
                            <tr key={stu.id}>
                              <td className="py-2 px-3 font-mono-num font-semibold text-[#4D463D]">
                                {stu.studentNumber}
                              </td>
                              <td className="py-2 px-3 font-semibold text-[#1A1714]">
                                {formatStudentShortName(stu.fullName)}
                              </td>
                              {colOpts.showFinalScoreAndLevel && (
                                <td className="py-2 px-3 text-center font-mono-num font-semibold text-[#1A1714]">
                                  —
                                </td>
                              )}
                              {colOpts.showObservationNotes && (
                                <td className="py-2 px-3 text-[#4D463D]">—</td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-display text-base font-semibold text-[#1A1714] flex items-center gap-1.5">
                      <BookOpen className="w-4 h-4 text-[#B53924]" />
                      <span>Rubrikler</span>
                      <span className="font-mono-num text-xs text-[#766D61]">
                        {rubrics.length}
                      </span>
                    </h4>
                    {colOpts.showFinalScoreAndLevel && (
                      <span className="text-xs font-mono-num font-semibold text-[#4D463D]">
                        100 Puan
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {rubrics.map((rub, idx) => (
                      <div
                        key={rub.id}
                        className="pdf-report-card p-3.5 rounded-[4px] border border-[#1A1714]/15 bg-[#F3EDE2] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1A1714] min-w-0">
                            <span className="font-mono-num text-[#766D61]">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span className="truncate">
                              {formatRubricTitle(rub.title)}
                            </span>
                          </div>
                          {colOpts.showFinalScoreAndLevel && (
                            <span className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded-[3px] bg-[#1A1714] text-[#FAF6EE] shrink-0">
                              100 P
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#4D463D]">
                          <span>{rub.gradeLevel || '11. Sınıf'}</span>
                          <span>{formatSubjectLabel(rub.subject)}</span>
                          <span className="font-mono-num">{rub.criteria.length} ölçüt</span>
                        </div>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {rub.criteria.map((c) => (
                            <span
                              key={c.id}
                              className="inline-flex items-center gap-1 text-[11px] bg-[#FAF6EE] border border-[#1A1714]/15 rounded-[3px] px-2 py-0.5 text-[#4D463D]"
                            >
                              <span>{formatCriterionTitle(c.title)}</span>
                              {colOpts.showCriterionScores && (
                                <strong className="font-mono-num text-[#1A1714]">
                                  {c.maxPoints ?? c.weight}P
                                </strong>
                              )}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* Official Signature Block inside Preview Sheet */}
            {colOpts.showSignatures && (
              <div
                data-testid="preview-signature-grid"
                className="pdf-signature-grid grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-[#1A1714]/20 text-xs text-[#4D463D]"
              >
                <div className="pdf-signature-box">
                  <div className="font-semibold text-[#1A1714]">Ders Öğretmeni</div>
                  {colOpts.teacherName ? (
                    <>
                      <div
                        data-testid="preview-signature-teacher-name"
                        className="font-semibold text-[#1A1714] mt-0.5"
                      >
                        {compactToMaxWords(colOpts.teacherName, 3)}
                      </div>
                      <div className="text-[#766D61] mt-0.5">İmza</div>
                    </>
                  ) : (
                    <div className="text-[#766D61] mt-0.5">İmza</div>
                  )}
                </div>
                <div className="pdf-signature-box">
                  <div className="font-semibold text-[#1A1714]">Okul Müdürü</div>
                  {colOpts.principalName ? (
                    <>
                      <div
                        data-testid="preview-signature-principal-name"
                        className="font-semibold text-[#1A1714] mt-0.5"
                      >
                        {compactToMaxWords(colOpts.principalName, 3)}
                      </div>
                      <div className="text-[#766D61] mt-0.5">İmza, Mühür</div>
                    </>
                  ) : (
                    <div className="text-[#766D61] mt-0.5">İmza, Mühür</div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer Actions */}
        <div className="no-print bg-[var(--paper-sheet)] border-t border-[var(--ink-rule)] px-5 py-3 flex items-center justify-between gap-3">
          <div className="text-xs font-semibold text-[var(--accent-carmine)]">
            {downloadError && <div role="alert">{formatCompactError(downloadError)}</div>}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="ink-btn-secondary px-3.5 py-2 text-xs font-semibold cursor-pointer"
            >
              İptal
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="ink-btn-secondary px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Yazdır</span>
            </button>
            <button
              type="button"
              disabled={isDownloading}
              onClick={() => onConfirmDownloadPdf(effectiveMode, colOpts)}
              className="ink-btn-stamp px-4 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
              <span>PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
