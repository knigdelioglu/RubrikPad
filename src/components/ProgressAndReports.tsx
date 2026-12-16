import React, { useMemo, useState, useEffect } from 'react';
import { Archive, Calendar, Download, FileSpreadsheet, Plus, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { Classroom, Student, Rubric, EvaluationSession, InstitutionSettings } from '../types.ts';
import { getEffectiveSessionRubric, getGroupProgressHistory, getSessionProgressStats, getStudentEvaluationBreakdown, getStudentProgressHistory, generateSessionCsv, sanitizeExportFilename, isDualBookSpeakingRubric } from '../domain/index.ts';
import type { DualReportMode, PdfColumnPreset } from '../utils/pdfGenerator.ts';
import { ALL_ACADEMIC_TERMS, DEFAULT_ACADEMIC_TERM_OPTIONS, MANAGED_ACADEMIC_TERMS_STORAGE_KEY, addAcademicTerm, deleteAcademicTerm, ensureAutoAcademicTerms, filterSessionsByAcademicTerm, getAcademicTermOptions, computeStudentTermPercentageComparison } from '../utils/academicTermLogic.ts';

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
  institutionSettings?: InstitutionSettings;
}

type View = 'sessions' | 'students' | 'groups';
const inputStyle = 'rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800';
const buttonStyle = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer';

