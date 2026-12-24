import React, { Suspense, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  ClipboardCheck,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { AppStateProvider, useAppState } from './state/index.ts';
import { EvaluationWorkspace } from './components/EvaluationWorkspace.tsx';
import { lazyWithPreload } from './utils/lazyWithPreload.tsx';

const ClassroomManager = lazyWithPreload(() =>
  import('./components/ClassroomManager.tsx').then((m) => ({
    default: m.ClassroomManager,
  }))
);
const RubricBuilder = lazyWithPreload(() =>
  import('./components/RubricBuilder.tsx').then((m) => ({
    default: m.RubricBuilder,
  }))
);
const ProgressAndReports = lazyWithPreload(() =>
  import('./components/ProgressAndReports.tsx').then((m) => ({
    default: m.ProgressAndReports,
  }))
);
const ArchivePanel = lazyWithPreload(() =>
  import('./components/ArchivePanel.tsx').then((m) => ({
    default: m.ArchivePanel,
  }))
);
const SettingsPanel = lazyWithPreload(() =>
  import('./components/SettingsPanel.tsx').then((m) => ({
    default: m.SettingsPanel,
  }))
);
const BackupRestoreModal = lazyWithPreload(() =>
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
    className="w-full py-20 flex items-center justify-center"
    role="status"
    aria-label="Yükleniyor"
  >
    <div className="w-5 h-5 border-2 border-[var(--ink-rule-strong)] border-t-[var(--accent-stamp)] animate-spin rounded-[2px]" />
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
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [isExportingEmergency, setIsExportingEmergency] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const isSecondaryTabActive =
    activeTab === 'rubrics' || activeTab === 'archive' || activeTab === 'settings';
  const isBooting = !isStorageHydrated && !storageSaveError;

  useEffect(() => {
    if (!isStorageHydrated) return;
    const run = () => {
      for (const c of [
        ClassroomManager,
        ProgressAndReports,
        RubricBuilder,
        SettingsPanel,
        ArchivePanel,
        BackupRestoreModal,
      ]) {
        void c.preload().catch(() => {});
      }
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(run, { timeout: 2000 });
      return () => window.cancelIdleCallback(id);
    }
    const t = window.setTimeout(run, 300);
    return () => window.clearTimeout(t);
  }, [isStorageHydrated]);

  useEffect(() => {
    if (!showMoreMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowMoreMenu(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClickOutside);
    };
  }, [showMoreMenu]);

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
    `relative h-14 px-2 sm:px-3 text-[13px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer border-b-2 [&>span]:hidden sm:[&>span]:inline ${
      activeTab === tab
        ? 'border-[var(--accent-stamp)] text-[var(--ink-primary)] font-semibold'
        : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:border-[var(--ink-rule-strong)]'
    }`;

  const iconClass = (tab: ActiveTab) =>
    `w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0 transition-colors ${
      activeTab === tab
        ? 'text-[var(--accent-stamp)]'
        : 'text-[var(--ink-muted)]'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--paper-canvas)] text-[var(--ink-primary)]">
      {/* Architectural Editorial Masthead */}
      <header className="no-print sticky top-0 z-30 bg-[var(--paper-canvas)]/95 backdrop-blur-xs border-b border-[var(--ink-rule)]">
        <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('evaluate');
            }}
            className="flex items-center gap-2.5 shrink-0 whitespace-nowrap group"
          >
            <span
              aria-hidden="true"
              className="w-7 h-7 rounded-[3px] bg-[var(--ink-primary)] text-[var(--paper-sheet)] flex items-center justify-center relative border border-[var(--ink-primary)]"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <rect
                  x="2"
                  y="2.5"
                  width="12"
                  height="11"
                  rx="1"
                  stroke="currentColor"
                  strokeWidth="1.25"
                />
                <line
                  x1="5"
                  y1="6"
                  x2="11"
                  y2="6"
                  stroke="currentColor"
                  strokeWidth="1.25"
                />
                <line
                  x1="5"
                  y1="9.5"
                  x2="8.5"
                  y2="9.5"
                  stroke="currentColor"
                  strokeWidth="1.25"
                />
                <rect
                  x="9.8"
                  y="8.4"
                  width="2.2"
                  height="2.2"
                  fill="var(--accent-stamp)"
                />
              </svg>
            </span>
            <span className="font-display font-semibold text-[17px] tracking-[-0.02em] text-[var(--ink-primary)] hidden md:inline">
              RubrikPad
            </span>
          </a>

          {/* Zone 2: Clean Primary Workflow Navigation + Secondary Menu */}
          <nav
            className="flex items-center gap-1 sm:gap-4 h-full"
            aria-label="Gezinme"
          >
            <button
              type="button"
              aria-label="Değerlendir"
              aria-current={activeTab === 'evaluate' ? 'page' : undefined}
              onClick={() => {
                setActiveTab('evaluate');
                setShowMoreMenu(false);
              }}
              className={navTabClass('evaluate')}
            >
              <ClipboardCheck className={iconClass('evaluate')} />
              <span>Değerlendir</span>
            </button>

            <button
              type="button"
              aria-label="Sınıflar"
              aria-current={activeTab === 'classes' ? 'page' : undefined}
              onClick={() => {
                setActiveTab('classes');
                setShowMoreMenu(false);
              }}
              data-testid="nav-tab-classes"
              className={navTabClass('classes')}
            >
              <Users className={iconClass('classes')} />
              <span>Sınıflar</span>
            </button>

            <button
              type="button"
              aria-label="Raporlar"
              aria-current={activeTab === 'reports' ? 'page' : undefined}
              onClick={() => {
                setActiveTab('reports');
                setShowMoreMenu(false);
              }}
              className={navTabClass('reports')}
            >
              <BarChart3 className={iconClass('reports')} />
              <span>Raporlar</span>
            </button>

            <div className="relative h-full flex items-center" ref={moreMenuRef}>
              <button
                type="button"
                aria-label="Diğer"
                aria-expanded={showMoreMenu}
                aria-haspopup="menu"
                onClick={() => setShowMoreMenu((prev) => !prev)}
                className={`relative h-14 px-2 sm:px-3 text-[13px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer border-b-2 ${
                  isSecondaryTabActive
                    ? 'border-[var(--accent-stamp)] text-[var(--ink-primary)] font-semibold'
                    : 'border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <span>Diğer</span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              </button>

              {showMoreMenu && (
                <div
                  role="menu"
                  aria-label="Diğer"
                  className="absolute right-0 top-[54px] z-50 min-w-[160px] folio-modal py-1.5 shadow-lg border border-[var(--ink-rule-strong)]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    aria-label="Rubrikler"
                    aria-current={activeTab === 'rubrics' ? 'page' : undefined}
                    onClick={() => {
                      setActiveTab('rubrics');
                      setShowMoreMenu(false);
                    }}
                    className={`w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                      activeTab === 'rubrics'
                        ? 'bg-[var(--paper-recessed)] text-[var(--ink-primary)] font-semibold'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--paper-recessed)]'
                    }`}
                  >
                    <BookOpen className="w-4 h-4 shrink-0" />
                    <span>Rubrikler</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    aria-label="Arşiv"
                    aria-current={activeTab === 'archive' ? 'page' : undefined}
                    onClick={() => {
                      setActiveTab('archive');
                      setShowMoreMenu(false);
                    }}
                    className={`w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                      activeTab === 'archive'
                        ? 'bg-[var(--paper-recessed)] text-[var(--ink-primary)] font-semibold'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--paper-recessed)]'
                    }`}
                  >
                    <Archive className="w-4 h-4 shrink-0" />
                    <span>Arşiv</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    aria-label="Ayarlar"
                    aria-current={activeTab === 'settings' ? 'page' : undefined}
                    onClick={() => {
                      setActiveTab('settings');
                      setShowMoreMenu(false);
                    }}
                    data-testid="nav-tab-settings"
                    className={`w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                      activeTab === 'settings'
                        ? 'bg-[var(--paper-recessed)] text-[var(--ink-primary)] font-semibold'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--paper-recessed)]'
                    }`}
                  >
                    <Settings className="w-4 h-4 shrink-0" />
                    <span>Ayarlar</span>
                  </button>
                </div>
              )}
            </div>
          </nav>

          {/* Zone 3: Single Primary Utility Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setShowDataModal(true)}
              aria-label="Yedekle"
              className="ink-btn-secondary h-9 px-3 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-stamp)] shrink-0" />
              <span className="hidden lg:inline">Yedekle</span>
            </button>
          </div>
        </div>
      </header>

      {/* Storage Save Error Alert Banner */}
      {storageSaveError && (
        <div
          role="alert"
          className="border-b border-[var(--accent-carmine-rule)] bg-[var(--accent-carmine-soft)] px-4 py-2 text-xs text-[var(--accent-carmine)]"
        >
          <div className="w-full max-w-[1440px] mx-auto px-2 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{storageSaveError}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleEmergencyBackupExport()}
                disabled={isExportingEmergency}
                className="ink-btn-danger px-2.5 py-1 text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {isExportingEmergency ? '…' : 'Yedek'}
              </button>
              {isStorageHydrated ? (
                <button
                  type="button"
                  onClick={() => void retryAtomicCommit()}
                  className="ink-btn-secondary px-2.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  Dene
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowDataModal(true)}
                  className="ink-btn-secondary px-2.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  Yükle
                </button>
              )}
              <button
                type="button"
                onClick={dismissStorageSaveError}
                aria-label="Kapat"
                className="p-1 hover:bg-[var(--paper-recessed)] rounded-[3px] cursor-pointer"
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
          className="border-b border-[var(--accent-pine-rule)] bg-[var(--accent-pine-soft)] px-4 py-2 text-xs text-[var(--accent-pine)]"
        >
          <div className="w-full max-w-[1440px] mx-auto px-2 sm:px-6 lg:px-8 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <Check className="w-4 h-4 shrink-0" />
              <span>{recoveryBanner}</span>
            </div>
            <button
              type="button"
              onClick={dismissRecoveryBanner}
              aria-label="Kapat"
              className="p-1 hover:bg-[var(--paper-recessed)] rounded-[3px] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area — Lazy-loaded feature tabs */}
      <main className="flex-1">
        {isBooting ? (
          <div className="flex-1" aria-busy="true" />
        ) : (
          <>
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
                  onNavigateTab={setActiveTab}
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
          </>
        )}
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
