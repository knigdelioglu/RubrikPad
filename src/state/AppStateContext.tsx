import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type {
  Classroom,
  EvaluationSession,
  InstitutionSettings,
  Rubric,
  Student,
  ThemeMode,
} from '../types.ts';
import {
  INITIAL_CLASSROOMS,
  INITIAL_RUBRICS,
  INITIAL_SESSIONS,
  INITIAL_STUDENTS,
} from '../data/seedData.ts';
import type { AppDataState } from '../storage/types.ts';
import {
  INSTITUTION_SETTINGS_STORAGE_KEY,
  SWIPE_GRADING_ENABLED_STORAGE_KEY,
  THEME_MODE_STORAGE_KEY,
  getSystemPrefersDark,
  loadInstitutionSettings,
  loadSwipeGradingEnabled,
  loadThemeMode,
  resolveEffectiveTheme,
  sanitizeSwipeGradingEnabled,
  sanitizeThemeMode,
  saveInstitutionSettings,
  saveSwipeGradingEnabled,
  saveThemeMode,
} from '../storage/preferences.ts';
import { appStorageEngine } from '../storage/index.ts';
import {
  migrateSpeakingScoringSession,
  partitionSessionsByArchiveStatus,
} from '../domain/index.ts';
import { RubrikService } from '../services/RubrikService.ts';
import {
  appDomainReducer,
  createInitialAppDomainState,
  extractAppDataState,
  type AppDomainState,
} from './appReducer.ts';

const systemBarsTheme = registerPlugin<{
  setDark(options: { dark: boolean }): Promise<void>;
}>('SystemBarsTheme');

export interface AppStateContextValue {
  // Domain entity state
  classrooms: Classroom[];
  students: Student[];
  rubrics: Rubric[];
  sessions: EvaluationSession[];
  activeSessions: EvaluationSession[];
  filteredRubricsForBuilder: Rubric[];
  rubricCatalogSummaries: ReturnType<
    typeof RubrikService.summarizeRubricCatalogByGradeAndSubject
  >;

  // Selection state
  activeClassId: string;
  activeSessionId: string;
  selectedGradeLevel: string;
  selectedSubject: string;

  // Settings & theme
  institutionSettings: InstitutionSettings;
  themeMode: ThemeMode;
  swipeGradingEnabled: boolean;

  // Persistence status
  isStorageHydrated: boolean;
  recoveryBanner: string | null;
  storageSaveError: string | null;
  dismissRecoveryBanner: () => void;
  dismissStorageSaveError: () => void;
  retryAtomicCommit: () => Promise<void>;

  // Selection actions
  selectClassroom: (classId: string) => void;
  selectSession: (sessionId: string) => void;
  setSelectedGradeLevel: (gradeLevel: string) => void;
  setSelectedSubject: (subject: string) => void;

  // Entity actions
  addClassroom: (classroom: Classroom) => void;
  updateClassroom: (classroom: Classroom) => void;
  deleteClassroom: (classroomId: string) => void;
  addStudents: (students: Student[]) => void;
  updateStudent: (student: Student) => void;
  deleteStudent: (studentId: string) => void;
  saveRubric: (rubric: Rubric) => void;
  deleteRubric: (rubricId: string) => void;
  createSession: (session: EvaluationSession) => void;
  updateSession: (session: EvaluationSession) => void;
  deleteSession: (sessionId: string) => void;
  archiveSession: (sessionId: string, archived: boolean) => void;

  // Settings, migrations, and backup replacement
  updateInstitutionSettings: (nextSettings: InstitutionSettings) => void;
  updateThemeMode: (nextMode: ThemeMode) => void;
  updateSwipeGradingEnabled: (enabled: boolean) => void;
  migrateExistingSpeakingScores: () => Promise<string>;
  replaceAllAppStateFromBackup: (
    restoredState: AppDataState
  ) => Promise<{ ok: boolean; errorMessage?: string }>;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

export const AppStateProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [domainState, dispatch] = useReducer(
    appDomainReducer,
    {
      classrooms: INITIAL_CLASSROOMS,
      students: INITIAL_STUDENTS,
      rubrics: INITIAL_RUBRICS,
      sessions: INITIAL_SESSIONS,
    },
    createInitialAppDomainState
  );

