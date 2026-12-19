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
import {
  compactToMaxWords,
  formatRubricTitle,
  formatSessionTitle,
} from '../../utils/compactUiText.ts';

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
        className="list-none ink-btn-secondary w-9 h-9 flex items-center justify-center cursor-pointer"
      >
        <Download className="w-4 h-4" />
      </summary>
      <div className="folio-modal absolute right-0 top-full mt-1.5 z-50 min-w-40 p-1">
        {[
          { label: 'PDF Çizelge', action: () => void exportPdf('both') },
          { label: 'CSV Tablo', action: exportCsv },
          ...(isDualRubric
            ? [
                {
                  label: 'Kitap Raporu',
                  action: () => void exportPdf('book'),
                },
                {
                  label: 'Konuşma Raporu',
                  action: () => void exportPdf('speaking'),
                },
              ]
            : []),
        ].map(({ label, action }) => (
          <button
            key={label}
            type="button"
            className="block w-full rounded-[3px] px-3 py-2 text-left text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--paper-recessed)] cursor-pointer transition-colors"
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
    <section className="folio-sheet p-4 sm:p-5">
      {/* Row 1: Session Selector & View Mode Keys */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3.5 border-b border-[var(--ink-rule)]">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="session-select" className="sr-only">
            Oturum
          </label>
          <select
            id="session-select"
            value={activeSession.id}
            onChange={(e) => selectSession(e.target.value)}
            className="ink-input px-3 py-2 text-sm font-semibold max-w-xs sm:max-w-md cursor-pointer"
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
                  {compactToMaxWords(`${clsNames} ${formatSessionTitle(ses.title)}`, 3)}
                </option>
              );
            })}
          </select>

          <button
            type="button"
            onClick={() => setShowNewSessionModal(true)}
            aria-label="Yeni Oturum"
            className="ink-btn-stamp w-9 h-9 flex items-center justify-center cursor-pointer shrink-0"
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
              className={`h-9 px-2.5 text-xs font-semibold font-mono-num flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                showArchivedSessions ? 'ink-btn-primary' : 'ink-btn-secondary'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>{archivedSessionsCount}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="ink-segment-track inline-flex items-center gap-0.5"
            role="group"
            aria-label="Mod"
          >
            <button
              type="button"
              onClick={() => setSessionMode('individual')}
              className={`px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeSession.mode === 'individual'
                  ? 'ink-segment-active'
                  : 'ink-segment-idle'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Bireysel</span>
            </button>
            <button
              type="button"
              onClick={() => setSessionMode('group')}
              className={`px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeSession.mode === 'group'
                  ? 'ink-segment-active'
                  : 'ink-segment-idle'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Grup</span>
            </button>
            <button
              type="button"
              onClick={openMatrixView}
              className="ink-segment-idle px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Grid className="w-3.5 h-3.5" />
              <span>Matris</span>
            </button>
          </div>

          {downloadControl}
        </div>
      </div>

      {/* Row 2: Editorial Session Title, Rubric Selector & Progress Ledger */}
      <div className="pt-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5 min-w-0">
          <h1 className="font-display text-lg sm:text-xl font-semibold text-[var(--ink-primary)] tracking-[-0.015em] flex items-center gap-2">
            <span>{formatSessionTitle(activeSession.title)}</span>
            {activeSession.archived && (
              <span
                data-testid="session-archived-badge"
                className="ink-notice-ochre px-2 py-0.5 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 font-sans"
              >
                <Archive className="w-3 h-3" />
                <span>Arşiv</span>
              </span>
            )}
          </h1>
          <span className="text-xs font-mono-num text-[var(--ink-muted)]">
            {compactToMaxWords(sessionClassNames, 3)}
          </span>
          <span aria-hidden="true" className="text-[var(--ink-faint)] text-xs">
            /
          </span>
          <label htmlFor="session-rubric-select" className="sr-only">
            Rubrik
          </label>
          <select
            id="session-rubric-select"
            value={activeRubric.id}
            onChange={(e) => changeSessionRubric(e.target.value)}
            className="ink-input px-2.5 py-1 text-xs font-semibold cursor-pointer max-w-xs"
          >
            {availableSessionRubrics.map((r) => (
              <option key={r.id} value={r.id}>
                {formatRubricTitle(r.title)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2.5 pr-1">
            <span className="font-mono-num text-xs font-semibold text-[var(--ink-primary)]">
              {progressStats.fullyEvaluatedCount}/{progressStats.totalStudents}
            </span>
            <div className="w-24 h-[3px] bg-[var(--paper-recessed)] overflow-hidden">
              <div
                className="h-full w-full mech-meter-fill bg-[var(--accent-stamp)]"
                style={{
                  transform: `scaleX(${Math.max(0, Math.min(100, progressStats.completionPercent)) / 100})`,
                }}
              />
            </div>
            <span className="font-mono-num text-xs text-[var(--ink-muted)]">
              %{progressStats.completionPercent}
            </span>
          </div>

          <button
            type="button"
            onClick={toggleSessionStatus}
            aria-pressed={activeSession.status === 'completed'}
            className={`px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              activeSession.status === 'completed'
                ? 'ink-btn-pine'
                : 'ink-btn-primary'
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
            className={`w-8 h-8 flex items-center justify-center cursor-pointer transition-colors ${
              activeSession.archived
                ? 'ink-notice-ochre'
                : 'ink-btn-secondary text-[var(--ink-secondary)]'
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
            className="w-8 h-8 rounded-[4px] border border-[var(--accent-carmine-rule)] text-[var(--accent-carmine)] hover:bg-[var(--accent-carmine-soft)] flex items-center justify-center cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Archived Session Notice Banner */}
      {activeSession.archived && (
        <div
          data-testid="session-archived-banner"
          className="mt-3.5 ink-notice-ochre px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <Archive className="w-3.5 h-3.5 shrink-0" />
            <span>Arşivde</span>
          </div>
          <button
            type="button"
            onClick={() => setSessionArchived(false)}
            className="ink-btn-secondary px-2.5 py-1 text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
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
          className="mt-3.5 pt-3 border-t border-[var(--ink-rule)] flex flex-wrap items-center gap-1.5"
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
                className={`px-3 py-1.5 text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap ${
                  isSelectedCls ? 'ink-btn-primary' : 'ink-btn-secondary'
                }`}
              >
                <span>{cls.name}</span>
                <span className="text-[11px] font-mono-num opacity-75">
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
          className="mt-3.5 ink-notice-ochre px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 font-semibold min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {formatRubricTitle(pendingRubricChange.targetRubric.title)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                createNewSessionWithRubric(pendingRubricChange.targetRubric)
              }
              className="ink-btn-primary px-3 py-1.5 font-semibold cursor-pointer"
            >
              Yeni
            </button>
            <button
              type="button"
              onClick={() =>
                confirmResetAndChangeRubric(pendingRubricChange.targetRubric)
              }
              className="ink-btn-secondary px-3 py-1.5 font-semibold cursor-pointer"
            >
              Sıfırla
            </button>
            <button
              type="button"
              onClick={dismissPendingRubricChange}
              aria-label="İptal"
              className="ink-btn-ghost p-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
