import React from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  CheckCircle2,
  Download,
  Grid,
  Plus,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  getSessionProgressStats,
  getSessionStudentsForClassroom,
} from '../../domain/index.ts';
import { ClassScoreDistributeBar } from './ClassScoreDistributeBar.tsx';
import type { EvaluationController } from './useEvaluationController.ts';

interface EvaluationDownloadMenuProps {
  controller: EvaluationController;
}

export const EvaluationDownloadMenu: React.FC<EvaluationDownloadMenuProps> = ({
  controller,
}) => {
  const { isDualRubric, exportPdf, exportCsv } = controller;

  return (
    <details className="relative">
      <summary
        aria-label="İndir"
        className="list-none w-9 h-9 text-slate-900 bg-slate-100 border border-slate-300 rounded-xl hover:bg-slate-200 flex items-center justify-center cursor-pointer"
      >
        <Download className="w-4 h-4" />
      </summary>
      <div className="absolute right-0 top-full mt-1 z-50 min-w-36 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
        {[
          { label: 'PDF', action: () => void exportPdf('both') },
          { label: 'CSV', action: exportCsv },
          ...(isDualRubric
            ? [
                {
                  label: 'Kitap',
                  action: () => void exportPdf('book'),
                },
                {
                  label: 'Konuşma',
                  action: () => void exportPdf('speaking'),
                },
              ]
            : []),
        ].map(({ label, action }) => (
          <button
            key={label}
            type="button"
            className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
            onClick={(event) => {
              event.currentTarget.closest('details')?.removeAttribute('open');
              action();
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </details>
  );
};

interface EvaluationSessionHeaderProps {
  controller: EvaluationController;
  downloadControl: React.ReactNode;
}

export const EvaluationSessionHeader: React.FC<
  EvaluationSessionHeaderProps
> = ({ controller, downloadControl }) => {
  const {
    classrooms,
    students,
    activeSession,
    activeRubric,
    visibleSessions,
    archivedSessionsCount,
    showArchivedSessions,
    setShowArchivedSessions,
    selectSession,
    setShowNewSessionModal,
    setSessionMode,
    openMatrixView,
    sessionClassNames,
    availableSessionRubrics,
    changeSessionRubric,
    sessionClassrooms,
    activeClassroom,
    selectSessionClassroom,
    progressStats,
    toggleSessionStatus,
    setSessionArchived,
    setShowDeleteConfirmModal,
    classStudents,
    pendingStudentsCount,
    selectedStudent,
    distributeScoreToClassroom,
    canUndoSession,
    undoLastSessionAction,
    distributeFeedback,
    dismissDistributeFeedback,
    pendingRubricChange,
    createNewSessionWithRubric,
    confirmResetAndChangeRubric,
    dismissPendingRubricChange,
  } = controller;

  if (!activeSession || !activeRubric) return null;

  return (
    <div className="bg-white border border-slate-300 rounded-2xl p-3.5 shadow-xs">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 pb-3 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="session-select" className="sr-only">
            Oturum
          </label>
          <select
            id="session-select"
            value={activeSession.id}
            onChange={(e) => selectSession(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900 max-w-xs sm:max-w-md"
          >
            {visibleSessions.map((ses) => {
              const clsNames = classrooms
                .filter((c) =>
                  (ses.classIds && ses.classIds.length > 0
                    ? ses.classIds
                    : [ses.classId]
                  ).includes(c.id)
                )
                .map((c) => c.name)
                .join('+');
              return (
                <option key={ses.id} value={ses.id}>
                  {clsNames} · {ses.title}
                </option>
              );
            })}
          </select>

          <button
            type="button"
            onClick={() => setShowNewSessionModal(true)}
            aria-label="Yeni Oturum"
            className="w-9 h-9 text-white bg-blue-900 border border-blue-950 rounded-xl hover:bg-blue-950 transition-colors flex items-center justify-center cursor-pointer shadow-2xs shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>

          {archivedSessionsCount > 0 && (
            <button
              type="button"
              onClick={() => setShowArchivedSessions((prev) => !prev)}
              data-testid="toggle-show-archived-sessions-btn"
              aria-label="Arşiv"
              aria-pressed={showArchivedSessions}
              className={`h-9 px-2.5 text-xs font-bold font-mono-num rounded-xl border flex items-center gap-1.5 cursor-pointer transition-colors ${
                showArchivedSessions
                  ? 'bg-slate-800 text-white border-slate-900 shadow-2xs'
                  : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>{archivedSessionsCount}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-300 gap-1"
            role="group"
            aria-label="Mod"
          >
            <button
              type="button"
              onClick={() => setSessionMode('individual')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeSession.mode === 'individual'
                  ? 'bg-blue-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-white/80'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Bireysel</span>
            </button>
            <button
              type="button"
              onClick={() => setSessionMode('group')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeSession.mode === 'group'
                  ? 'bg-blue-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-white/80'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Grup</span>
            </button>
            <button
              type="button"
              onClick={openMatrixView}
              className="px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 text-slate-700 hover:text-slate-950 hover:bg-white/80 transition-colors cursor-pointer"
            >
              <Grid className="w-3.5 h-3.5 text-slate-600" />
              <span>Matris</span>
            </button>
          </div>

          {downloadControl}
        </div>
      </div>

      {/* Session Info & Progress Bar */}
      <div className="pt-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h1 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
            <span>{activeSession.title}</span>
            {activeSession.archived && (
              <span
                data-testid="session-archived-badge"
                className="px-2 py-0.5 rounded-lg text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300 inline-flex items-center gap-1 shrink-0"
              >
                <Archive className="w-3 h-3 text-amber-800" />
                <span>Arşiv</span>
              </span>
            )}
          </h1>
          <span className="text-xs font-bold text-slate-500">
            {sessionClassNames}
          </span>
          <label htmlFor="session-rubric-select" className="sr-only">
            Rubrik
          </label>
          <select
            id="session-rubric-select"
            value={activeRubric.id}
            onChange={(e) => changeSessionRubric(e.target.value)}
            className="font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-xs cursor-pointer max-w-xs"
          >
            {availableSessionRubrics.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
          <div className="flex items-center gap-2">
            <span className="font-mono-num text-xs font-bold text-slate-900">
              {progressStats.fullyEvaluatedCount}/{progressStats.totalStudents}
            </span>
            <div className="w-20 h-2 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full transition-all duration-300 bg-blue-900"
                style={{ width: `${progressStats.completionPercent}%` }}
              />
            </div>
            <span className="font-mono-num text-xs font-semibold text-slate-500">
              %{progressStats.completionPercent}
            </span>
          </div>

          <button
            type="button"
            onClick={toggleSessionStatus}
            aria-pressed={activeSession.status === 'completed'}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeSession.status === 'completed'
                ? 'bg-emerald-700 text-white'
                : 'bg-blue-900 text-white hover:bg-blue-950'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{activeSession.status === 'completed' ? 'Bitti' : 'Bitir'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSessionArchived(!activeSession.archived)}
            data-testid="archive-session-btn"
            aria-label={activeSession.archived ? 'Arşivden Çıkar' : 'Arşivle'}
            className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer border transition-colors ${
              activeSession.archived
                ? 'bg-amber-100 hover:bg-amber-200 text-amber-950 border-amber-300'
                : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-300'
            }`}
          >
            {activeSession.archived ? (
              <ArchiveRestore className="w-3.5 h-3.5" />
            ) : (
              <Archive className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowDeleteConfirmModal(true)}
            data-testid="delete-session-btn"
            aria-label="Sil"
            className="w-8 h-8 rounded-lg text-rose-600 bg-white border border-rose-200 hover:bg-rose-50 hover:text-rose-700 flex items-center justify-center cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Archived Session Notice Banner */}
      {activeSession.archived && (
        <div
          data-testid="session-archived-banner"
          className="mt-3 bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs text-amber-950"
        >
          <div className="flex items-center gap-1.5 font-bold">
            <Archive className="w-3.5 h-3.5 text-amber-800 shrink-0" />
            <span>Arşiv</span>
          </div>
          <button
            type="button"
            onClick={() => setSessionArchived(false)}
            className="px-2.5 py-1 rounded-lg bg-amber-200 hover:bg-amber-300 text-amber-950 font-bold flex items-center gap-1 cursor-pointer shrink-0"
          >
            <ArchiveRestore className="w-3.5 h-3.5" />
            <span>Çıkar</span>
          </button>
        </div>
      )}

      {/* Multi-Classroom Session Switcher */}
      {sessionClassrooms.length > 1 && (
        <div
          data-testid="multi-class-session-switcher"
          className="mt-3 pt-2.5 border-t border-slate-200 flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Şubeler"
        >
          {sessionClassrooms.map((cls) => {
            const isSelectedCls = activeClassroom?.id === cls.id;
            const clsStudents = getSessionStudentsForClassroom(
              students,
              activeSession,
              cls.id
            );
            const clsStats = getSessionProgressStats(
              clsStudents,
              activeSession.evaluations,
              activeRubric
            );
            return (
              <button
                key={cls.id}
                type="button"
                role="tab"
                aria-selected={isSelectedCls}
                data-testid={`session-class-tab-${cls.id}`}
                onClick={() => selectSessionClassroom(cls.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer ${
                  isSelectedCls
                    ? 'bg-blue-900 text-white border-blue-950 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                <span>{cls.name}</span>
                <span
                  className={`text-[10px] font-mono-num px-1.5 py-0.5 rounded-md ${
                    isSelectedCls
                      ? 'bg-blue-800 text-blue-100'
                      : 'bg-white text-slate-600 border border-slate-200'
                  }`}
                >
                  {clsStats.fullyEvaluatedCount}/{clsStats.totalStudents}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Class Score Distribution Bar */}
      <ClassScoreDistributeBar
        classStudentsCount={classStudents.length}
        pendingStudentsCount={pendingStudentsCount}
        classroomName={activeClassroom?.name}
        currentStudent={selectedStudent}
        classStudents={classStudents}
        evaluations={activeSession.evaluations}
        activeRubric={activeRubric}
        onDistributeScore={distributeScoreToClassroom}
        canUndo={canUndoSession}
        onUndo={undoLastSessionAction}
        feedbackMessage={distributeFeedback}
        onDismissFeedback={dismissDistributeFeedback}
      />

      {/* Scored Session Rubric Change Protection Banner */}
      {pendingRubricChange && (
        <div
          role="alert"
          className="mt-3 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 font-bold min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span className="truncate">
              {pendingRubricChange.targetRubric.title}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                createNewSessionWithRubric(pendingRubricChange.targetRubric)
              }
              className="px-3 py-1.5 rounded-lg bg-blue-900 text-white font-bold hover:bg-blue-950 cursor-pointer"
            >
              Yeni
            </button>
            <button
              type="button"
              onClick={() =>
                confirmResetAndChangeRubric(pendingRubricChange.targetRubric)
              }
              className="px-3 py-1.5 rounded-lg bg-white border border-amber-400 text-amber-950 font-semibold hover:bg-amber-100 cursor-pointer"
            >
              Sıfırla
            </button>
            <button
              type="button"
              onClick={dismissPendingRubricChange}
              aria-label="İptal"
              className="p-1.5 text-slate-600 hover:bg-amber-100 rounded-lg cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
