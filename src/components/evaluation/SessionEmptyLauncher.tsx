import React from 'react';
import { Plus } from 'lucide-react';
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

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-8">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-xl font-bold text-slate-900">
            Aktif Değerlendirme Oturumu Bulunmuyor
          </h1>
          <p className="text-sm text-slate-600">
            {canCreateSession
              ? 'Şube seçerek sınıf düzeyine ve derse uygun rubriklerle yeni bir oturum başlatabilirsiniz.'
              : 'Değerlendirme başlatmak için önce sınıf tanımlayın veya sınıf bazlı rubrik servisinden ders seçin.'}
          </p>
        </div>

        {/* Sınıf Bazlı Rubrik Servisi — Kademe ve Ders Kontrolü */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800">
              Sınıf Bazlı Rubrik Servisi (Kademe &amp; Ders Seçimi)
            </span>
            <button
              type="button"
              onClick={() => {
                onChangeGradeLevel?.('11. Sınıf');
                onChangeSubject?.('Türk Dili ve Edebiyatı');
              }}
              className="px-2.5 py-1 rounded-md text-xs font-bold bg-blue-900 text-white hover:bg-blue-950 cursor-pointer"
            >
              11. Sınıf · Türk Dili ve Edebiyatı Seç
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="eval-service-grade-select"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Sınıf Düzeyi (Kademe)
              </label>
              <select
                id="eval-service-grade-select"
                value={selectedGradeLevel}
                onChange={(e) => onChangeGradeLevel?.(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              >
                <option value="">Sınıf Düzeyi Seçiniz...</option>
                {STANDARD_GRADE_LEVELS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="eval-service-subject-select"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Ders / Branş
              </label>
              <select
                id="eval-service-subject-select"
                value={selectedSubject}
                onChange={(e) => onChangeSubject?.(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              >
                <option value="">Ders Seçiniz...</option>
                {STANDARD_SUBJECTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {previewServiceRubrics.length > 0 ? (
            <div className="pt-2 border-t border-slate-200 space-y-1.5">
              <div className="text-xs font-bold text-slate-800">
                {selectedGradeLevel} · {selectedSubject} Rubrikleri (
                {previewServiceRubrics.length} Adet · 100 Puan):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {previewServiceRubrics.map((r) => (
                  <span
                    key={r.id}
                    className="px-2.5 py-1 rounded-md bg-white border border-slate-300 text-xs font-semibold text-slate-800"
                  >
                    {r.title}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-600 pt-1">
              {!selectedGradeLevel || !selectedSubject
                ? 'Rubrikleri listelemek için yukarıdan sınıf düzeyi ve ders seçin.'
                : `${selectedGradeLevel} · ${selectedSubject} için tanımlı rubrik bulunmuyor. (8 Türk Dili ve Edebiyatı rubriği yalnızca 11. Sınıf Türk Dili ve Edebiyatı seçildiğinde gösterilir.)`}
            </div>
          )}
        </div>

        {!canCreateSession ? (
          <div className="flex flex-wrap items-center justify-center gap-3">
            {classrooms.length === 0 && (
              <button
                type="button"
                onClick={() => onNavigateTab?.('classes')}
                className="px-4 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Sınıf ve Öğrenci Ekle
              </button>
            )}
            {rubrics.length === 0 && (
              <button
                type="button"
                onClick={() => onNavigateTab?.('rubrics')}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Rubrik Oluştur
              </button>
            )}
          </div>
        ) : (
          <form
            onSubmit={onSubmitNewSession}
            className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end pt-2 border-t border-slate-200"
          >
            <div className="md:col-span-4">
              <label
                htmlFor="empty-new-session-title"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Etkinlik / Performans Başlığı
              </label>
              <input
                id="empty-new-session-title"
                type="text"
                required
                placeholder="Örn: İletişim Engelleri Draması"
                value={newSessionTitle}
                onChange={(e) => onChangeNewSessionTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <div className="md:col-span-4">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Şubeler
              </label>
              <div className="flex flex-wrap gap-1.5 p-1.5 bg-slate-50 border border-slate-300 rounded-lg">
                {classrooms.map((c) => {
                  const checked = newSessionClassIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onToggleNewSessionClassId(c.id)}
                      className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer ${
                        checked
                          ? 'bg-blue-900 text-white'
                          : 'bg-white text-slate-700 border border-slate-300'
                      }`}
                    >
                      {checked ? '✓ ' : ''}
                      {c.name} ({c.gradeLevel})
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="md:col-span-4 flex items-center gap-2">
              <div className="flex-1">
                <label
                  htmlFor="empty-new-session-rubric"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Değerlendirme Rubriği ({availableNewSessionRubrics.length})
                </label>
                <select
                  id="empty-new-session-rubric"
                  value={newSessionRubricId}
                  disabled={availableNewSessionRubrics.length === 0}
                  onChange={(e) => onChangeNewSessionRubricId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {availableNewSessionRubrics.length === 0 ? (
                    <option value="">
                      Seçili sınıf/ders için rubrik bulunmuyor
                    </option>
                  ) : (
                    availableNewSessionRubrics.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <button
                type="submit"
                disabled={availableNewSessionRubrics.length === 0}
                className="px-4 py-2 bg-blue-900 text-white text-sm font-semibold rounded-lg hover:bg-blue-950 disabled:opacity-40 cursor-pointer shrink-0"
              >
                Başlat
              </button>
            </div>
            {availableNewSessionRubrics.length === 0 && (
              <div className="md:col-span-12 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                Seçili şube için uygun rubrik bulunmuyor. 8 adet Türk Dili ve
                Edebiyatı rubriği yalnızca{' '}
                <strong>11. Sınıf — Türk Dili ve Edebiyatı</strong> şubesi
                seçildiğinde gösterilir.
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
