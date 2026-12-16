import React from 'react';
import { AlertTriangle, Archive, Trash2 } from 'lucide-react';
import { QuickObservationNoteModal } from './QuickObservationNoteModal.tsx';
import type { EvaluationController } from './useEvaluationController.ts';

interface EvaluationModalsProps {
  controller: EvaluationController;
}

export const EvaluationNewSessionPanel: React.FC<EvaluationModalsProps> = ({
  controller,
}) => {
  const {
    showNewSessionModal,
    setShowNewSessionModal,
    classrooms,
    newSessionTitle,
    setNewSessionTitle,
    newSessionClassIds,
    toggleNewSessionClassId,
    availableNewSessionRubrics,
    newSessionRubricId,
    setNewSessionRubricId,
    createNewSessionSubmit,
  } = controller;

  if (!showNewSessionModal) return null;

  return (
    <div className="bg-white border-2 border-blue-900 rounded-xl p-5 shadow-md space-y-4">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <h2 className="text-base font-bold text-slate-900">
          Yeni Değerlendirme Oturumu
        </h2>
        <button
          type="button"
          onClick={() => setShowNewSessionModal(false)}
          className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
        >
          Kapat
        </button>
      </div>
      <form
        onSubmit={createNewSessionSubmit}
        className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
      >
        <div className="md:col-span-4">
          <label
            htmlFor="new-session-title"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Etkinlik / Performans Başlığı
          </label>
          <input
            id="new-session-title"
            type="text"
            required
            placeholder="Örn: İletişim Engelleri Draması"
            value={newSessionTitle}
            onChange={(e) => setNewSessionTitle(e.target.value)}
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
                  onClick={() => toggleNewSessionClassId(c.id)}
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
              htmlFor="new-session-rubric"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Değerlendirme Rubriği ({availableNewSessionRubrics.length})
            </label>
            <select
              id="new-session-rubric"
              value={newSessionRubricId}
              disabled={availableNewSessionRubrics.length === 0}
              onChange={(e) => setNewSessionRubricId(e.target.value)}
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
            Seçili şube için uygun rubrik bulunmuyor. Şubenin sınıf düzeyi ve
            dersine uygun bir rubriği <strong>Rubrikler</strong> sekmesinden
            oluşturabilirsiniz.
          </div>
        )}
      </form>
    </div>
  );
};

export const EvaluationDeleteSessionModal: React.FC<EvaluationModalsProps> = ({
  controller,
}) => {
  const {
    showDeleteConfirmModal,
    setShowDeleteConfirmModal,
    activeSession,
    progressStats,
    setSessionArchived,
    deleteActiveSession,
  } = controller;

  if (!showDeleteConfirmModal || !activeSession) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-session-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-xl border border-slate-300 space-y-4">
        <div className="flex items-center gap-3 text-rose-700">
          <div className="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5 text-rose-600" />
          </div>
          <div>
            <h2
              id="delete-session-modal-title"
              className="text-base font-bold text-slate-900"
            >
              Değerlendirme Oturumunu Sil
            </h2>
            <p className="text-xs text-slate-500">
              {activeSession.title} ({activeSession.date})
            </p>
          </div>
        </div>

        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-950 space-y-1.5">
          <div className="font-bold flex items-center gap-1.5 text-rose-900">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
            Kalıcı Silme Uyarısı
          </div>
          <p>
            Bu oturumu sildiğinizde; oturuma ait tüm öğrenci puanları, grup
            değerlendirmeleri ve gözlem notları kalıcı olarak silinecektir.
          </p>
          {progressStats.fullyEvaluatedCount > 0 && (
            <p className="font-semibold text-rose-800">
              Bu oturumda {progressStats.fullyEvaluatedCount} öğrencinin
              tamamlanmış değerlendirme notu bulunmaktadır.
            </p>
          )}
        </div>

        <p className="text-xs text-slate-600">
          Oturum kayıtlarını kaybetmeden değerlendirme listesinden kaldırmak
          istiyorsanız, silmek yerine <strong>Arşivle</strong> seçeneğini
          kullanabilirsiniz.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setShowDeleteConfirmModal(false)}
            className="w-full sm:w-auto px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
          >
            Vazgeç
          </button>

          {!activeSession.archived && (
            <button
              type="button"
              onClick={() => {
                setSessionArchived(true);
                setShowDeleteConfirmModal(false);
              }}
              data-testid="archive-instead-of-delete-btn"
              className="w-full sm:w-auto px-4 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <Archive className="w-3.5 h-3.5 text-amber-800" />
              Bunun Yerine Arşivle
            </button>
          )}

          <button
            type="button"
            onClick={deleteActiveSession}
            data-testid="confirm-delete-session-btn"
            className="w-full sm:w-auto px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Kalıcı Olarak Sil
          </button>
        </div>
      </div>
    </div>
  );
};

export const EvaluationOverlays: React.FC<EvaluationModalsProps> = ({
  controller,
}) => {
  const {
    activeSession,
    pdfExportError,
    dismissPdfExportError,
    completionNotice,
    quickNoteModalStudent,
    getLowScoreReminder,
    saveQuickObservationNote,
    closeQuickNoteModal,
  } = controller;

  return (
    <>
      {pdfExportError && (
        <div
          role="alert"
          className="fixed top-5 left-1/2 -translate-x-1/2 z-50 max-w-lg w-[calc(100%-2rem)] rounded-xl bg-rose-50 border border-rose-300 px-4 py-3 text-xs font-semibold text-rose-900 shadow-lg flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
            <span className="break-words">{pdfExportError}</span>
          </div>
          <button
            type="button"
            onClick={dismissPdfExportError}
            className="text-rose-800 font-bold hover:underline shrink-0 cursor-pointer"
          >
            Kapat
          </button>
        </div>
      )}

      {completionNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-5 right-5 z-50 rounded-xl bg-emerald-800 px-5 py-4 text-sm font-bold text-white shadow-lg"
        >
          {completionNotice.studentName} puanlaması tamamlandı.
          {completionNotice.advance && (
            <span className="block mt-1 text-xs font-normal text-emerald-100">
              Sıradaki öğrenciye geçiliyor…
            </span>
          )}
        </div>
      )}

      {quickNoteModalStudent && activeSession && (
        <QuickObservationNoteModal
          student={quickNoteModalStudent}
          sessionTitle={activeSession.title}
          sessionDate={activeSession.date}
          evaluation={activeSession.evaluations[quickNoteModalStudent.id]}
          lowScoreReminder={getLowScoreReminder(quickNoteModalStudent.id)}
          onSave={saveQuickObservationNote}
          onClose={closeQuickNoteModal}
        />
      )}
    </>
  );
};
