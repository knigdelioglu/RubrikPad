import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Calendar,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import type {
  Classroom,
  EvaluationSession,
  InstitutionSettings,
  Rubric,
  Student,
} from '../types.ts';
import {
  buildClassDiagnosticReport,
  generateSessionCsv,
  getEffectiveSessionRubric,
  getGroupProgressHistory,
  getSessionProgressStats,
  sanitizeExportFilename,
  type AnomalyFilter,
} from '../domain/index.ts';
import type { DualReportMode, PdfColumnPreset } from '../utils/pdfGenerator.ts';
import {
  ALL_ACADEMIC_TERMS,
  DEFAULT_ACADEMIC_TERM_OPTIONS,
  MANAGED_ACADEMIC_TERMS_STORAGE_KEY,
  addAcademicTerm,
  deleteAcademicTerm,
  ensureAutoAcademicTerms,
  filterSessionsByAcademicTerm,
  getAcademicTermOptions,
} from '../utils/academicTermLogic.ts';
import { DiagnosticVerdictBanner } from './reports/DiagnosticVerdictBanner.tsx';
import { AnomalyStreamLedger } from './reports/AnomalyStreamLedger.tsx';
import { FailureHeatmapMatrix } from './reports/FailureHeatmapMatrix.tsx';

interface ProgressAndReportsProps {
  classrooms: Classroom[];
  students: Student[];
  rubrics: Rubric[];
  sessions: EvaluationSession[];
  activeClassId: string;
  onSelectClass: (id: string) => void;
  onUpdateSession?: (session: EvaluationSession) => void;
  onDeleteSession?: (sessionId: string) => void;
  onArchiveSession?: (sessionId: string, archived: boolean) => void;
  onNavigateTab?: (
    tab: 'evaluate' | 'classes' | 'rubrics' | 'reports' | 'archive' | 'settings'
  ) => void;
  institutionSettings?: InstitutionSettings;
}

type ReportSectionView = 'diagnostics' | 'exports';

const inputStyle = 'ink-input px-3 py-1.5 text-xs font-medium';
const buttonStyle =
  'ink-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0';