  const [isStorageHydrated, setIsStorageHydrated] = useState(false);
  const [recoveryBanner, setRecoveryBanner] = useState<string | null>(null);
  const [storageSaveError, setStorageSaveError] = useState<string | null>(null);

  const [institutionSettings, setInstitutionSettings] =
    useState<InstitutionSettings>(() => loadInstitutionSettings());
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadThemeMode());
  const [swipeGradingEnabled, setSwipeGradingEnabled] = useState<boolean>(() =>
    loadSwipeGradingEnabled()
  );
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    getSystemPrefersDark()
  );

  const skipNextAutoSaveRef = useRef<boolean>(false);
  const latestDomainStateRef = useRef<AppDomainState>(domainState);
  latestDomainStateRef.current = domainState;

  // OS dark mode media query sync
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleMediaChange = (e: MediaQueryListEvent) => {
      setSystemPrefersDark(e.matches);
    };
    setSystemPrefersDark(mediaQuery.matches);
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleMediaChange);
      return () => mediaQuery.removeEventListener('change', handleMediaChange);
    }
    return undefined;
  }, []);

  // Apply theme mode to DOM & Android native system bars
  useEffect(() => {
    if (typeof document !== 'undefined') {
      const effectiveTheme = resolveEffectiveTheme(
        themeMode,
        systemPrefersDark
      );
      document.documentElement.classList.toggle(
        'dark',
        effectiveTheme === 'dark'
      );
      document.documentElement.dataset.theme = effectiveTheme;
      document.documentElement.dataset.themeMode = themeMode;
      if (
        Capacitor.getPlatform() === 'android' &&
        Capacitor.isNativePlatform()
      ) {
        void systemBarsTheme
          .setDark({ dark: effectiveTheme === 'dark' })
          .catch((error) => {
            console.error(
              'Android sistem çubuklarının teması güncellenemedi:',
              error
            );
          });
      }
    }
  }, [themeMode, systemPrefersDark]);

  // Startup hydration from normalized IndexedDB (v4) + one-time lossless legacy migration
  useEffect(() => {
    let cancelled = false;
    appStorageEngine
      .initialize({
        classrooms: INITIAL_CLASSROOMS,
        students: INITIAL_STUDENTS,
        rubrics: INITIAL_RUBRICS,
        sessions: INITIAL_SESSIONS,
      })
      .then((result) => {
        if (cancelled) return;
        if (result.writeLocked) {
          setStorageSaveError(
            result.error ||
              'Önceki depolama sürümündeki kayıtlar doğrulanamadı. Veri kaybını önlemek için otomatik kayıt duraklatıldı; yedeğinizden geri yükleyebilirsiniz.'
          );
          return;
        }
        skipNextAutoSaveRef.current = true;
        dispatch({
          type: 'HYDRATE_OR_REPLACE',
          state: result.state,
          preserveSelection: false,
        });
        if (result.recoveryNotice) {
          setRecoveryBanner(result.recoveryNotice);
        }
        setStorageSaveError(null);
        setIsStorageHydrated(true);
      })
      .catch((err) => {
        if (cancelled) return;
        const detail =
          err instanceof Error ? err.message : 'Veritabanı başlatılamadı';
        setStorageSaveError(
          `Yerel veritabanı başlatılırken bir hata oluştu (${detail}).`
        );
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Cross-tab BroadcastChannel sync + preference storage event listener
  useEffect(() => {
    const unsubscribeDbSync = appStorageEngine.subscribeToExternalCommits(
      ({ state }) => {
        skipNextAutoSaveRef.current = true;
        dispatch({
          type: 'HYDRATE_OR_REPLACE',
          state,
          preserveSelection: true,
        });
        setRecoveryBanner(
          'Başka bir sekmede yapılan değişiklikler yerel veritabanından otomatik olarak senkronize edildi.'
        );
      }
    );

    const handlePreferenceStorageEvent = (e: StorageEvent) => {
      if (e.key === THEME_MODE_STORAGE_KEY && e.newValue !== null) {
        setThemeMode(sanitizeThemeMode(e.newValue));
        return;
      }
      if (e.key === INSTITUTION_SETTINGS_STORAGE_KEY) {
        setInstitutionSettings(loadInstitutionSettings());
        return;
      }
      if (e.key === SWIPE_GRADING_ENABLED_STORAGE_KEY) {
        setSwipeGradingEnabled(sanitizeSwipeGradingEnabled(e.newValue));
      }
    };

    window.addEventListener('storage', handlePreferenceStorageEvent);
    return () => {
      unsubscribeDbSync();
      window.removeEventListener('storage', handlePreferenceStorageEvent);
    };
  }, []);

  // Entity-level atomic delta commit to normalized IndexedDB (v4)
  const retryAtomicCommit = useCallback(async () => {
    const dataSnapshot = extractAppDataState(latestDomainStateRef.current);
    const res = await appStorageEngine.commitState(dataSnapshot, {
      onSaveError: (errMsg) => setStorageSaveError(errMsg),
    });
    if (!res.ok) {
      setStorageSaveError(
        res.errorMessage || 'Yerel veritabanına kayıt başarısız oldu.'
      );
    } else {
      setStorageSaveError(null);
    }
  }, []);

  useEffect(() => {
    if (!isStorageHydrated) return;
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }
    void retryAtomicCommit();
  }, [
    isStorageHydrated,
    domainState.classrooms,
    domainState.students,
    domainState.rubrics,
    domainState.sessions,
    retryAtomicCommit,
  ]);

  const activeSessions = useMemo(
    () => partitionSessionsByArchiveStatus(domainState.sessions).activeSessions,
    [domainState.sessions]
  );

  const filteredRubricsForBuilder = useMemo(
    () =>
      RubrikService.filterRubricsForSelection(
        domainState.rubrics,
        domainState.selectedGradeLevel,
        domainState.selectedSubject
      ),
    [
      domainState.rubrics,
      domainState.selectedGradeLevel,
      domainState.selectedSubject,
    ]
  );

  const rubricCatalogSummaries = useMemo(
    () =>
      RubrikService.summarizeRubricCatalogByGradeAndSubject(
        domainState.rubrics
      ),
    [domainState.rubrics]
  );

  const updateInstitutionSettings = useCallback(
    (nextSettings: InstitutionSettings) => {
      setInstitutionSettings(saveInstitutionSettings(nextSettings));
    },
    []
  );

  const updateThemeMode = useCallback((nextMode: ThemeMode) => {
    setThemeMode(saveThemeMode(nextMode));
  }, []);

  const updateSwipeGradingEnabled = useCallback((enabled: boolean) => {
    setSwipeGradingEnabled(saveSwipeGradingEnabled(enabled));
  }, []);

  const migrateExistingSpeakingScores = useCallback(async (): Promise<string> => {
    if (!isStorageHydrated) {
      return 'Veriler henüz hazır değil; işlem uygulanmadı.';
    }
    const current = latestDomainStateRef.current;
    const byId = Object.fromEntries(
      current.rubrics.map((rubric) => [rubric.id, rubric])
    );
    const nextSessions = current.sessions.map((session) =>
      migrateSpeakingScoringSession(session, byId)
    );
    const count = nextSessions.filter(
      (session, index) => session !== current.sessions[index]
    ).length;
    if (!count) return 'Geçişe uygun değerlendirme bulunamadı.';

    const result = await appStorageEngine.commitState({
      classrooms: current.classrooms,
      students: current.students,
      rubrics: current.rubrics,
      sessions: nextSessions,
    });
    if (!result.ok) {
      return `Geçiş kaydedilemedi: ${result.errorMessage || 'Veritabanı hatası'}`;
    }
    skipNextAutoSaveRef.current = true;
    dispatch({ type: 'REPLACE_SESSIONS', sessions: nextSessions });
    return `${count} değerlendirme yeni konuşma puanlamasına geçirildi. Her oturumda geri alınabilir.`;
  }, [isStorageHydrated]);

  const replaceAllAppStateFromBackup = useCallback(
    async (
      restoredState: AppDataState
    ): Promise<{ ok: boolean; errorMessage?: string }> => {
      const res = await appStorageEngine.replaceAllState(restoredState, {
        onSaveError: (errMsg) => setStorageSaveError(errMsg),
      });
      if (!res.ok) {
        return {
          ok: false,
          errorMessage:
            res.errorMessage || 'Yedek yerel veritabanına kaydedilemedi.',
        };
      }
      skipNextAutoSaveRef.current = true;
      dispatch({
        type: 'HYDRATE_OR_REPLACE',
        state: restoredState,
        preserveSelection: false,
      });
      setStorageSaveError(null);
      setIsStorageHydrated(true);
      return { ok: true };
    },
    []
  );

  const selectClassroom = useCallback(
    (classId: string) => dispatch({ type: 'SELECT_CLASSROOM', classId }),
    []
  );
  const selectSession = useCallback(
    (sessionId: string) => dispatch({ type: 'SELECT_SESSION', sessionId }),
    []
  );
  const setSelectedGradeLevel = useCallback(
    (gradeLevel: string) =>
      dispatch({ type: 'SET_GRADE_LEVEL', gradeLevel }),
    []
  );
  const setSelectedSubject = useCallback(
    (subject: string) => dispatch({ type: 'SET_SUBJECT', subject }),
    []
  );
  const addClassroom = useCallback(
    (classroom: Classroom) => dispatch({ type: 'ADD_CLASSROOM', classroom }),
    []
  );
  const updateClassroom = useCallback(
    (classroom: Classroom) => dispatch({ type: 'UPDATE_CLASSROOM', classroom }),
    []
  );
  const deleteClassroom = useCallback(
    (classroomId: string) =>
      dispatch({ type: 'DELETE_CLASSROOM', classroomId }),
    []
  );
  const addStudents = useCallback(
    (students: Student[]) => dispatch({ type: 'ADD_STUDENTS', students }),
    []
  );
  const updateStudent = useCallback(
    (student: Student) => dispatch({ type: 'UPDATE_STUDENT', student }),
    []
  );
  const deleteStudent = useCallback(
    (studentId: string) => dispatch({ type: 'DELETE_STUDENT', studentId }),
    []
  );
  const saveRubric = useCallback(
    (rubric: Rubric) => dispatch({ type: 'SAVE_RUBRIC', rubric }),
    []
  );
  const deleteRubric = useCallback(
    (rubricId: string) => dispatch({ type: 'DELETE_RUBRIC', rubricId }),
    []
  );
  const createSession = useCallback(
    (session: EvaluationSession) =>
      dispatch({ type: 'CREATE_SESSION', session }),
    []
  );
  const updateSession = useCallback(
    (session: EvaluationSession) =>
      dispatch({ type: 'UPDATE_SESSION', session }),
    []
  );
  const deleteSession = useCallback(
    (sessionId: string) => dispatch({ type: 'DELETE_SESSION', sessionId }),
    []
  );
  const archiveSession = useCallback(
    (sessionId: string, archived: boolean) =>
      dispatch({ type: 'ARCHIVE_SESSION', sessionId, archived }),
    []
  );
  const dismissRecoveryBanner = useCallback(() => setRecoveryBanner(null), []);
  const dismissStorageSaveError = useCallback(
    () => setStorageSaveError(null),
    []
  );

  const contextValue = useMemo<AppStateContextValue>(
    () => ({
      classrooms: domainState.classrooms,
      students: domainState.students,
      rubrics: domainState.rubrics,
      sessions: domainState.sessions,
      activeSessions,
      filteredRubricsForBuilder,
      rubricCatalogSummaries,
      activeClassId: domainState.activeClassId,
      activeSessionId: domainState.activeSessionId,
      selectedGradeLevel: domainState.selectedGradeLevel,
      selectedSubject: domainState.selectedSubject,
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
      replaceAllAppStateFromBackup,
    }),
    [
      domainState,
      activeSessions,
      filteredRubricsForBuilder,
      rubricCatalogSummaries,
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
      replaceAllAppStateFromBackup,
    ]
  );

  return (
    <AppStateContext.Provider value={contextValue}>
      {children}
    </AppStateContext.Provider>
  );
};

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error('useAppState must be used inside <AppStateProvider>');
  }
  return ctx;
}
