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
  Settings,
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
import { formatCompactError } from '../utils/compactUiText.ts';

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
    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="border-b border-[var(--ink-rule)] pb-4 flex items-center gap-2.5">
        <span className="w-8 h-8 rounded-[4px] bg-[var(--accent-stamp-soft)] border border-[var(--accent-stamp-rule)] text-[var(--accent-stamp)] flex items-center justify-center shrink-0">
          <Settings className="w-4 h-4" />
        </span>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--ink-primary)] tracking-tight">
          Ayarlar
        </h1>
      </div>

      {saveNotice && (
        <div
          role="status"
          aria-live="polite"
          data-testid="settings-save-notice"
          className="ink-notice-pine px-3.5 py-2.5 text-xs font-semibold flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-1.5">
            <Check className="w-4 h-4 shrink-0" />
            <span>{saveNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveNotice(null)}
            aria-label="Kapat"
            className="p-1 opacity-75 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tema & Kaydırma Anahtarları */}
      <section
        aria-label="Görünüm"
        data-testid="settings-theme-card"
        className="folio-sheet divide-y divide-[var(--ink-rule)]"
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-[var(--ink-primary)]">
            {isDarkMode ? (
              <Moon className="w-4 h-4 text-[var(--accent-stamp)]" />
            ) : (
              <Sun className="w-4 h-4 text-[var(--accent-ochre)]" />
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
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-[4px] border transition-colors cursor-pointer ${
              isDarkMode
                ? 'bg-[var(--accent-stamp)] border-[var(--accent-stamp-hover)]'
                : 'bg-[var(--paper-recessed)] border-[var(--ink-rule-strong)]'
            }`}
          >
            <span
              className={`theme-switch-thumb inline-flex h-6 w-6 transform items-center justify-center rounded-[2px] bg-[var(--paper-sheet)] text-[var(--ink-primary)] border border-[var(--ink-rule)] transition-transform ${
                isDarkMode ? 'translate-x-7' : 'translate-x-0.5'
              }`}
            >
              {isDarkMode ? (
                <Moon className="w-3.5 h-3.5 text-[var(--accent-stamp)]" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-[var(--accent-ochre)]" />
              )}
            </span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-[var(--ink-primary)]">
            <Monitor className="w-4 h-4 text-[var(--ink-muted)]" />
            <span>Sistem</span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={isSystemMode}
            aria-label="Cihaz Ayarı"
            data-testid="settings-system-theme-toggle"
            onClick={handleToggleSystemMode}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-[4px] border transition-colors cursor-pointer ${
              isSystemMode
                ? 'bg-[var(--accent-stamp)] border-[var(--accent-stamp-hover)]'
                : 'bg-[var(--paper-recessed)] border-[var(--ink-rule-strong)]'
            }`}
          >
            <span
              className={`theme-switch-thumb inline-flex h-6 w-6 transform items-center justify-center rounded-[2px] bg-[var(--paper-sheet)] text-[var(--ink-primary)] border border-[var(--ink-rule)] transition-transform ${
                isSystemMode ? 'translate-x-7' : 'translate-x-0.5'
              }`}
            >
              <Monitor
                className={`w-3.5 h-3.5 ${
                  isSystemMode
                    ? 'text-[var(--accent-stamp)]'
                    : 'text-[var(--ink-muted)]'
                }`}
              />
            </span>
          </button>
        </div>

        <div
          data-testid="settings-swipe-grading-card"
          className="flex items-center justify-between gap-4 px-5 py-4"
        >
          <div className="flex items-center gap-2.5 text-sm font-semibold text-[var(--ink-primary)]">
            <Layers className="w-4 h-4 text-[var(--accent-stamp)]" />
            <span>Kaydır</span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={activeSwipeGradingEnabled}
            aria-label="Kart Kaydırma Modu"
            data-testid="settings-swipe-grading-toggle"
            onClick={handleToggleSwipeGrading}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-[4px] border transition-colors cursor-pointer ${
              activeSwipeGradingEnabled
                ? 'bg-[var(--ink-primary)] border-[var(--ink-primary)]'
                : 'bg-[var(--paper-recessed)] border-[var(--ink-rule-strong)]'
            }`}
          >
            <span
              className={`theme-switch-thumb inline-flex h-6 w-6 transform items-center justify-center rounded-[2px] bg-[var(--paper-sheet)] text-[var(--ink-primary)] border border-[var(--ink-rule)] transition-transform ${
                activeSwipeGradingEnabled ? 'translate-x-7' : 'translate-x-0.5'
              }`}
            >
              <Layers
                className={`w-3.5 h-3.5 ${
                  activeSwipeGradingEnabled
                    ? 'text-[var(--ink-primary)]'
                    : 'text-[var(--ink-muted)]'
                }`}
              />
            </span>
          </button>
        </div>
      </section>

      {onMigrateSpeakingScores && (
        <section className="folio-sheet px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-semibold text-[var(--ink-primary)]">
            Konuşma
          </span>
          <div className="flex items-center gap-3">
            {migrationNotice && (
              <span
                role="status"
                className="text-xs font-medium text-[var(--ink-secondary)]"
              >
                {migrationNotice}
              </span>
            )}
            <button
              type="button"
              disabled={migrationBusy}
              className="ink-btn-primary px-3.5 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              onClick={async () => {
                setMigrationBusy(true);
                try {
                  setMigrationNotice(
                    formatCompactError(await onMigrateSpeakingScores(), 'Tamam')
                  );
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
      <form onSubmit={handleSubmit} className="folio-sheet p-5 space-y-4">
        <div className="space-y-3">
          <div className="relative flex items-center">
            <label htmlFor="settings-school-name" className="sr-only">
              Okul
            </label>
            <Building2 className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 pointer-events-none" />
            <input
              id="settings-school-name"
              data-testid="settings-school-name-input"
              type="text"
              maxLength={160}
              value={schoolName}
              onChange={(e) => handleFieldChange('schoolName', e.target.value)}
              onBlur={() => handleFieldBlur('schoolName')}
              placeholder="Okul"
              className="ink-input w-full pl-10 pr-3.5 py-2.5 text-sm font-medium"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative flex items-center">
              <label htmlFor="settings-teacher-name" className="sr-only">
                Öğretmen
              </label>
              <UserCheck className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 pointer-events-none" />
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
                className="ink-input w-full pl-10 pr-3.5 py-2.5 text-sm font-medium"
              />
            </div>

            <div className="relative flex items-center">
              <label htmlFor="settings-principal-name" className="sr-only">
                Müdür
              </label>
              <Award className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 pointer-events-none" />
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
                className="ink-input w-full pl-10 pr-3.5 py-2.5 text-sm font-medium"
              />
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-[var(--ink-rule)] flex items-center justify-between gap-3">
          <button
            type="button"
            data-testid="settings-reset-button"
            onClick={handleReset}
            aria-label="Temizle"
            className="w-9 h-9 ink-btn-secondary inline-flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="submit"
            data-testid="settings-save-button"
            className="ink-btn-stamp px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Kaydet</span>
          </button>
        </div>
      </form>
    </div>
  );
};
