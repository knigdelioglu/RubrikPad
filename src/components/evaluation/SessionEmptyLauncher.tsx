import React from 'react';
import { BookOpen, Play, Plus, Users } from 'lucide-react';
import type { Classroom, Rubric } from '../../types.ts';
import {
  STANDARD_GRADE_LEVELS,
  STANDARD_SUBJECTS,
} from '../../utils/rubricService.ts';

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

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            id="eval-service-grade-select"
            aria-label="Kademe"
            value={selectedGradeLevel}
            onChange={(e) => onChangeGradeLevel?.(e.target.value)}
            className="flex-1 min-w-[140px] px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900"
          >
            <option value="">Kademe</option>
            {STANDARD_GRADE_LEVELS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            id="eval-service-subject-select"
            aria-label="Ders"
            value={selectedSubject}
            onChange={(e) => onChangeSubject?.(e.target.value)}
            className="flex-1 min-w-[180px] px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900"
          >
            <option value="">Ders</option>
            {STANDARD_SUBJECTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              onChangeGradeLevel?.('11. Sınıf');
              onChangeSubject?.('Türk Dili ve Edebiyatı');
            }}
            className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 cursor-pointer shrink-0"
          >
            11 · Edebiyat
          </button>
        </div>


        {!canCreateSession ? (
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {classrooms.length === 0 && (
              <button
                type="button"
                onClick={() => onNavigateTab?.('classes')}
                className="px-4 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <Users className="w-3.5 h-3.5" />
                <span>Sınıf</span>
              </button>
            )}
            {rubrics.length === 0 && (
              <button
                type="button"
                onClick={() => onNavigateTab?.('rubrics')}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <BookOpen className="w-3.5 h-3.5" />
                <span>Rubrik</span>
              </button>
            )}
          </div>
        ) : (
          <form
            onSubmit={onSubmitNewSession}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center pt-3 border-t border-slate-200"
          >
            <div className="md:col-span-4">
              <label htmlFor="empty-new-session-title" className="sr-only">
                Başlık
              </label>
              <input
                id="empty-new-session-title"
                type="text"
                required
                placeholder="Başlık"
                value={newSessionTitle}
                onChange={(e) => onChangeNewSessionTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <div className="md:col-span-4 flex flex-wrap gap-1.5 p-1.5 bg-slate-50 border border-slate-200 rounded-xl">
              {classrooms.map((c) => {
                const checked = newSessionClassIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onToggleNewSessionClassId(c.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      checked
                        ? 'bg-blue-900 text-white'
                        : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>

            <div className="md:col-span-4 flex items-center gap-2">
              <label htmlFor="empty-new-session-rubric" className="sr-only">
                Rubrik
              </label>
              <select
                id="empty-new-session-rubric"
                value={newSessionRubricId}
                disabled={availableNewSessionRubrics.length === 0}
                onChange={(e) => onChangeNewSessionRubricId(e.target.value)}
                className="flex-1 min-w-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 disabled:bg-slate-100 disabled:text-slate-400"
              >
                {availableNewSessionRubrics.length === 0 ? (
                  <option value="">—</option>
                ) : (
                  availableNewSessionRubrics.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))
                )}
              </select>
              <button
                type="submit"
                disabled={availableNewSessionRubrics.length === 0}
                className="px-4 py-2 bg-blue-900 text-white text-sm font-bold rounded-xl hover:bg-blue-950 disabled:opacity-40 cursor-pointer shrink-0 flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Başlat</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
