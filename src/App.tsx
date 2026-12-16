import React, { Suspense, lazy, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BarChart3,
  BookOpen,
  Check,
  ClipboardCheck,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { AppStateProvider, useAppState } from './state/index.ts';
import { EvaluationWorkspace } from './components/EvaluationWorkspace.tsx';

const ClassroomManager = lazy(() =>
  import('./components/ClassroomManager.tsx').then((m) => ({
    default: m.ClassroomManager,
  }))
);
const RubricBuilder = lazy(() =>
  import('./components/RubricBuilder.tsx').then((m) => ({
    default: m.RubricBuilder,
  }))
);
const ProgressAndReports = lazy(() =>
  import('./components/ProgressAndReports.tsx').then((m) => ({
    default: m.ProgressAndReports,
  }))
);
const ArchivePanel = lazy(() =>
  import('./components/ArchivePanel.tsx').then((m) => ({
    default: m.ArchivePanel,
  }))
);
const SettingsPanel = lazy(() =>
  import('./components/SettingsPanel.tsx').then((m) => ({
    default: m.SettingsPanel,
  }))
);
const BackupRestoreModal = lazy(() =>
  import('./components/BackupRestoreModal.tsx').then((m) => ({
    default: m.BackupRestoreModal,
  }))
);

type ActiveTab =
  | 'evaluate'
  | 'classes'
  | 'rubrics'
  | 'reports'
  | 'archive'
  | 'settings';

const TabLoadingFallback: React.FC = () => (
  <div
    className="w-full py-16 flex items-center justify-center"
    role="status"
    aria-label="Yükleniyor"
  >
    <div className="w-6 h-6 rounded-full border-2 border-slate-300 border-t-blue-900 animate-spin" />
  </div>
);

const AppShell: React.FC = () => {
  const {
    classrooms,
    students,
    rubrics,
    sessions,
    activeSessions,
    filteredRubricsForBuilder,
    rubricCatalogSummaries,
    activeClassId,
    activeSessionId,
    selectedGradeLevel,
    selectedSubject,
    institutionSettings,
    themeMode,
    swipeGradingEnabled,
    isStorageHydrated,
    recoveryBanner,
    storageSaveError,
    dismissRecoveryBanner,
    dismissStorageSaveError,
    retryAtomicCommit,
    selectClassroom,
    selectSession,
    setSelectedGradeLevel,
    setSelectedSubject,
    addClassroom,
    updateClassroom,
    deleteClassroom,
    addStudents,
    updateStudent,
    deleteStudent,
    saveRubric,
    deleteRubric,
    createSession,
    updateSession,
    deleteSession,
    archiveSession,
    updateInstitutionSettings,
    updateThemeMode,
    updateSwipeGradingEnabled,
    migrateExistingSpeakingScores,
  } = useAppState();

  const [activeTab, setActiveTab] = useState<ActiveTab>('evaluate');
  const [showDataModal, setShowDataModal] = useState(false);
  const [isExportingEmergency, setIsExportingEmergency] = useState(false);

  const handleEmergencyBackupExport = async () => {
    if (isExportingEmergency) return;
    setIsExportingEmergency(true);
    try {
      const { saveVerifiedBackupFile } = await import(
        './utils/backupFileService.ts'
      );
      await saveVerifiedBackupFile({
        classrooms,
        students,
        rubrics,
        sessions,
      });
    } finally {
      setIsExportingEmergency(false);
    }
  };

  const navTabClass = (tab: ActiveTab) =>
    `px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer border [&>span]:hidden sm:[&>span]:inline ${
      activeTab === tab
        ? 'bg-blue-900 text-white border-blue-950 shadow-xs'
        : 'bg-slate-50 text-slate-700 border-slate-300 hover:border-slate-400 hover:bg-slate-100 hover:text-slate-950'
    }`;

  const iconClass = (tab: ActiveTab) =>
    `w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0 ${activeTab === tab ? 'text-white' : 'text-slate-600'}`;

  return (
    <div className="min-h-screen flex flex-col bg-slate-100 text-slate-900">
      {/* Top Navigation Bar */}
      <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-300 shadow-2xs">
        <div className="w-full px-3 sm:px-6 lg:px-8 h-15 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src="/icon.png"
              alt="RubrikPad"
              className="w-8 h-8 rounded-lg shadow-xs object-cover border border-slate-200"
            />
            <span className="font-bold text-slate-900 text-sm tracking-tight hidden md:inline">
              RubrikPad
            </span>
          </div>

          <nav
            className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto"
            aria-label="Gezinme"
          >
            <button
              type="button"
              aria-label="Değerlendir"
              onClick={() => setActiveTab('evaluate')}
              className={navTabClass('evaluate')}
            >
              <ClipboardCheck className={iconClass('evaluate')} />
              <span>Değerlendir</span>
            </button>

            <button
              type="button"
              aria-label="Sınıflar"
              onClick={() => setActiveTab('classes')}
              data-testid="nav-tab-classes"
              className={navTabClass('classes')}
            >
              <Users className={iconClass('classes')} />
              <span>Sınıflar</span>
            </button>

            <button
              type="button"
              aria-label="Rubrikler"
              onClick={() => setActiveTab('rubrics')}
              className={navTabClass('rubrics')}
            >
              <BookOpen className={iconClass('rubrics')} />
              <span>Rubrikler</span>
            </button>

            <button
              type="button"
              aria-label="Raporlar"
              onClick={() => setActiveTab('reports')}
              className={navTabClass('reports')}
            >
              <BarChart3 className={iconClass('reports')} />
              <span>Raporlar</span>
            </button>

            <button
              type="button"
              aria-label="Arşiv"
              onClick={() => setActiveTab('archive')}
              className={navTabClass('archive')}
            >
              <Archive className={iconClass('archive')} />
              <span>Arşiv</span>
            </button>

            <button
              type="button"
              aria-label="Ayarlar"
              onClick={() => setActiveTab('settings')}
              data-testid="nav-tab-settings"
              className={navTabClass('settings')}
            >
              <Settings className={iconClass('settings')} />
              <span>Ayarlar</span>
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setShowDataModal(true)}
              aria-label="Yedekle"
              className="w-9 h-9 text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl flex items-center justify-center cursor-pointer transition-colors"
            >
              <ShieldCheck className="w-4 h-4 text-blue-900" />
            </button>
          </div>
        </div>
      </header>

      {/* Storage Save Error Alert Banner */}
      {storageSaveError && (
        <div
          role="alert"
          className="bg-red-50 border-b border-red-200 px-4 py-2 text-xs text-red-900"
        >
          <div className="w-full px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              <span>{storageSaveError}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleEmergencyBackupExport()}
                disabled={isExportingEmergency}
                className="px-2.5 py-1 rounded-lg bg-red-700 text-white font-bold hover:bg-red-800 disabled:opacity-60 cursor-pointer"
              >
                {isExportingEmergency ? '…' : 'Yedek'}
              </button>
              {isStorageHydrated ? (
                <button
                  type="button"
                  onClick={() => void retryAtomicCommit()}
                  className="px-2.5 py-1 rounded-lg bg-white border border-red-300 text-red-900 font-semibold hover:bg-red-100 cursor-pointer"
                >
                  Dene
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowDataModal(true)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-red-300 text-red-900 font-semibold hover:bg-red-100 cursor-pointer"
                >
                  Yükle
                </button>
              )}
              <button
                type="button"
                onClick={dismissStorageSaveError}
                aria-label="Kapat"
                className="p-1 text-red-700 hover:bg-red-100 rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Automatic Recovery / Migration Notice Banner */}
      {recoveryBanner && (
        <div
          role="status"
          aria-live="polite"
          className="bg-slate-200/80 border-b border-slate-300 px-4 py-2 text-xs text-slate-900"
        >
          <div className="w-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <Check className="w-4 h-4 text-blue-900 shrink-0" />
              <span>{recoveryBanner}</span>
            </div>
            <button
              type="button"
              onClick={dismissRecoveryBanner}
              aria-label="Kapat"
              className="p-1 text-blue-900 hover:bg-slate-300/60 rounded-lg cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area — Lazy-loaded feature tabs */}
      <main className="flex-1">
        {activeTab === 'evaluate' && (
          <EvaluationWorkspace
            classrooms={classrooms}
            students={students}
            rubrics={rubrics}
            sessions={activeSessions}
            activeSessionId={activeSessionId}
            selectedGradeLevel={selectedGradeLevel}
            selectedSubject={selectedSubject}
            onChangeGradeLevel={setSelectedGradeLevel}
            onChangeSubject={setSelectedSubject}
            onSelectSession={selectSession}
            onUpdateSession={updateSession}
            onCreateSession={createSession}
            onDeleteSession={deleteSession}
            onArchiveSession={archiveSession}
            onNavigateTab={setActiveTab}
            swipeGradingEnabled={swipeGradingEnabled}
            onUpdateSwipeGradingEnabled={updateSwipeGradingEnabled}
          />
        )}

        <Suspense fallback={<TabLoadingFallback />}>
          {activeTab === 'classes' && (
            <ClassroomManager
              classrooms={classrooms}
              students={students}
              rubrics={rubrics}
              sessions={sessions}
              activeClassId={activeClassId}
              onSelectClass={selectClassroom}
              onAddClassroom={addClassroom}
              onUpdateClassroom={updateClassroom}
              onDeleteClassroom={deleteClassroom}
              onAddStudents={addStudents}
              onUpdateStudent={updateStudent}
              onDeleteStudent={deleteStudent}
            />
          )}

          {activeTab === 'rubrics' && (
            <RubricBuilder
              rubrics={filteredRubricsForBuilder}
              allRubrics={rubrics}
              catalogSummaries={rubricCatalogSummaries}
              sessions={sessions}
              classrooms={classrooms}
              students={students}
              selectedGradeLevel={selectedGradeLevel}
              selectedSubject={selectedSubject}
              onChangeGradeLevel={setSelectedGradeLevel}
              onChangeSubject={setSelectedSubject}
              onSaveRubric={saveRubric}
              onDeleteRubric={deleteRubric}
            />
          )}

          {activeTab === 'reports' && (
            <ProgressAndReports
              classrooms={classrooms}
              students={students}
              rubrics={rubrics}
              sessions={activeSessions}
              activeClassId={activeClassId}
              onSelectClass={selectClassroom}
              onUpdateSession={updateSession}
              onDeleteSession={deleteSession}
              onArchiveSession={archiveSession}
              institutionSettings={institutionSettings}
            />
          )}

          {activeTab === 'archive' && (
            <ArchivePanel
              classrooms={classrooms}
              students={students}
              rubrics={rubrics}
              sessions={sessions}
              onRestore={(id) => archiveSession(id, false)}
              onDelete={deleteSession}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPanel
              institutionSettings={institutionSettings}
              onUpdateSettings={updateInstitutionSettings}
              themeMode={themeMode}
              onUpdateThemeMode={updateThemeMode}
              swipeGradingEnabled={swipeGradingEnabled}
              onUpdateSwipeGradingEnabled={updateSwipeGradingEnabled}
              onMigrateSpeakingScores={migrateExistingSpeakingScores}
            />
          )}
        </Suspense>
      </main>

      {showDataModal && (
        <Suspense fallback={null}>
          <BackupRestoreModal onClose={() => setShowDataModal(false)} />
        </Suspense>
      )}
    </div>
  );
};

export function App() {
  return (
    <AppStateProvider>
      <AppShell />
    </AppStateProvider>
  );
}

export default App;
