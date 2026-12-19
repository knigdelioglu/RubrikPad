import React from 'react';
import {
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  Play,
  Plus,
  Users,
} from 'lucide-react';
import type { Classroom, Rubric } from '../../types.ts';
import {
  STANDARD_GRADE_LEVELS,
  STANDARD_SUBJECTS,
} from '../../utils/rubricService.ts';
import {
  formatRubricTitle,
  formatSubjectLabel,
} from '../../utils/compactUiText.ts';

interface SessionEmptyLauncherProps {
  classrooms: Classroom[];
  rubrics: Rubric[];
  selectedGradeLevel: string;
  selectedSubject: string;
  previewServiceRubrics: Rubric[];
  newSessionTitle: string;
  newSessionClassIds: string[];
  newSessionRubricId: string;
  availableNewSessionRubrics: Rubric[];
  onChangeGradeLevel?: (grade: string) => void;
  onChangeSubject?: (subject: string) => void;
  onChangeNewSessionTitle: (title: string) => void;
  onToggleNewSessionClassId: (classId: string) => void;
  onChangeNewSessionRubricId: (rubricId: string) => void;
  onSubmitNewSession: (e: React.FormEvent) => void;
  onNavigateTab?: (
    tab: 'evaluate' | 'classes' | 'rubrics' | 'reports' | 'settings'
  ) => void;
}

