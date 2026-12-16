import React, { useState, useEffect } from 'react';
import {
  Building2,
  UserCheck,
  Award,
  Check,
  RotateCcw,
  Moon,
  Sun,
  Monitor,
  Layers,
  X,
} from 'lucide-react';
import type { InstitutionSettings, ThemeMode } from '../types.ts';
import {
  sanitizeInstitutionSettings,
  loadThemeMode,
  saveThemeMode,
  loadSwipeGradingEnabled,
  saveSwipeGradingEnabled,
  getSystemPrefersDark,
  resolveEffectiveTheme,
} from '../storage/preferences.ts';

interface SettingsPanelProps {
  institutionSettings: InstitutionSettings;
  onUpdateSettings: (nextSettings: InstitutionSettings) => void;
  themeMode?: ThemeMode;
  onUpdateThemeMode?: (nextMode: ThemeMode) => void;
  swipeGradingEnabled?: boolean;
  onUpdateSwipeGradingEnabled?: (enabled: boolean) => void;
  onMigrateSpeakingScores?: () => Promise<string>;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  institutionSettings,
  onUpdateSettings,
  themeMode: controlledThemeMode,
  onUpdateThemeMode,
  swipeGradingEnabled: controlledSwipeGradingEnabled,
  onUpdateSwipeGradingEnabled,
  onMigrateSpeakingScores,
}) => {
  const [schoolName, setSchoolName] = useState<string>(
    institutionSettings.schoolName
  );
  const [teacherName, setTeacherName] = useState<string>(
    institutionSettings.teacherName
  );
  const [principalName, setPrincipalName] = useState<string>(
    institutionSettings.principalName
  );
  const [localThemeMode, setLocalThemeMode] = useState<ThemeMode>(() =>
    loadThemeMode()
  );
  const [localSwipeGradingEnabled, setLocalSwipeGradingEnabled] =
    useState<boolean>(() => loadSwipeGradingEnabled());
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    getSystemPrefersDark()
  );
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [migrationBusy, setMigrationBusy] = useState(false);
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);

  const activeThemeMode: ThemeMode = controlledThemeMode ?? localThemeMode;
  const activeSwipeGradingEnabled: boolean =
    controlledSwipeGradingEnabled ?? localSwipeGradingEnabled;
  const effectiveTheme = resolveEffectiveTheme(
    activeThemeMode,
    systemPrefersDark
  );
  const isDarkMode = effectiveTheme === 'dark';
  const isSystemMode = activeThemeMode === 'system';

  useEffect(() => {
    setSchoolName((prev) =>
      sanitizeInstitutionSettings({
        schoolName: prev,
        teacherName: '',
        principalName: '',
      }).schoolName === institutionSettings.schoolName
        ? prev
        : institutionSettings.schoolName
    );
    setTeacherName((prev) =>
      sanitizeInstitutionSettings({
        schoolName: '',
        teacherName: prev,
        principalName: '',
      }).teacherName === institutionSettings.teacherName
        ? prev
        : institutionSettings.teacherName
    );
    setPrincipalName((prev) =>
      sanitizeInstitutionSettings({
        schoolName: '',
        teacherName: '',
        principalName: prev,
      }).principalName === institutionSettings.principalName
        ? prev
        : institutionSettings.principalName
    );
  }, [
    institutionSettings.schoolName,
    institutionSettings.teacherName,
    institutionSettings.principalName,
  ]);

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

  const handleSetThemeMode = (nextMode: ThemeMode) => {
    if (onUpdateThemeMode) {
      onUpdateThemeMode(nextMode);
      return;
    }
    const saved = saveThemeMode(nextMode);
    setLocalThemeMode(saved);
    if (typeof document !== 'undefined') {
      const nextEffective = resolveEffectiveTheme(saved, systemPrefersDark);
      document.documentElement.classList.toggle(
        'dark',
        nextEffective === 'dark'
      );
      document.documentElement.dataset.theme = nextEffective;
      document.documentElement.dataset.themeMode = saved;
    }
  };

  const handleToggleDarkMode = () => {
    handleSetThemeMode(isDarkMode ? 'light' : 'dark');
  };

  const handleToggleSystemMode = () => {
    if (isSystemMode) {
      handleSetThemeMode(isDarkMode ? 'dark' : 'light');
    } else {
      handleSetThemeMode('system');
    }
  };

  const handleToggleSwipeGrading = () => {
    const nextValue = !activeSwipeGradingEnabled;
    if (onUpdateSwipeGradingEnabled) {
      onUpdateSwipeGradingEnabled(nextValue);
      return;
    }
    const saved = saveSwipeGradingEnabled(nextValue);
    setLocalSwipeGradingEnabled(saved);
  };

  const handleFieldChange = (
    field: keyof InstitutionSettings,
    rawValue: string
  ) => {
    if (field === 'schoolName') setSchoolName(rawValue);
    if (field === 'teacherName') setTeacherName(rawValue);
    if (field === 'principalName') setPrincipalName(rawValue);

    const next = sanitizeInstitutionSettings({
      schoolName: field === 'schoolName' ? rawValue : schoolName,
      teacherName: field === 'teacherName' ? rawValue : teacherName,
      principalName: field === 'principalName' ? rawValue : principalName,
    });
    onUpdateSettings(next);
  };

  const handleFieldBlur = (field: keyof InstitutionSettings) => {
    const cleaned = sanitizeInstitutionSettings({
      schoolName,
      teacherName,
      principalName,
    });
    if (field === 'schoolName') setSchoolName(cleaned.schoolName);
    if (field === 'teacherName') setTeacherName(cleaned.teacherName);
    if (field === 'principalName') setPrincipalName(cleaned.principalName);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeInstitutionSettings({
      schoolName,
      teacherName,
      principalName,
    });
    setSchoolName(cleaned.schoolName);
    setTeacherName(cleaned.teacherName);
    setPrincipalName(cleaned.principalName);
    onUpdateSettings(cleaned);
    setSaveNotice('Kaydedildi');
    setTimeout(() => {
      setSaveNotice((prev) => (prev === 'Kaydedildi' ? null : prev));
    }, 3000);
  };

  const handleReset = () => {
    setSchoolName('');
    setTeacherName('');
    setPrincipalName('');
    onUpdateSettings({
      schoolName: '',
      teacherName: '',
      principalName: '',
    });
    setSaveNotice('Temizlendi');
  };

  return (
    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
        Ayarlar
      </h1>

      {saveNotice && (
        <div
          role="status"
          aria-live="polite"
          data-testid="settings-save-notice"
          className="bg-emerald-50 border border-emerald-200 text-emerald-950 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-1.5">
            <Check className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{saveNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveNotice(null)}
            aria-label="Kapat"
            className="p-1 text-emerald-800 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tema & Kaydırma Anahtarları */}
      <section
        aria-label="Görünüm"
        data-testid="settings-theme-card"
        className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 shadow-xs"
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900">
            {isDarkMode ? (
              <Moon className="w-4 h-4 text-blue-600" />
            ) : (
              <Sun className="w-4 h-4 text-amber-600" />
            )}
            <span>Koyu</span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={isDarkMode}
            aria-label="Gece Modu"
            data-testid="settings-dark-mode-toggle"
            onClick={handleToggleDarkMode}
            className={`relative inline-flex h-8 w-15 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
              isDarkMode
                ? 'bg-blue-600 border-blue-400'
                : 'bg-slate-200 border-slate-300'
            }`}
          >
            <span
              className={`theme-switch-thumb inline-flex h-6 w-6 transform items-center justify-center rounded-full bg-white text-slate-900 shadow-xs transition-transform ${
                isDarkMode ? 'translate-x-7.5' : 'translate-x-1'
              }`}
            >
              {isDarkMode ? (
                <Moon className="w-3.5 h-3.5 text-blue-700" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-amber-600" />
              )}
            </span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900">
            <Monitor className="w-4 h-4 text-slate-500" />
            <span>Sistem</span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={isSystemMode}
            aria-label="Cihaz Ayarı"
            data-testid="settings-system-theme-toggle"
            onClick={handleToggleSystemMode}
            className={`relative inline-flex h-8 w-15 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
              isSystemMode
                ? 'bg-blue-600 border-blue-400'
                : 'bg-slate-200 border-slate-300'
            }`}
          >
            <span
              className={`theme-switch-thumb inline-flex h-6 w-6 transform items-center justify-center rounded-full bg-white text-slate-900 shadow-xs transition-transform ${
                isSystemMode ? 'translate-x-7.5' : 'translate-x-1'
              }`}
            >
              <Monitor
                className={`w-3.5 h-3.5 ${
                  isSystemMode ? 'text-blue-700' : 'text-slate-600'
                }`}
              />
            </span>
          </button>
        </div>

        <div
          data-testid="settings-swipe-grading-card"
          className="flex items-center justify-between gap-4 px-5 py-4"
        >
          <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900">
            <Layers className="w-4 h-4 text-blue-900" />
            <span>Kaydır</span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={activeSwipeGradingEnabled}
            aria-label="Kart Kaydırma Modu"
            data-testid="settings-swipe-grading-toggle"
            onClick={handleToggleSwipeGrading}
            className={`relative inline-flex h-8 w-15 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
              activeSwipeGradingEnabled
                ? 'bg-blue-900 border-blue-950'
                : 'bg-slate-200 border-slate-300'
            }`}
          >
            <span
              className={`theme-switch-thumb inline-flex h-6 w-6 transform items-center justify-center rounded-full bg-white text-slate-900 shadow-xs transition-transform ${
                activeSwipeGradingEnabled ? 'translate-x-7.5' : 'translate-x-1'
              }`}
            >
              <Layers
                className={`w-3.5 h-3.5 ${
                  activeSwipeGradingEnabled ? 'text-blue-900' : 'text-slate-500'
                }`}
              />
            </span>
          </button>
        </div>
      </section>

      {onMigrateSpeakingScores && (
        <section className="rounded-2xl border border-slate-200 bg-white px-5 py-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <span className="text-sm font-bold text-slate-900">Konuşma</span>
          <div className="flex items-center gap-3">
            {migrationNotice && (
              <span role="status" className="text-xs font-medium text-slate-600">
                {migrationNotice}
              </span>
            )}
            <button
              type="button"
              disabled={migrationBusy}
              className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
              onClick={async () => {
                setMigrationBusy(true);
                try {
                  setMigrationNotice(await onMigrateSpeakingScores());
                } catch {
                  setMigrationNotice('Hata');
                } finally {
                  setMigrationBusy(false);
                }
              }}
            >
              {migrationBusy ? '...' : 'Güncelle'}
            </button>
          </div>
        </section>
      )}

      {/* Kurum Bilgileri */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4"
      >
        <div className="space-y-3">
          <div className="relative flex items-center">
            <label htmlFor="settings-school-name" className="sr-only">
              Okul
            </label>
            <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
            <input
              id="settings-school-name"
              data-testid="settings-school-name-input"
              type="text"
              maxLength={160}
              value={schoolName}
              onChange={(e) => handleFieldChange('schoolName', e.target.value)}
              onBlur={() => handleFieldBlur('schoolName')}
              placeholder="Okul"
              className="w-full pl-10 pr-3.5 py-2.5 text-sm font-medium bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative flex items-center">
              <label htmlFor="settings-teacher-name" className="sr-only">
                Öğretmen
              </label>
              <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
              <input
                id="settings-teacher-name"
                data-testid="settings-teacher-name-input"
                type="text"
                maxLength={120}
                value={teacherName}
                onChange={(e) =>
                  handleFieldChange('teacherName', e.target.value)
                }
                onBlur={() => handleFieldBlur('teacherName')}
                placeholder="Öğretmen"
                className="w-full pl-10 pr-3.5 py-2.5 text-sm font-medium bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <div className="relative flex items-center">
              <label htmlFor="settings-principal-name" className="sr-only">
                Müdür
              </label>
              <Award className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
              <input
                id="settings-principal-name"
                data-testid="settings-principal-name-input"
                type="text"
                maxLength={120}
                value={principalName}
                onChange={(e) =>
                  handleFieldChange('principalName', e.target.value)
                }
                onBlur={() => handleFieldBlur('principalName')}
                placeholder="Müdür"
                className="w-full pl-10 pr-3.5 py-2.5 text-sm font-medium bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-3">
          <button
            type="button"
            data-testid="settings-reset-button"
            onClick={handleReset}
            aria-label="Temizle"
            className="w-9 h-9 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl inline-flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="submit"
            data-testid="settings-save-button"
            className="px-4 py-2 text-xs font-bold text-white bg-blue-900 hover:bg-blue-950 rounded-xl inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Check className="w-4 h-4" />
            <span>Kaydet</span>
          </button>
        </div>
      </form>
    </div>
  );
};
