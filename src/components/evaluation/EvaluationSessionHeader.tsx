import React from 'react';
import {
  Archive,
  ArchiveRestore,
  CheckCircle2,
  Download,
  Grid,
  Plus,
  Trash2,
  UserCheck,
  Users,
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
      <summary className="list-none px-3 py-1.5 text-xs font-bold text-slate-900 bg-slate-100 border border-slate-300 rounded-xl hover:bg-slate-200 flex items-center gap-1.5 cursor-pointer">
        <Download className="w-3.5 h-3.5" /> İndir
      </summary>
      <div className="absolute right-0 top-full mt-1 z-50 min-w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
        {[
          { label: 'PDF', action: () => void exportPdf('both') },
          { label: 'CSV', action: exportCsv },
          ...(isDualRubric
            ? [
                {
                  label: 'Kitap raporu (PDF)',
                  action: () => void exportPdf('book'),
                },
                {
                  label: 'Konuşma raporu (PDF)',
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
    <div className="bg-white border border-slate-300 rounded-2xl p-4 shadow-xs">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="session-select" className="sr-only">
            Değerlendirme Oturumu Seçin
          </label>
          <select
            id="session-select"
            value={activeSession.id}
            onChange={(e) => selectSession(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900"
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
                  {ses.archived ? '[Arşiv] ' : ''}[{clsNames}] {ses.title} (
                  {ses.date})
                </option>
              );
            })}
          </select>

          <button
            type="button"
            onClick={() => setShowNewSessionModal(true)}
            className="px-3.5 py-2 text-xs font-bold text-white bg-blue-900 border border-blue-950 rounded-xl hover:bg-blue-950 transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5 text-white" />
            Yeni Oturum
          </button>

          {archivedSessionsCount > 0 && (
            <button
              type="button"
              onClick={() => setShowArchivedSessions((prev) => !prev)}
              data-testid="toggle-show-archived-sessions-btn"
              className={`px-3 py-2 text-xs font-bold rounded-xl border flex items-center gap-1.5 cursor-pointer transition-colors ${
                showArchivedSessions
                  ? 'bg-slate-800 text-white border-slate-900 shadow-2xs'
                  : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
              }`}
              title="Arşivlenmiş oturumları açılır listede göster veya gizle"
            >
              <Archive className="w-3.5 h-3.5" />
              {showArchivedSessions
                ? 'Arşivlenenleri Gizle'
                : `Arşivlenenler (${archivedSessionsCount})`}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-300 gap-1"
            role="group"
            aria-label="Değerlendirme Modu"
          >
            <button
              type="button"
              onClick={() => setSessionMode('individual')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeSession.mode === 'individual'
                  ? 'bg-blue-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-white/80'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              Bireysel Değerlendirme
            </button>
            <button
              type="button"
              onClick={() => setSessionMode('group')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeSession.mode === 'group'
                  ? 'bg-blue-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-white/80'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Grup Değerlendirmesi
            </button>
            <button
              type="button"
              onClick={openMatrixView}
              className="px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 text-slate-700 hover:text-slate-950 hover:bg-white/80 transition-colors cursor-pointer"
              title="İkincil toplu sınıf matrisi ve odak görünümü"
            >
              <Grid className="w-3.5 h-3.5 text-slate-600" />
              Toplu Matris Özeti
            </button>
          </div>

          {downloadControl}
        </div>
      </div>

      {/* Session Info & Progress Bar */}
      <div className="pt-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-bold text-slate-800">{sessionClassNames}</span>
            <span>·</span>
            <label htmlFor="session-rubric-select" className="sr-only">
              Oturum Rubriği
            </label>
            <select
              id="session-rubric-select"
              value={activeRubric.id}
              onChange={(e) => changeSessionRubric(e.target.value)}
              className="font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded-md px-2.5 py-0.5 text-xs cursor-pointer"
            >
              {availableSessionRubrics.map((r) => (
                <option key={r.id} value={r.id}>
                  Rubrik: {r.title} ({r.criteria.length} Ölçüt)
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <span>{activeSession.title}</span>
              {activeSession.archived && (
                <span
                  data-testid="session-archived-badge"
                  className="px-2 py-0.5 rounded-lg text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300 inline-flex items-center gap-1 shrink-0"
                >
                  <Archive className="w-3 h-3 text-amber-800" />
                  Arşivde
                </span>
              )}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200">
          <div>
            <div className="text-[11px] font-medium text-slate-500">
              Tamamlanan Öğrenci
              {sessionClassrooms.length > 1 && activeClassroom
                ? ` (${activeClassroom.name})`
                : ''}
            </div>
            <div className="font-mono-num text-sm font-bold text-slate-900">
              {progressStats.fullyEvaluatedCount} / {progressStats.totalStudents}{' '}
              (%{progressStats.completionPercent})
            </div>
          </div>
          <div className="w-24 h-2.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full transition-all duration-300 bg-blue-900"
              style={{ width: `${progressStats.completionPercent}%` }}
            />
          </div>
          <button
            type="button"
            onClick={toggleSessionStatus}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeSession.status === 'completed'
                ? 'bg-slate-800 text-white border border-slate-900'
                : 'bg-blue-900 text-white hover:bg-blue-950'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {activeSession.status === 'completed'
              ? 'Oturum Tamamlandı'
              : 'Oturumu Tamamla'}
          </button>

          <button
            type="button"
            onClick={() => setSessionArchived(!activeSession.archived)}
            data-testid="archive-session-btn"
            title={
              activeSession.archived
                ? 'Oturumu arşivden çıkarıp aktif oturumlar arasına geri al'
                : 'Oturumu arşivle (puanlar ve notlar korunur, ana listeden gizlenir)'
            }
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
              activeSession.archived
                ? 'bg-amber-100 hover:bg-amber-200 text-amber-950 border-amber-300 shadow-2xs'
                : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
            }`}
          >
            {activeSession.archived ? (
              <>
                <ArchiveRestore className="w-3.5 h-3.5 text-amber-800" />
                <span>Arşivden Çıkar</span>
              </>
            ) : (
              <>
                <Archive className="w-3.5 h-3.5 text-slate-600" />
                <span>Arşivle</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowDeleteConfirmModal(true)}
            data-testid="delete-session-btn"
            title="Oturumu ve değerlendirme kayıtlarını kalıcı olarak sil"
            className="px-3 py-1.5 rounded-lg text-xs font-bold text-rose-700 bg-white border border-rose-300 hover:bg-rose-50 hover:text-rose-800 flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-600" />
            <span>Sil</span>
          </button>
        </div>
      </div>

      {/* Archived Session Notice Banner */}
      {activeSession.archived && (
        <div
          data-testid="session-archived-banner"
          className="mt-3 bg-amber-50 border border-amber-300 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-amber-950 shadow-2xs"
        >
          <div className="flex items-center gap-2">
            <Archive className="w-4 h-4 text-amber-800 shrink-0" />
            <span>
              Bu oturum <strong>arşivlenmiştir</strong>. Tüm notlar ve puanlar
              güvenle saklanmaktadır. Dilediğinizde aktif oturumlar arasına geri
              yükleyebilirsiniz.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSessionArchived(false)}
            className="px-3 py-1 rounded-lg bg-amber-200 hover:bg-amber-300 text-amber-950 font-bold flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-center"
          >
            <ArchiveRestore className="w-3.5 h-3.5 text-amber-900" />
            Arşivden Çıkar
          </button>
        </div>
      )}

      {/* Multi-Classroom Session Switcher */}
      {sessionClassrooms.length > 1 && (
        <div
          data-testid="multi-class-session-switcher"
          className="mt-3 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2"
        >
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="Oturum Şube Seçici"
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
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 cursor-pointer ${
                    isSelectedCls
                      ? 'bg-blue-900 text-white border-blue-950 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <span>
                    {cls.name} ({cls.gradeLevel})
                  </span>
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
          className="mt-3 p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
        >
          <div className="space-y-0.5">
            <div className="font-bold text-amber-950">
              Puanlanmış Oturumda Rubrik Değiştirme Koruması
            </div>
            <p className="text-amber-900">{pendingRubricChange.reason}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                createNewSessionWithRubric(pendingRubricChange.targetRubric)
              }
              className="px-3 py-1.5 rounded-lg bg-blue-900 text-white font-bold hover:bg-blue-950 cursor-pointer"
            >
              Yeni Rubrikle Yeni Oturum Başlat (Mevcut Notları Koru)
            </button>
            <button
              type="button"
              onClick={() =>
                confirmResetAndChangeRubric(pendingRubricChange.targetRubric)
              }
              className="px-3 py-1.5 rounded-lg bg-white border border-amber-400 text-amber-950 font-semibold hover:bg-amber-100 cursor-pointer"
            >
              Puanları Sıfırlayarak Değiştir
            </button>
            <button
              type="button"
              onClick={dismissPendingRubricChange}
              className="px-2.5 py-1.5 text-slate-700 font-medium hover:underline cursor-pointer"
            >
              İptal
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
