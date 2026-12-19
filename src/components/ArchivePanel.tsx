import React, { useEffect, useMemo, useState } from 'react';
import { Archive, Calendar, Download, FileSpreadsheet, RotateCcw, Trash2, X } from 'lucide-react';
import type { Classroom, Student, Rubric, EvaluationSession } from '../types.ts';
import { compareAcademicTerms, resolveSessionAcademicTerm } from '../utils/academicTermLogic.ts';
import { generateSessionCsv, getCriterionEarnedPoints, getEffectiveSessionRubric, getStudentEvaluationBreakdown, isDualBookSpeakingRubric, sanitizeExportFilename } from '../domain/index.ts';
import { formatClassroomLabel } from '../utils/classroomLabel.ts';
import {
  compactToMaxWords,
  formatSessionTitle,
  formatStudentShortName,
  formatSubjectLabel,
} from '../utils/compactUiText.ts';

interface Props {
  classrooms: Classroom[];
  students: Student[];
  rubrics: Rubric[];
  sessions: EvaluationSession[];
  onRestore: (id: string) => void;
  onDelete: (id: string) => void;
}

export function ArchivePanel({ classrooms, students, rubrics, sessions, onRestore, onDelete }: Props) {
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [termFilter, setTermFilter] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [tableClassId, setTableClassId] = useState('');
  const [deleteId, setDeleteId] = useState('');
  const [error, setError] = useState('');
  const archived = useMemo(() => sessions.filter(s => s.archived), [sessions]);
  const rubricsById = useMemo(() => Object.fromEntries(rubrics.map(r => [r.id, r])), [rubrics]);
  const classIds = (s: EvaluationSession) => s.classIds?.length ? s.classIds : [s.classId];
  const sessionClasses = (s: EvaluationSession) => classrooms.filter(c => classIds(s).includes(c.id));

  useEffect(() => {
    if (!deleteId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDeleteId('');
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleteId]);

  const subjects = Array.from(new Set(archived.flatMap(s => sessionClasses(s).map(c => c.subject)))).sort((a, b) => a.localeCompare(b, 'tr'));
  const terms = Array.from(new Set(archived.flatMap(s => sessionClasses(s).map(c => resolveSessionAcademicTerm(s, c))))).sort((a, b) => compareAcademicTerms(b, a));
  const filtered = archived.filter(s => {
    const classes = sessionClasses(s);
    const matchesClass = classes.some(c => (!classFilter || c.id === classFilter) && (!subjectFilter || c.subject === subjectFilter) && (!termFilter || resolveSessionAcademicTerm(s, c) === termFilter));
    const search = [s.title, s.date, getEffectiveSessionRubric(s, rubricsById)?.title, ...classes.flatMap(c => [c.name, c.gradeLevel, formatClassroomLabel(c), c.subject])].join(' ').toLocaleLowerCase('tr');
    return (matchesClass || (!classes.length && !classFilter && !subjectFilter && !termFilter)) && search.includes(query.trim().toLocaleLowerCase('tr'));
  }).sort((a, b) => (b.archivedAt || b.date).localeCompare(a.archivedAt || a.date));

  const selected = filtered.find(s => s.id === selectedId);
  const classes = selected ? sessionClasses(selected) : [];
  const classroom = classes.find(c => c.id === tableClassId) || classes.find(c => c.id === classFilter) || classes[0];
  const rubric = selected ? getEffectiveSessionRubric(selected, rubricsById) : null;
  const classStudents = students.filter(s => s.classId === classroom?.id && (!s.archived || Boolean(selected?.evaluations[s.id]))).sort((a, b) => a.studentNumber.localeCompare(b.studentNumber, 'tr', { numeric: true }));

  const exportCsv = () => {
    if (!selected || !rubric || !classroom) return;
    try {
      const csv = generateSessionCsv(selected, rubric, students, classroom.id);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `degerlendirme_${sanitizeExportFilename(selected.title, 'oturum')}.csv`;
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setError('');
    } catch { setError('Hata'); }
  };

  const exportPdf = async () => {
    if (!selected || !rubric || !classroom) return;
    try {
      const { downloadSessionPdfFile } = await import('../utils/pdfGenerator.ts');
      await downloadSessionPdfFile(selected, rubric, classroom, students);
      setError('');
    } catch { setError('Hata'); }
  };

  const control = 'ink-input px-3 py-2 text-xs font-medium';
  const button = 'ink-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer';

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-5">
      <div className="flex items-end justify-between gap-3 border-b border-[var(--ink-rule)] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-[4px] bg-[var(--accent-stamp-soft)] border border-[var(--accent-stamp-rule)] text-[var(--accent-stamp)] flex items-center justify-center shrink-0">
            <Archive className="w-4 h-4" />
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--ink-primary)] tracking-tight flex items-baseline gap-2.5">
            <span>Arşiv</span>
            <span className="text-sm font-mono-num font-semibold text-[var(--ink-muted)]">{archived.length}</span>
          </h1>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <input
          aria-label="Ara"
          className={control}
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Ara"
        />
        <select aria-label="Sınıf" className={control} value={classFilter} onChange={e => setClassFilter(e.target.value)}>
          <option value="">Sınıf</option>
          {classrooms.map(c => <option key={c.id} value={c.id}>{formatClassroomLabel(c)} {formatSubjectLabel(c.subject)}</option>)}
        </select>
        <select aria-label="Ders" className={control} value={subjectFilter} onChange={e => setSubjectFilter(e.target.value)}>
          <option value="">Ders</option>
          {subjects.map(s => <option key={s} value={s}>{formatSubjectLabel(s)}</option>)}
        </select>
        <select aria-label="Dönem" className={control} value={termFilter} onChange={e => setTermFilter(e.target.value)}>
          <option value="">Dönem</option>
          {terms.map(t => <option key={t}>{t}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="folio-sheet p-10 text-center text-sm font-mono-num text-[var(--ink-muted)]">
          —
        </div>
      ) : (
        <div className="folio-sheet overflow-hidden divide-y divide-[var(--ink-rule)]">
          {filtered.map(s => (
            <div key={s.id} className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-colors ${selectedId === s.id ? 'bg-[var(--paper-recessed)]/65' : 'hover:bg-[var(--paper-hover)]'}`}>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                  {formatSessionTitle(s.title)}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)] font-mono-num">
                  {sessionClasses(s).slice(0, 2).map((c) => (
                    <span
                      key={c.id}
                      className="px-1.5 py-0.5 rounded-[2px] bg-[var(--paper-recessed)] border border-[var(--ink-rule)] text-[var(--ink-secondary)]"
                    >
                      {formatClassroomLabel(c)}
                    </span>
                  ))}
                  {sessionClasses(s).length > 2 && (
                    <span>+{sessionClasses(s).length - 2}</span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3" aria-hidden="true" />
                    {s.date}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className={button}
                  aria-expanded={selectedId === s.id}
                  onClick={() => { setSelectedId(selectedId === s.id ? '' : s.id); setTableClassId(''); setError(''); }}
                >
                  Çizelge
                </button>
                <button
                  type="button"
                  className={button}
                  onClick={() => { onRestore(s.id); setSelectedId(''); }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Çıkar
                </button>
                <button
                  type="button"
                  aria-label="Sil"
                  className="w-8 h-8 rounded-[4px] border border-[var(--ink-rule)] text-[var(--ink-muted)] hover:text-[var(--accent-carmine)] hover:bg-[var(--accent-carmine-soft)] hover:border-[var(--accent-carmine-rule)] inline-flex items-center justify-center cursor-pointer transition-colors"
                  onClick={() => setDeleteId(s.id)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {selected && (
        <section className="folio-sheet p-5 space-y-3.5" aria-label="Çizelge">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--ink-rule)]">
            <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
              {formatSessionTitle(selected.title)}
            </h2>
            <div className="flex flex-wrap items-center gap-1.5">
              {classes.length > 1 && (
                <select aria-label="Sınıf" className={control} value={classroom?.id || ''} onChange={e => setTableClassId(e.target.value)}>
                  {classes.map(c => <option key={c.id} value={c.id}>{formatClassroomLabel(c)}</option>)}
                </select>
              )}
              <button className={button} disabled={!rubric || !classroom} onClick={exportCsv}>
                <FileSpreadsheet className="w-3.5 h-3.5" />
                CSV
              </button>
              <button className={button} disabled={!rubric || !classroom} onClick={() => void exportPdf()}>
                <Download className="w-3.5 h-3.5" />
                PDF
              </button>
              <button
                type="button"
                aria-label="Kapat"
                className="w-8 h-8 ink-btn-secondary inline-flex items-center justify-center cursor-pointer"
                onClick={() => setSelectedId('')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {error && <p role="alert" className="text-xs font-semibold text-[var(--accent-carmine)]">{error}</p>}

          {!rubric || !classroom ? (
            <p className="text-xs text-[var(--ink-muted)] font-mono-num">—</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--ink-rule-strong)] text-[var(--ink-muted)]">
                    <th className="p-2">No</th>
                    <th className="p-2">Öğrenci</th>
                    {rubric.criteria.map((c, idx) => (
                      <th key={c.id} className="p-2 text-center font-mono-num">
                        {String(idx + 1).padStart(2, '0')}
                      </th>
                    ))}
                    <th className="p-2 text-right">Puan</th>
                    {isDualBookSpeakingRubric(rubric) && <th className="p-2 text-right">Konuşma</th>}
                    <th className="p-2">Not</th>
                  </tr>
                </thead>
                <tbody>
                  {classStudents.map(student => {
                    const ev = selected.evaluations[student.id];
                    const { effectiveCalc, activeSource } = getStudentEvaluationBreakdown(rubric, ev);
                    const scores = activeSource === 'group' ? ev?.groupCriterionScores : ev?.criterionScores;
                    const direct = activeSource === 'group' ? ev?.groupDirectScores : ev?.directCriterionScores;
                    const combinedNote = [ev?.note?.trim(), ev?.groupNote?.trim()].filter(Boolean).join(' · ');
                    return (
                      <tr key={student.id} className="border-b border-[var(--ink-rule-soft)] hover:bg-[var(--paper-hover)]">
                        <td className="p-2 font-mono-num text-[var(--ink-muted)]">{student.studentNumber}</td>
                        <td className="p-2 font-semibold text-[var(--ink-primary)]">{formatStudentShortName(student.fullName)}</td>
                        {rubric.criteria.map(c => (
                          <td key={c.id} className="p-2 text-center font-mono-num text-[var(--ink-primary)]">
                            {getCriterionEarnedPoints(c, scores?.[c.id], direct?.[c.id]) ?? '—'}
                          </td>
                        ))}
                        <td className="p-2 text-right font-mono-num font-bold text-[var(--ink-primary)]">{effectiveCalc.finalScoreOutOf100 ?? '—'}</td>
                        {isDualBookSpeakingRubric(rubric) && (
                          <td className="p-2 text-right font-mono-num font-bold text-[var(--ink-primary)]">
                            {effectiveCalc.dualResult?.finalSpeakingScoreOutOf100 ?? '—'}
                          </td>
                        )}
                        <td className="p-2 text-[var(--ink-secondary)]">{compactToMaxWords(combinedNote, 3) || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!classStudents.length && <p className="p-3 text-center text-xs text-[var(--ink-muted)]">—</p>}
            </div>
          )}
        </section>
      )}

      {deleteId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="archive-delete-title"
          onClick={() => setDeleteId('')}
        >
          <div className="w-full max-w-sm folio-modal p-5 space-y-4" onClick={e => e.stopPropagation()}>
            <h2 id="archive-delete-title" className="font-display text-lg font-semibold text-[var(--ink-primary)] truncate">
              {formatSessionTitle(archived.find(s => s.id === deleteId)?.title)}
            </h2>
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ink-rule)]">
              <button className={button} onClick={() => setDeleteId('')}>İptal</button>
              <button
                className="ink-btn-danger px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                onClick={() => { onDelete(deleteId); setDeleteId(''); if (selectedId === deleteId) setSelectedId(''); }}
              >
                Sil
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