export const ProgressAndReports: React.FC<ProgressAndReportsProps> = ({ classrooms, students, rubrics, sessions, activeClassId, onSelectClass, onUpdateSession, onArchiveSession, institutionSettings }) => {
  const [view, setView] = useState<View>('sessions');
  const [selectedTerm, setSelectedTerm] = useState(ALL_ACADEMIC_TERMS);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState('');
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
      const raw = localStorage.getItem(MANAGED_ACADEMIC_TERMS_STORAGE_KEY) || localStorage.getItem('rubrikpad_managed_academic_terms_v1');
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed) && parsed.every(item => typeof item === 'string')) return ensureAutoAcademicTerms(parsed);
    } catch { /* use defaults */ }
    return ensureAutoAcademicTerms(DEFAULT_ACADEMIC_TERM_OPTIONS);
  });
  useEffect(() => { try { localStorage.setItem(MANAGED_ACADEMIC_TERMS_STORAGE_KEY, JSON.stringify(managedTerms)); } catch { /* ignore */ } }, [managedTerms]);

  const classroom = classrooms.find(c => c.id === activeClassId) || classrooms[0];
  const allClassSessions = useMemo(() => sessions.filter(s => !s.archived && classroom && (s.classIds?.length ? s.classIds : [s.classId]).includes(classroom.id)), [sessions, classroom]);
  const classStudents = useMemo(() => students.filter(s => s.classId === classroom?.id && (!s.archived || allClassSessions.some(ses => Boolean(ses.evaluations[s.id])))).sort((a, b) => a.studentNumber.localeCompare(b.studentNumber, 'tr', { numeric: true })), [students, classroom?.id, allClassSessions]);
  const classSessions = useMemo(() => filterSessionsByAcademicTerm(allClassSessions, selectedTerm, classroom), [allClassSessions, selectedTerm, classroom]);
  const rubricMap = useMemo(() => Object.fromEntries(rubrics.map(r => [r.id, r])), [rubrics]);
  const terms = useMemo(() => getAcademicTermOptions(allClassSessions, classroom, ensureAutoAcademicTerms(managedTerms, allClassSessions, classroom)), [allClassSessions, classroom, managedTerms]);
  const selectedSession = classSessions.find(s => s.id === selectedSessionId);
  const selectedRubric = getEffectiveSessionRubric(selectedSession, rubricMap);
  const student = classStudents.find(s => s.id === selectedStudentId) || classStudents[0];
  const history = student ? getStudentProgressHistory(student.id, classSessions, rubricMap) : [];
  const comparison = computeStudentTermPercentageComparison(classStudents, allClassSessions, rubricMap, selectedTerm, classroom, managedTerms);
  const groups = getGroupProgressHistory(classSessions, rubricMap, classroom?.id, students);
  const sortedSessions = [...classSessions].sort((a, b) => b.date.localeCompare(a.date));
  const pdfOptions = { preset, dualReportMode: reportMode, ...institutionSettings };

  const downloadPdf = async (kind: 'session' | 'student' | 'class', session?: EvaluationSession) => {
    setError(''); setDownloading(true);
    try {
      const {
        downloadClassroomOverviewPdfFile,
        downloadSessionPdfFile,
        downloadStudentPortfolioPdfFile,
      } = await import('../utils/pdfGenerator.ts');
      if (kind === 'session' && session && classroom) {
        const rubric = getEffectiveSessionRubric(session, rubricMap);
        if (!rubric) throw new Error('Rubrik yok');
        await downloadSessionPdfFile(session, rubric, classroom, students, pdfOptions);
      } else if (kind === 'student' && student) {
        await downloadStudentPortfolioPdfFile(student, classroom, classSessions, rubricMap, pdfOptions);
      } else if (kind === 'class' && classroom) {
        await downloadClassroomOverviewPdfFile(classroom, classStudents, classSessions, rubrics, pdfOptions);
      }
    } catch { setError('Hata'); }
    finally { setDownloading(false); }
  };

  const downloadCsv = (session: EvaluationSession) => {
    setError('');
    try {
      const rubric = getEffectiveSessionRubric(session, rubricMap);
      if (!rubric || !classroom) throw new Error('Hata');
      const csv = generateSessionCsv(session, rubric, students, classroom.id, reportMode);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a'); link.href = url; link.download = `rapor_${sanitizeExportFilename(session.title, 'oturum')}.csv`; document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError('Hata'); }
  };

  const archive = (session: EvaluationSession) => {
    if (onArchiveSession) onArchiveSession(session.id, true);
    else onUpdateSession?.({ ...session, archived: true, archivedAt: new Date().toISOString() });
    if (selectedSessionId === session.id) setSelectedSessionId('');
  };

  const addTerm = (event: React.FormEvent) => {
    event.preventDefault();
    const result = addAcademicTerm(managedTerms, termYear, semester);
    if (result.error || !result.addedTerm) { setTermError(result.error || 'Hata'); return; }
    setManagedTerms(result.terms); setSelectedTerm(result.addedTerm); setTermError('');
  };

  const removeTerm = (term: string) => {
    const result = deleteAcademicTerm(managedTerms, term, selectedTerm);
    if (result.error || !result.deletedTerm) { setTermError(result.error || 'Hata'); return; }
    setManagedTerms(result.terms); setSelectedTerm(result.nextSelectedTerm); setTermError('');
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-4 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">Raporlar</h1>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Sınıf" className={inputStyle} value={classroom?.id || ''} disabled={!classroom} onChange={e => { onSelectClass(e.target.value); setSelectedSessionId(''); setSelectedStudentId(''); }}>
            {!classroom && <option value="">—</option>}
            {classrooms.map(c => <option key={c.id} value={c.id}>{c.name} · {c.subject}</option>)}
          </select>
          <select aria-label="Dönem" className={inputStyle} value={selectedTerm} onChange={e => { setSelectedTerm(e.target.value); setSelectedSessionId(''); }}>
            {terms.map(t => (
              <option key={t.value} value={t.value}>
                {t.value === 'all'
                  ? t.sessionCount > 0
                    ? `Tümü (${t.sessionCount})`
                    : 'Tümü'
                  : t.sessionCount > 0
                  ? `${t.value} (${t.sessionCount})`
                  : t.value}
              </option>
            ))}
          </select>
          <button className={buttonStyle} type="button" onClick={() => setTermManagerOpen(!termManagerOpen)} aria-expanded={termManagerOpen} aria-label="Dönemler">
            <Calendar className="w-3.5 h-3.5" />
            Dönemler
          </button>
        </div>
      </div>

      {termManagerOpen && (
        <section aria-label="Dönemler" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <form onSubmit={addTerm} className="flex flex-wrap items-center gap-2">
            <input aria-label="Yıl" className={`${inputStyle} w-32 font-mono-num`} value={termYear} onChange={e => setTermYear(e.target.value)} placeholder="2026-2027" />
            <select aria-label="Yarıyıl" className={inputStyle} value={semester} onChange={e => setSemester(e.target.value === 'Bahar' ? 'Bahar' : 'Güz')}>
              <option>Güz</option>
              <option>Bahar</option>
            </select>
            <button className={buttonStyle} type="submit" aria-label="Ekle">
              <Plus className="w-3.5 h-3.5" />
              Ekle
            </button>
            <button className="w-8 h-8 rounded-xl border border-slate-300 bg-white text-slate-500 hover:text-slate-900 inline-flex items-center justify-center cursor-pointer" type="button" aria-label="Sıfırla" onClick={() => { setManagedTerms(ensureAutoAcademicTerms(DEFAULT_ACADEMIC_TERM_OPTIONS, allClassSessions, classroom)); setTermError(''); }}>
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </form>
          {termError && <p role="alert" className="text-xs font-bold text-rose-700">{termError}</p>}
          <div className="flex flex-wrap gap-1.5">
            {managedTerms.map(term => (
              <span key={term} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800">
                {term}
                <button type="button" aria-label={`${term} sil`} className="text-slate-400 hover:text-rose-700 cursor-pointer" onClick={() => removeTerm(term)}>
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Görünüm" className="inline-flex rounded-xl bg-slate-100 p-1 gap-0.5">
          {([['sessions', 'Oturumlar'], ['students', 'Öğrenciler'], ['groups', 'Gruplar']] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-current={view === key ? 'page' : undefined}
              onClick={() => { setView(key); setError(''); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                view === key ? 'bg-blue-900 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <details className="relative">
            <summary className={`${buttonStyle} list-none`}>
              <SlidersHorizontal className="w-3.5 h-3.5" />
              PDF
            </summary>
            <div className="absolute right-0 mt-1.5 z-20 w-56 rounded-xl border border-slate-200 bg-white p-3 shadow-lg space-y-2">
              <select aria-label="PDF içeriği" className={`${inputStyle} w-full`} value={preset} onChange={e => setPreset(e.target.value as PdfColumnPreset)}>
                <option value="with_scores">Puan</option>
                <option value="with_notes">Puan + Not</option>
                <option value="names_only">İsim</option>
              </select>
              <select aria-label="İkili" className={`${inputStyle} w-full`} value={reportMode} onChange={e => setReportMode(e.target.value as DualReportMode)}>
                <option value="both">İkili</option>
                <option value="book">Kitap</option>
                <option value="speaking">Konuşma</option>
              </select>
            </div>
          </details>

          {view === 'sessions' && (
            <button className="inline-flex items-center gap-1.5 rounded-xl bg-blue-900 hover:bg-blue-950 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50 cursor-pointer" disabled={!classroom || downloading} onClick={() => void downloadPdf('class')}>
              <Download className="w-3.5 h-3.5" />
              Özet
            </button>
          )}
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">{error}</p>}

      {view === 'sessions' && (
        <section className="space-y-3" aria-label="Oturumlar">
          {sortedSessions.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm font-mono-num text-slate-400">
              —
            </div>
          ) : (
            <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {sortedSessions.map(session => {
                const rubric = getEffectiveSessionRubric(session, rubricMap);
                const stats = rubric ? getSessionProgressStats(classStudents, session.evaluations, rubric) : null;
                return (
                  <div key={session.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900 truncate">{session.title}</h3>
                      <p className="mt-0.5 text-xs text-slate-500 font-mono-num truncate">
                        {session.date} · {rubric?.title || '—'}
                        {stats && ` · ${stats.fullyEvaluatedCount}/${stats.totalStudents}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button className={buttonStyle} aria-expanded={selectedSessionId === session.id} onClick={() => setSelectedSessionId(selectedSessionId === session.id ? '' : session.id)}>
                        Puan
                      </button>
                      <button className={buttonStyle} disabled={!rubric || downloading} onClick={() => void downloadPdf('session', session)}>
                        <Download className="h-3.5 w-3.5" />
                        PDF
                      </button>
                      <button className={buttonStyle} disabled={!rubric} onClick={() => downloadCsv(session)}>
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        CSV
                      </button>
                      {(onArchiveSession || onUpdateSession) && (
                        <button
                          type="button"
                          aria-label="Arşivle"
                          className="w-8 h-8 rounded-xl border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 inline-flex items-center justify-center cursor-pointer"
                          onClick={() => archive(session)}
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {selectedSession && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4" aria-label="Puanlar">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-slate-900">{selectedSession.title}</h3>
                <button
                  type="button"
                  aria-label="Kapat"
                  className="w-8 h-8 rounded-xl border border-slate-200 text-slate-500 hover:text-slate-900 inline-flex items-center justify-center cursor-pointer"
                  onClick={() => setSelectedSessionId('')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {!selectedRubric ? (
                <p className="text-xs text-slate-400 font-mono-num">—</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="p-2">Öğrenci</th>
                        <th className="p-2 text-center">Ölçüt</th>
                        <th className="p-2 text-right">{isDualBookSpeakingRubric(selectedRubric) ? 'Kitap' : 'Puan'}</th>
                        {isDualBookSpeakingRubric(selectedRubric) && <th className="p-2 text-right">Konuşma</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {classStudents.map(s => {
                        const { effectiveCalc } = getStudentEvaluationBreakdown(selectedRubric, selectedSession.evaluations[s.id]);
                        return (
                          <tr key={s.id} className="border-b border-slate-100">
                            <td className="p-2 font-semibold text-slate-900">
                              <span className="font-mono-num text-slate-400 mr-1.5">{s.studentNumber}</span>
                              {s.fullName}
                            </td>
                            <td className="p-2 text-center font-mono-num text-slate-500">
                              {effectiveCalc.completedCriteriaCount}/{effectiveCalc.totalCriteriaCount}
                            </td>
                            <td className="p-2 text-right font-mono-num font-bold">{effectiveCalc.finalScoreOutOf100 ?? '—'}</td>
                            {isDualBookSpeakingRubric(selectedRubric) && (
                              <td className="p-2 text-right font-mono-num font-bold">
                                {effectiveCalc.dualResult?.finalSpeakingScoreOutOf100 ?? '—'}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {!classStudents.length && <p className="p-3 text-center text-xs text-slate-400">—</p>}
                </div>
              )}
            </section>
          )}
        </section>
      )}

      {view === 'students' && (
        <section className="space-y-4" aria-label="Öğrenciler">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select aria-label="Öğrenci" className={inputStyle} value={student?.id || ''} disabled={!student} onChange={e => setSelectedStudentId(e.target.value)}>
              {!student && <option value="">—</option>}
              {classStudents.map(s => <option key={s.id} value={s.id}>{s.studentNumber} · {s.fullName}</option>)}
            </select>
            <button className={buttonStyle} disabled={!student || downloading} onClick={() => void downloadPdf('student')}>
              <Download className="h-3.5 w-3.5" />
              PDF
            </button>
          </div>

          {student && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-center">
                  <div className="text-[11px] font-semibold text-slate-500">Oturum</div>
                  <div className="font-mono-num text-xl font-extrabold text-slate-900">{history.length}</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-center">
                  <div className="text-[11px] font-semibold text-slate-500">Ortalama</div>
                  <div className="font-mono-num text-xl font-extrabold text-blue-900">
                    {history.length ? Math.round(history.reduce((sum, item) => sum + item.scoreOutOf100, 0) / history.length) : '—'}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-center">
                  <div className="text-[11px] font-semibold text-slate-500">Son</div>
                  <div className="font-mono-num text-xl font-extrabold text-slate-900">{history.at(-1)?.scoreOutOf100 ?? '—'}</div>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
                {history.length ? [...history].reverse().map(item => (
                  <details key={item.sessionId} className="px-4 py-3">
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-xs">
                      <span>
                        <strong className="text-slate-900">{item.sessionTitle}</strong>
                        <span className="ml-2 font-mono-num text-slate-400">{item.date}</span>
                      </span>
                      <span className="font-mono-num font-bold text-blue-900">
                        {item.isDualEvaluation
                          ? `${item.bookPresentationScoreOutOf100 ?? '—'} / ${item.speakingExamScoreOutOf100 ?? '—'}`
                          : `${item.finalScoreOutOf100}/100`}
                      </span>
                    </summary>
                    <div className="mt-2.5 grid gap-1 text-xs text-slate-700 sm:grid-cols-2">
                      {item.criterionBreakdown.map((c, i) => (
                        <div key={i} className="flex justify-between gap-2">
                          <span className="truncate">{c.criterionTitle}</span>
                          <span className="shrink-0 font-mono-num font-bold">{c.selectedPoints}/{c.maxPoints}</span>
                        </div>
                      ))}
                    </div>
                    {item.note && <p className="mt-2 text-xs text-slate-600">{item.note}</p>}
                    {item.groupNote && <p className="mt-1 text-xs text-slate-500">{item.groupNote}</p>}
                  </details>
                )) : (
                  <p className="p-6 text-center text-sm font-mono-num text-slate-400">—</p>
                )}
              </div>
            </>
          )}

          <details className="rounded-2xl border border-slate-200 bg-white p-4">
            <summary className="cursor-pointer text-xs font-bold text-slate-800">Karşılaştır</summary>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="p-2">Öğrenci</th>
                    <th className="p-2 text-right">{comparison.previousTerm}</th>
                    <th className="p-2 text-right">{comparison.currentTerm}</th>
                    <th className="p-2 text-right">Δ</th>
                    <th className="p-2 text-right">%</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.rows.map(row => (
                    <tr key={row.studentId} className="border-b border-slate-100">
                      <td className="p-2 font-semibold text-slate-900">
                        <span className="font-mono-num text-slate-400 mr-1.5">{row.studentNumber}</span>
                        {row.fullName}
                      </td>
                      <td className="p-2 text-right font-mono-num">{row.previousAverage ?? '—'}</td>
                      <td className="p-2 text-right font-mono-num">{row.currentAverage ?? '—'}</td>
                      <td className="p-2 text-right font-mono-num font-bold">{row.pointDelta ?? '—'}</td>
                      <td className="p-2 text-right font-mono-num">{row.percentageChange === null ? '—' : `%${row.percentageChange}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>
      )}

      {view === 'groups' && (
        <section className="space-y-3" aria-label="Gruplar">
          {groups.length ? (
            <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
              {[...groups].reverse().map((g, i) => (
                <div key={`${g.sessionId}-${g.groupId}-${i}`} className="px-4 py-3 text-xs">
                  <div className="flex flex-wrap justify-between gap-2">
                    <strong className="text-sm text-slate-900">{g.groupName} · {g.sessionTitle}</strong>
                    <span className="font-mono-num font-bold text-blue-900">
                      {g.isComplete ? `${g.scoreOutOf100}/100` : `${g.provisionalScoreOutOf100}`}
                    </span>
                  </div>
                  <p className="mt-0.5 text-slate-500">
                    <span className="font-mono-num">{g.date}</span> · {g.memberIds.map(id => students.find(s => s.id === id)?.fullName).filter(Boolean).join(', ') || '—'}
                  </p>
                  {g.groupNote && <p className="mt-1 text-slate-700">{g.groupNote}</p>}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm font-mono-num text-slate-400">
              —
            </div>
          )}
        </section>
      )}
    </div>
  );
};