export const SessionEmptyLauncher: React.FC<SessionEmptyLauncherProps> = ({
  classrooms,
  rubrics,
  selectedGradeLevel,
  selectedSubject,
  previewServiceRubrics,
  newSessionTitle,
  newSessionClassIds,
  newSessionRubricId,
  availableNewSessionRubrics,
  onChangeGradeLevel,
  onChangeSubject,
  onChangeNewSessionTitle,
  onToggleNewSessionClassId,
  onChangeNewSessionRubricId,
  onSubmitNewSession,
  onNavigateTab,
}) => {
  const canCreateSession = classrooms.length > 0 && rubrics.length > 0;
  const catalogRubrics =
    previewServiceRubrics.length > 0
      ? previewServiceRubrics
      : availableNewSessionRubrics;

  return (
    <div className="w-full max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left Editorial Masthead & Visual Workflow */}
        <div className="lg:col-span-5 space-y-6">
          <div className="space-y-4">
            <div className="flex items-center gap-3 text-xs text-[var(--ink-muted)] font-mono-num">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
                <BookOpen className="w-3.5 h-3.5 text-[var(--accent-stamp)]" />
                <span>{rubrics.length}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
                <Users className="w-3.5 h-3.5 text-[var(--accent-pine)]" />
                <span>{classrooms.length}</span>
              </span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.025em] leading-[1.12] text-[var(--ink-primary)]">
              Ölçüt Defteri
            </h1>

            {/* Visual 3-step workflow strip instead of prose paragraph */}
            <div className="grid grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigateTab?.('classes')}
                className={`p-2.5 rounded-[4px] border text-left transition-colors cursor-pointer space-y-1.5 ${
                  classrooms.length > 0
                    ? 'bg-[var(--accent-pine-soft)]/60 border-[var(--accent-pine-rule)]'
                    : 'bg-[var(--accent-stamp-soft)] border-[var(--accent-stamp-rule)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Users
                    className={`w-4 h-4 ${
                      classrooms.length > 0
                        ? 'text-[var(--accent-pine)]'
                        : 'text-[var(--accent-stamp)]'
                    }`}
                  />
                  <span className="font-mono-num text-[11px] font-bold text-[var(--ink-muted)]">
                    01
                  </span>
                </div>
                <div className="text-xs font-semibold text-[var(--ink-primary)]">
                  Sınıf
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab?.('rubrics')}
                className={`p-2.5 rounded-[4px] border text-left transition-colors cursor-pointer space-y-1.5 ${
                  rubrics.length > 0
                    ? 'bg-[var(--accent-pine-soft)]/60 border-[var(--accent-pine-rule)]'
                    : 'bg-[var(--accent-stamp-soft)] border-[var(--accent-stamp-rule)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <BookOpen
                    className={`w-4 h-4 ${
                      rubrics.length > 0
                        ? 'text-[var(--accent-pine)]'
                        : 'text-[var(--accent-stamp)]'
                    }`}
                  />
                  <span className="font-mono-num text-[11px] font-bold text-[var(--ink-muted)]">
                    02
                  </span>
                </div>
                <div className="text-xs font-semibold text-[var(--ink-primary)]">
                  Rubrik
                </div>
              </button>

              <div
                className={`p-2.5 rounded-[4px] border text-left space-y-1.5 ${
                  canCreateSession
                    ? 'bg-[var(--paper-sheet)] border-[var(--ink-primary)]'
                    : 'bg-[var(--paper-recessed)]/50 border-[var(--ink-rule)] opacity-60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <ClipboardCheck className="w-4 h-4 text-[var(--ink-primary)]" />
                  <span className="font-mono-num text-[11px] font-bold text-[var(--ink-muted)]">
                    03
                  </span>
                </div>
                <div className="text-xs font-semibold text-[var(--ink-primary)]">
                  Puanla
                </div>
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-[var(--ink-rule)] space-y-3">
            <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
              <span className="font-medium">Katalog</span>
              <span className="font-mono-num font-semibold text-[var(--ink-primary)]">
                {catalogRubrics.length}
              </span>
            </div>

            {catalogRubrics.length > 0 && (
              <ul className="divide-y divide-[var(--ink-rule-soft)] border-t border-b border-[var(--ink-rule)]">
                {catalogRubrics.slice(0, 4).map((rub, idx) => (
                  <li
                    key={rub.id}
                    className="py-2.5 flex items-baseline justify-between gap-3 text-xs"
                  >
                    <div className="flex items-baseline gap-2.5 min-w-0">
                      <span className="font-mono-num text-[11px] text-[var(--ink-muted)] shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="font-medium text-[var(--ink-primary)] truncate">
                        {formatRubricTitle(rub.title)}
                      </span>
                    </div>
                    <span className="font-mono-num text-[11px] text-[var(--ink-muted)] shrink-0">
                      {rub.criteria.length} ölçüt
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
              <button
                type="button"
                onClick={() => onNavigateTab?.('rubrics')}
                className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-stamp)] transition-colors cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Rubrikler</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab?.('classes')}
                className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Sınıflar</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Folio Desk Sheet */}
        <section className="lg:col-span-7 folio-sheet p-6 sm:p-8 space-y-6">
          <div className="flex items-baseline justify-between gap-4 pb-4 border-b border-[var(--ink-rule)]">
            <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
              Oturum Hazırlığı
            </h2>
            <button
              type="button"
              onClick={() => {
                onChangeGradeLevel?.('11. Sınıf');
                onChangeSubject?.('Türk Dili ve Edebiyatı');
              }}
              className="ink-btn-secondary px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              11 Edebiyat
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="eval-service-grade-select"
                className="block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Kademe
              </label>
              <select
                id="eval-service-grade-select"
                aria-label="Kademe"
                value={selectedGradeLevel}
                onChange={(e) => onChangeGradeLevel?.(e.target.value)}
                className="ink-input w-full px-3 py-2.5 text-xs font-semibold cursor-pointer"
              >
                <option value="">Tümü</option>
                {STANDARD_GRADE_LEVELS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="eval-service-subject-select"
                className="block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Ders
              </label>
              <select
                id="eval-service-subject-select"
                aria-label="Ders"
                value={selectedSubject}
                onChange={(e) => onChangeSubject?.(e.target.value)}
                className="ink-input w-full px-3 py-2.5 text-xs font-semibold cursor-pointer"
              >
                <option value="">Tümü</option>
                {STANDARD_SUBJECTS.map((s) => (
                  <option key={s} value={s}>
                    {formatSubjectLabel(s)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!canCreateSession ? (
            <div className="pt-5 border-t border-[var(--ink-rule)] space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                {classrooms.length === 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('classes')}
                    className="ink-btn-stamp px-5 py-3 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <Users className="w-3.5 h-3.5" />
                    <span>Sınıf Oluştur</span>
                  </button>
                )}
                {rubrics.length === 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('rubrics')}
                    className="ink-btn-primary px-5 py-3 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Rubrik Oluştur</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <form
              onSubmit={onSubmitNewSession}
              className="space-y-4 pt-5 border-t border-[var(--ink-rule)]"
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="empty-new-session-title"
                  className="block text-xs font-medium text-[var(--ink-secondary)]"
                >
                  Oturum Başlığı
                </label>
                <input
                  id="empty-new-session-title"
                  type="text"
                  required
                  placeholder="Oturum başlığı"
                  value={newSessionTitle}
                  onChange={(e) => onChangeNewSessionTitle(e.target.value)}
                  className="ink-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[var(--ink-secondary)]">
                  Şube Seçimi
                </span>
                <div className="folio-inset p-2 flex flex-wrap gap-1.5">
                  {classrooms.map((c) => {
                    const checked = newSessionClassIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onToggleNewSessionClassId(c.id)}
                        className={`px-3 py-1.5 rounded-[3px] text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                          checked
                            ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)]'
                            : 'bg-[var(--paper-sheet)] text-[var(--ink-secondary)] border border-[var(--ink-rule)] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="empty-new-session-rubric"
                  className="block text-xs font-medium text-[var(--ink-secondary)]"
                >
                  Rubrik
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <select
                    id="empty-new-session-rubric"
                    value={newSessionRubricId}
                    disabled={availableNewSessionRubrics.length === 0}
                    onChange={(e) => onChangeNewSessionRubricId(e.target.value)}
                    className="ink-input flex-1 min-w-0 px-3 py-2.5 text-sm cursor-pointer"
                  >
                    {availableNewSessionRubrics.length === 0 ? (
                      <option value="">—</option>
                    ) : (
                      availableNewSessionRubrics.map((r) => (
                        <option key={r.id} value={r.id}>
                          {formatRubricTitle(r.title)}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="submit"
                    disabled={availableNewSessionRubrics.length === 0}
                    className="ink-btn-stamp px-5 py-2.5 text-sm font-semibold disabled:opacity-40 cursor-pointer shrink-0 flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Başlat</span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
};
