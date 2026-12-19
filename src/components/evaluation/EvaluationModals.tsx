import React from 'react';
import { AlertTriangle, Archive, Check, Play, Trash2, X } from 'lucide-react';
import { QuickObservationNoteModal } from './QuickObservationNoteModal.tsx';
import type { EvaluationController } from './useEvaluationController.ts';
import {
  formatCompactError,
  formatRubricTitle,
  formatSessionTitle,
  formatStudentShortName,
} from '../../utils/compactUiText.ts';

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
    <div className="folio-sheet border-[var(--accent-stamp-rule)] p-5 space-y-3.5">
      <div className="flex items-center justify-between border-b border-[var(--ink-rule)] pb-2.5">
        <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
          Yeni Oturum
        </h2>
        <button
          type="button"
          onClick={() => setShowNewSessionModal(false)}
          aria-label="Kapat"
          className="ink-btn-ghost p-1 cursor-pointer"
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
            placeholder="Oturum başlığı"
            value={newSessionTitle}
            onChange={(e) => setNewSessionTitle(e.target.value)}
            className="ink-input w-full px-3 py-2 text-sm"
          />
        </div>

        <div className="md:col-span-4 folio-inset flex flex-wrap gap-1.5 p-1.5">
          {classrooms.map((c) => {
            const checked = newSessionClassIds.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggleNewSessionClassId(c.id)}
                className={`px-2.5 py-1 rounded-[3px] text-xs font-semibold cursor-pointer transition-colors ${
                  checked
                    ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)]'
                    : 'bg-[var(--paper-sheet)] text-[var(--ink-secondary)] border border-[var(--ink-rule)] hover:border-[var(--ink-primary)]'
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
            className="ink-input flex-1 min-w-0 px-3 py-2 text-sm cursor-pointer"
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
            className="ink-btn-stamp px-4 py-2 text-sm font-semibold disabled:opacity-40 cursor-pointer shrink-0 flex items-center gap-1.5 whitespace-nowrap"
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A1714]/55 backdrop-blur-[1px]"
    >
      <div className="folio-modal max-w-sm w-full p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[4px] ink-notice-carmine flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="delete-session-modal-title"
              className="font-display text-base font-semibold text-[var(--ink-primary)] truncate"
            >
              {formatSessionTitle(activeSession.title)}
            </h2>
            <div className="flex items-center gap-2 text-xs font-mono-num text-[var(--ink-muted)]">
              <span>{activeSession.date}</span>
              {progressStats.fullyEvaluatedCount > 0 && (
                <span>
                  {progressStats.fullyEvaluatedCount}/{progressStats.totalStudents}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowDeleteConfirmModal(false)}
            aria-label="Kapat"
            className="ink-btn-ghost p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--ink-rule)]">
          <button
            type="button"
            onClick={() => setShowDeleteConfirmModal(false)}
            className="ink-btn-secondary px-3.5 py-2 text-xs font-semibold cursor-pointer"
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
              className="ink-notice-ochre px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Arşivle</span>
            </button>
          )}

          <button
            type="button"
            onClick={deleteActiveSession}
            data-testid="confirm-delete-session-btn"
            className="ink-btn-danger px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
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
          className="fixed top-5 left-1/2 -translate-x-1/2 z-50 max-w-lg w-[calc(100%-2rem)] folio-modal ink-notice-carmine px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span className="break-words">
              {formatCompactError(pdfExportError, 'PDF hatası')}
            </span>
          </div>
          <button
            type="button"
            onClick={dismissPdfExportError}
            aria-label="Kapat"
            className="p-1 hover:opacity-75 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {completionNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-5 right-5 z-50 rounded-[4px] bg-[var(--accent-pine)] px-4 py-3 text-xs font-semibold text-[#FAF6EE] shadow-lg flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" />
          <span>{formatStudentShortName(completionNotice.studentName)}</span>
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
