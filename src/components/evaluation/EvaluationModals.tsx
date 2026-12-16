import React from 'react';
import { AlertTriangle, Archive, Check, Play, Trash2, X } from 'lucide-react';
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
    <div className="bg-white border-2 border-blue-900 rounded-2xl p-4 shadow-md space-y-3">
      <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
        <h2 className="text-sm font-bold text-slate-900">Oturum</h2>
        <button
          type="button"
          onClick={() => setShowNewSessionModal(false)}
          aria-label="Kapat"
          className="p-1 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <form
        onSubmit={createNewSessionSubmit}
        className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
      >
        <div className="md:col-span-4">
          <label htmlFor="new-session-title" className="sr-only">
            Başlık
          </label>
          <input
            id="new-session-title"
            type="text"
            required
            placeholder="Başlık"
            value={newSessionTitle}
            onChange={(e) => setNewSessionTitle(e.target.value)}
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
                onClick={() => toggleNewSessionClassId(c.id)}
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
          <label htmlFor="new-session-rubric" className="sr-only">
            Rubrik
          </label>
          <select
            id="new-session-rubric"
            value={newSessionRubricId}
            disabled={availableNewSessionRubrics.length === 0}
            onChange={(e) => setNewSessionRubricId(e.target.value)}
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
    >
      <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-xl border border-slate-300 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5 text-rose-600" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="delete-session-modal-title"
              className="text-sm font-bold text-slate-900 truncate"
            >
              {activeSession.title}
            </h2>
            <div className="text-xs font-mono-num text-slate-500">
              {activeSession.date}
              {progressStats.fullyEvaluatedCount > 0 &&
                ` · ${progressStats.fullyEvaluatedCount}/${progressStats.totalStudents}`}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowDeleteConfirmModal(false)}
            aria-label="Kapat"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setShowDeleteConfirmModal(false)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
          >
            İptal
          </button>

          {!activeSession.archived && (
            <button
              type="button"
              onClick={() => {
                setSessionArchived(true);
                setShowDeleteConfirmModal(false);
              }}
              data-testid="archive-instead-of-delete-btn"
              className="px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5 text-amber-800" />
              <span>Arşivle</span>
            </button>
          )}

          <button
            type="button"
            onClick={deleteActiveSession}
            data-testid="confirm-delete-session-btn"
            className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Sil</span>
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
          className="fixed top-5 left-1/2 -translate-x-1/2 z-50 max-w-lg w-[calc(100%-2rem)] rounded-xl bg-rose-50 border border-rose-300 px-4 py-2.5 text-xs font-semibold text-rose-900 shadow-lg flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
            <span className="break-words">{pdfExportError}</span>
          </div>
          <button
            type="button"
            onClick={dismissPdfExportError}
            aria-label="Kapat"
            className="p-1 text-rose-800 hover:bg-rose-100 rounded-lg shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {completionNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-5 right-5 z-50 rounded-xl bg-emerald-800 px-4 py-3 text-xs font-bold text-white shadow-lg flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" />
          <span>{completionNotice.studentName}</span>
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