export const ProgressAndReports: React.FC<ProgressAndReportsProps> = ({
  classrooms,
  students,
  rubrics,
  sessions,
  activeClassId,
  onSelectClass,
  onUpdateSession,
  onArchiveSession,
  onNavigateTab,
  institutionSettings,
}) => {
  const [view, setView] = useState<ReportSectionView>('diagnostics');
  const [selectedTerm, setSelectedTerm] = useState(ALL_ACADEMIC_TERMS);
  const [focusSessionId, setFocusSessionId] = useState('');
  const [focusedCriterionId, setFocusedCriterionId] = useState<string | null>(
    null
  );
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(
    null
  );
  const [anomalyFilter, setAnomalyFilter] = useState<AnomalyFilter>('all');

  const [termManagerOpen, setTermManagerOpen] = useState(false);
  const [termYear, setTermYear] = useState('2026-2027');
  const [semester, setSemester] = useState<'Güz' | 'Bahar'>('Güz');
  const [termError, setTermError] = useState('');
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [reportMode, setReportMode] = useState<DualReportMode>('both');
  const [preset, setPreset] = useState<PdfColumnPreset>('with_scores');

  const [managedTerms, setManagedTerms] = useState<string[]>(() => {
    try {
      const raw =
        localStorage.getItem(MANAGED_ACADEMIC_TERMS_STORAGE_KEY) ||
        localStorage.getItem('rubrikpad_managed_academic_terms_v1');
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (
        Array.isArray(parsed) &&
        parsed.every((item) => typeof item === 'string')
      ) {
        return ensureAutoAcademicTerms(parsed);
      }
    } catch {
      /* use defaults */
    }
    return ensureAutoAcademicTerms(DEFAULT_ACADEMIC_TERM_OPTIONS);
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        MANAGED_ACADEMIC_TERMS_STORAGE_KEY,
        JSON.stringify(managedTerms)
      );
    } catch {
      /* ignore */
    }
  }, [managedTerms]);

  const classroom =
    classrooms.find((c) => c.id === activeClassId) || classrooms[0];

  const allClassSessions = useMemo(
    () =>
      sessions.filter(
        (s) =>
          !s.archived &&
          classroom &&
          (s.classIds?.length ? s.classIds : [s.classId]).includes(classroom.id)
      ),
    [sessions, classroom]
  );

  const classStudents = useMemo(
    () =>
      students
        .filter(
          (s) =>
            s.classId === classroom?.id &&
            (!s.archived ||
              allClassSessions.some((ses) => Boolean(ses.evaluations[s.id])))
        )
        .sort((a, b) =>
          a.studentNumber.localeCompare(b.studentNumber, 'tr', {
            numeric: true,
          })
        ),
    [students, classroom?.id, allClassSessions]
  );

  const classSessions = useMemo(
    () => filterSessionsByAcademicTerm(allClassSessions, selectedTerm, classroom),
    [allClassSessions, selectedTerm, classroom]
  );

  const rubricMap = useMemo(
    () => Object.fromEntries(rubrics.map((r) => [r.id, r])),
    [rubrics]
  );

  const terms = useMemo(
    () =>
      getAcademicTermOptions(
        allClassSessions,
        classroom,
        ensureAutoAcademicTerms(managedTerms, allClassSessions, classroom)
      ),
    [allClassSessions, classroom, managedTerms]
  );

  const diagnosticReport = useMemo(
    () =>
      buildClassDiagnosticReport(
        classStudents,
        classSessions,
        rubricMap,
        focusSessionId || undefined
      ),
    [classStudents, classSessions, rubricMap, focusSessionId]
  );

  const groups = useMemo(
    () => getGroupProgressHistory(classSessions, rubricMap, classroom?.id, students),
    [classSessions, rubricMap, classroom?.id, students]
  );

  const sortedSessions = useMemo(
    () => [...classSessions].sort((a, b) => b.date.localeCompare(a.date)),
    [classSessions]
  );

  const pdfOptions = { preset, dualReportMode: reportMode, ...institutionSettings };

  const downloadPdf = async (
    kind: 'session' | 'student' | 'class',
    targetSession?: EvaluationSession,
    targetStudent?: Student
  ) => {
    setError('');
    setDownloading(true);
    try {
      const {
        downloadClassroomOverviewPdfFile,
        downloadSessionPdfFile,
        downloadStudentPortfolioPdfFile,
      } = await import('../utils/pdfGenerator.ts');
      if (kind === 'session' && targetSession && classroom) {
        const rubric = getEffectiveSessionRubric(targetSession, rubricMap);
        if (!rubric) throw new Error('Rubrik yok');
        await downloadSessionPdfFile(
          targetSession,
          rubric,
          classroom,
          students,
          pdfOptions
        );
      } else if (kind === 'student' && targetStudent) {
        await downloadStudentPortfolioPdfFile(
          targetStudent,
          classroom,
          classSessions,
          rubricMap,
          pdfOptions
        );
      } else if (kind === 'class' && classroom) {
        await downloadClassroomOverviewPdfFile(
          classroom,
          classStudents,
          classSessions,
          rubrics,
          pdfOptions
        );
      }
    } catch {
      setError('PDF dosyası oluşturulamadı.');
    } finally {
      setDownloading(false);
    }
  };

  const downloadCsv = (session: EvaluationSession) => {
    setError('');
    try {
      const rubric = getEffectiveSessionRubric(session, rubricMap);
      if (!rubric || !classroom) throw new Error('Hata');
      const csv = generateSessionCsv(
        session,
        rubric,
        students,
        classroom.id,
        reportMode
      );
      const url = URL.createObjectURL(
        new Blob([csv], { type: 'text/csv;charset=utf-8;' })
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `rapor_${sanitizeExportFilename(session.title, 'oturum')}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('CSV dosyası oluşturulamadı.');
    }
  };

  const archive = (session: EvaluationSession) => {
    if (onArchiveSession) onArchiveSession(session.id, true);
    else
      onUpdateSession?.({
        ...session,
        archived: true,
        archivedAt: new Date().toISOString(),
      });
    if (focusSessionId === session.id) setFocusSessionId('');
  };

  const addTerm = (event: React.FormEvent) => {
    event.preventDefault();
    const result = addAcademicTerm(managedTerms, termYear, semester);
    if (result.error || !result.addedTerm) {
      setTermError(result.error || 'Hata');
      return;
    }
    setManagedTerms(result.terms);
    setSelectedTerm(result.addedTerm);
    setTermError('');
  };

  const removeTerm = (term: string) => {
    const result = deleteAcademicTerm(managedTerms, term, selectedTerm);
    if (result.error || !result.deletedTerm) {
      setTermError(result.error || 'Hata');
      return;
    }
    setManagedTerms(result.terms);
    setSelectedTerm(result.nextSelectedTerm);
    setTermError('');
  };

  const handleFocusCriterionFromBanner = (criterionId: string) => {
    setFocusedCriterionId((prev) => (prev === criterionId ? null : criterionId));
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto space-y-5 px-4 py-6 sm:px-6 lg:px-8 sm:py-8">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--ink-rule)] pb-4">
        <div>
          <p className="text-xs font-medium text-[var(--ink-muted)]">
            Sınıf Kırılma &amp; Sessiz Düşüş Teşhisi
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--ink-primary)] tracking-tight mt-0.5">
            Raporlar
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Sınıf"
            className={inputStyle}
            value={classroom?.id || ''}
            disabled={!classroom}
            onChange={(e) => {
              onSelectClass(e.target.value);
              setFocusSessionId('');
              setFocusedCriterionId(null);
              setSelectedStudentId(null);
            }}
          >
            {!classroom && <option value="">Sınıf yok</option>}
            {classrooms.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.subject}
              </option>
            ))}
          </select>

          <select
            aria-label="Dönem"
            className={inputStyle}
            value={selectedTerm}
            onChange={(e) => {
              setSelectedTerm(e.target.value);
              setFocusSessionId('');
              setFocusedCriterionId(null);
            }}
          >
            {terms.map((t) => (
              <option key={t.value} value={t.value}>
                {t.value === ALL_ACADEMIC_TERMS
                  ? t.sessionCount > 0
                    ? `Tümü (${t.sessionCount})`
                    : 'Tümü'
                  : t.sessionCount > 0
                  ? `${t.value} (${t.sessionCount})`
                  : t.value}
              </option>
            ))}
          </select>

          <button
            className={buttonStyle}
            type="button"
            onClick={() => setTermManagerOpen(!termManagerOpen)}
            aria-expanded={termManagerOpen}
            aria-label="Dönemler"
          >
            <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
            Dönemler
          </button>
        </div>
      </div>

      {/* Term Management Drawer */}
      {termManagerOpen && (
        <section aria-label="Dönem yönetimi" className="space-y-3 folio-sheet p-4">
          <form onSubmit={addTerm} className="flex flex-wrap items-center gap-2">
            <input
              aria-label="Yıl"
              className={`${inputStyle} w-32 font-mono-num`}
              value={termYear}
              onChange={(e) => setTermYear(e.target.value)}
              placeholder="2026-2027"
            />
            <select
              aria-label="Yarıyıl"
              className={inputStyle}
              value={semester}
              onChange={(e) =>
                setSemester(e.target.value === 'Bahar' ? 'Bahar' : 'Güz')
              }
            >
              <option>Güz</option>
              <option>Bahar</option>
            </select>
            <button className={buttonStyle} type="submit" aria-label="Dönem ekle">
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Ekle
            </button>
            <button
              className="w-8 h-8 ink-btn-secondary inline-flex items-center justify-center cursor-pointer"
              type="button"
              aria-label="Dönemleri sıfırla"
              onClick={() => {
                setManagedTerms(
                  ensureAutoAcademicTerms(
                    DEFAULT_ACADEMIC_TERM_OPTIONS,
                    allClassSessions,
                    classroom
                  )
                );
                setTermError('');
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </form>
          {termError && (
            <p
              role="alert"
              className="text-xs font-semibold text-[var(--accent-carmine)]"
            >
              {termError}
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {managedTerms.map((term) => (
              <span
                key={term}
                className="inline-flex items-center gap-1.5 rounded-[3px] bg-[var(--paper-recessed)] border border-[var(--ink-rule)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-primary)]"
              >
                {term}
                <button
                  type="button"
                  aria-label={`${term} sil`}
                  className="text-[var(--ink-muted)] hover:text-[var(--accent-carmine)] cursor-pointer"
                  onClick={() => removeTerm(term)}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Workspace Mode & Export Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Rapor görünümü" className="ink-segment-track inline-flex gap-0.5">
          {(
            [
              ['diagnostics', 'Teşhis Radarı'],
              ['exports', 'Oturum Çıktıları & Gruplar'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-current={view === key ? 'page' : undefined}
              onClick={() => {
                setView(key);
                setError('');
              }}
              className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                view === key ? 'ink-segment-active' : 'ink-segment-idle'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <details className="relative">
            <summary className={`${buttonStyle} list-none`}>
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              PDF Ayarı
            </summary>
            <div className="absolute right-0 mt-1.5 z-20 w-56 folio-modal p-3 space-y-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-[var(--ink-muted)]">
                  Sütun düzeni
                </span>
                <select
                  aria-label="PDF içeriği"
                  className={`${inputStyle} w-full`}
                  value={preset}
                  onChange={(e) => setPreset(e.target.value as PdfColumnPreset)}
                >
                  <option value="with_scores">Puan</option>
                  <option value="with_notes">Puan + Not</option>
                  <option value="names_only">Yalnızca İsim</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-[var(--ink-muted)]">
                  İkili rubrik kapsamı
                </span>
                <select
                  aria-label="İkili rubrik kapsamı"
                  className={`${inputStyle} w-full`}
                  value={reportMode}
                  onChange={(e) =>
                    setReportMode(e.target.value as DualReportMode)
                  }
                >
                  <option value="both">İkili (Kitap + Konuşma)</option>
                  <option value="book">Yalnızca Kitap</option>
                  <option value="speaking">Yalnızca Konuşma</option>
                </select>
              </label>
            </div>
          </details>

          <button
            type="button"
            className="ink-btn-stamp inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            disabled={!classroom || !diagnosticReport.hasData || downloading}
            onClick={() => void downloadPdf('class')}
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Sınıf PDF
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="ink-notice-carmine px-3 py-2 text-xs font-semibold">
          {error}
        </p>
      )}

      {/* VIEW 1: 3-SECOND RADICAL DIAGNOSTIC SUMMARY */}
      {view === 'diagnostics' && (
        <>
          {!diagnosticReport.hasData ? (
            <section
              aria-label="Henüz teşhis verisi yok"
              data-testid="reports-empty-state"
              className="folio-sheet p-8 sm:p-12 text-center space-y-4"
            >
              <div className="max-w-lg mx-auto space-y-2">
                <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--ink-primary)]">
                  {!classroom
                    ? 'Önce bir sınıf ve öğrenci listesi oluşturun'
                    : 'Teşhis radarı ilk puanlamayla açılır'}
                </h2>
                <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                  {!classroom
                    ? 'Sınıf listesi ekleyip bir değerlendirme oturumu başlattığınızda sınıfın kırıldığı ölçütler ve sessiz düşüşler burada tek bakışta görünür.'
                    : `${classroom.name} sınıfında puanlanmış bir değerlendirme oturumu tamamlandığında ölçüt kırılma ısı haritası ve tek satırlık anomali akışı otomatik oluşur.`}
                </p>
              </div>
              {onNavigateTab && (
                <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                  {!classroom ? (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('classes')}
                      className="ink-btn-primary px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5" aria-hidden="true" />
                      Sınıf Oluştur
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('evaluate')}
                      className="ink-btn-stamp px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      Değerlendirmeye Geç
                    </button>
                  )}
                </div>
              )}
            </section>
          ) : (
            <div className="space-y-6">
              {/* 1. 3-SECOND FOCAL VERDICT SPLIT */}
              <DiagnosticVerdictBanner
                report={diagnosticReport}
                focusedCriterionId={focusedCriterionId}
                onFocusCriterion={handleFocusCriterionFromBanner}
                onSelectStudent={(studentId) => setSelectedStudentId(studentId)}
              />

              {/* 2. SINGLE-LINE ANOMALY CARDS */}
              <AnomalyStreamLedger
                anomalies={diagnosticReport.anomalies}
                activeFilter={anomalyFilter}
                onChangeFilter={setAnomalyFilter}
                selectedStudentId={selectedStudentId}
                onSelectStudent={(studentId) =>
                  setSelectedStudentId((prev) =>
                    prev === studentId ? null : studentId
                  )
                }
              />

              {/* 3. INTERACTIVE FAILURE & TRAJECTORY HEATMAP MATRIX */}
              <FailureHeatmapMatrix
                report={diagnosticReport}
                sessions={classSessions}
                students={classStudents}
                rubricMap={rubricMap}
                focusSessionId={focusSessionId}
                onChangeFocusSession={setFocusSessionId}
                focusedCriterionId={focusedCriterionId}
                onFocusCriterion={setFocusedCriterionId}
                selectedStudentId={selectedStudentId}
                onSelectStudent={setSelectedStudentId}
                downloading={downloading}
                onDownloadSessionPdf={(ses) => void downloadPdf('session', ses)}
                onDownloadSessionCsv={downloadCsv}
                onDownloadStudentPdf={(stu) =>
                  void downloadPdf('student', undefined, stu)
                }
              />
            </div>
          )}
        </>
      )}

      {/* VIEW 2: SESSION EXPORTS, ARCHIVE & GROUP NOTES (NO AVERAGE TABLES) */}
      {view === 'exports' && (
        <div className="space-y-6">
          <section className="space-y-2.5" aria-label="Oturum çıktıları">
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
                Oturum Çıktıları ve Arşiv
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Resmi PDF çizelgesi, CSV veri aktarımı veya oturum arşivleme
              </p>
            </div>

            {sortedSessions.length === 0 ? (
              <div className="folio-flat p-8 text-center text-xs text-[var(--ink-muted)]">
                Bu dönem için kayıtlı değerlendirme oturumu yok.
              </div>
            ) : (
              <div className="divide-y divide-[var(--ink-rule)] overflow-hidden folio-sheet">
                {sortedSessions.map((session) => {
                  const rubric = getEffectiveSessionRubric(session, rubricMap);
                  const stats = rubric
                    ? getSessionProgressStats(
                        classStudents,
                        session.evaluations,
                        rubric
                      )
                    : null;
                  return (
                    <div
                      key={session.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 hover:bg-[var(--paper-hover)] transition-colors"
                    >
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                          {session.title}
                        </h3>
                        <p className="mt-0.5 text-xs text-[var(--ink-muted)] font-mono-num truncate">
                          {session.date} · {rubric?.title || '—'}
                          {stats &&
                            ` · ${stats.fullyEvaluatedCount}/${stats.totalStudents} tamamlandı`}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          className={buttonStyle}
                          onClick={() => {
                            setFocusSessionId(session.id);
                            setFocusedCriterionId(null);
                            setView('diagnostics');
                          }}
                        >
                          Isı Haritasında Aç
                        </button>
                        <button
                          type="button"
                          className={buttonStyle}
                          disabled={!rubric || downloading}
                          onClick={() => void downloadPdf('session', session)}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          PDF
                        </button>
                        <button
                          type="button"
                          className={buttonStyle}
                          disabled={!rubric}
                          onClick={() => downloadCsv(session)}
                        >
                          <FileSpreadsheet
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          CSV
                        </button>
                        {(onArchiveSession || onUpdateSession) && (
                          <button
                            type="button"
                            aria-label={`${session.title} oturumunu arşivle`}
                            className="w-8 h-8 ink-btn-secondary inline-flex items-center justify-center cursor-pointer"
                            onClick={() => archive(session)}
                          >
                            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="space-y-2.5" aria-label="Grup değerlendirme kayıtları">
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
                Grup Kayıtları
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Grup çalışması puanları ve gözlem notları
              </p>
            </div>

            {groups.length ? (
              <div className="divide-y divide-[var(--ink-rule)] folio-sheet">
                {[...groups].reverse().map((g, i) => (
                  <div
                    key={`${g.sessionId}-${g.groupId}-${i}`}
                    className="px-4 py-3.5 text-xs hover:bg-[var(--paper-hover)] transition-colors"
                  >
                    <div className="flex flex-wrap justify-between gap-2">
                      <strong className="text-sm font-semibold text-[var(--ink-primary)]">
                        {g.groupName} · {g.sessionTitle}
                      </strong>
                      <span className="font-mono-num font-bold text-[var(--accent-stamp)]">
                        {g.isComplete
                          ? `${g.scoreOutOf100}/100`
                          : `${g.provisionalScoreOutOf100} (taslak)`}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[var(--ink-muted)]">
                      <span className="font-mono-num">{g.date}</span> ·{' '}
                      {g.memberIds
                        .map((id) => students.find((s) => s.id === id)?.fullName)
                        .filter(Boolean)
                        .join(', ') || '—'}
                    </p>
                    {g.groupNote && (
                      <p className="mt-1 text-[var(--ink-secondary)]">
                        {g.groupNote}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="folio-flat p-6 text-center text-xs text-[var(--ink-muted)]">
                Bu dönemde grup değerlendirme kaydı bulunmuyor.
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
