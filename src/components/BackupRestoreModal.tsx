import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Download,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  MAX_BACKUP_JSON_BYTES,
  createVerifiedBackupBundle,
} from '../storage/backupChecksum.ts';
import type { AppDataState } from '../storage/types.ts';
import {
  detectNativeAndroidEnvironment,
  parseAndVerifyRestoredBackupText,
  restoreBackupViaAndroidSaf,
  saveVerifiedBackupFile,
} from '../utils/backupFileService.ts';
import { useAppState } from '../state/index.ts';
import { formatCompactError } from '../utils/compactUiText.ts';

interface BackupRestoreModalProps {
  onClose: () => void;
}

export const BackupRestoreModal: React.FC<BackupRestoreModalProps> = ({
  onClose,
}) => {
  const {
    classrooms,
    students,
    rubrics,
    sessions,
    replaceAllAppStateFromBackup,
  } = useAppState();

  const [isSavingBackup, setIsSavingBackup] = useState(false);
  const [backupBanner, setBackupBanner] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const currentChecksum = useMemo(
    () =>
      createVerifiedBackupBundle({
        classrooms,
        students,
        rubrics,
        sessions,
      }).checksum,
    [classrooms, students, rubrics, sessions]
  );

  const applyRestoredBackupState = async (
    restoredState: AppDataState,
    successMessage: string
  ) => {
    const res = await replaceAllAppStateFromBackup(restoredState);
    if (!res.ok) {
      setBackupBanner({
        type: 'error',
        message: formatCompactError(res.errorMessage, 'Hata'),
      });
      return;
    }
    setBackupBanner({
      type: 'success',
      message: successMessage,
    });
  };

  const handleExportVerifiedBackup = async () => {
    if (isSavingBackup) return;
    setIsSavingBackup(true);
    setBackupBanner(null);
    try {
      const result = await saveVerifiedBackupFile({
        classrooms,
        students,
        rubrics,
        sessions,
      });

      if (result.status === 'saved') {
        setBackupBanner({ type: 'success', message: 'Kaydedildi' });
      } else if (result.status === 'cancelled') {
        setBackupBanner({ type: 'info', message: 'İptal' });
      } else {
        setBackupBanner({
          type: 'error',
          message: formatCompactError(result.message, 'Hata'),
        });
      }
    } catch {
      setBackupBanner({
        type: 'error',
        message: 'Hata',
      });
    } finally {
      setIsSavingBackup(false);
    }
  };

  const handleNativeSafRestore = async (mode: 'verified' | 'legacy') => {
    setBackupBanner(null);
    const result = await restoreBackupViaAndroidSaf({ mode });
    if (result.status === 'restored' && result.state) {
      await applyRestoredBackupState(result.state, 'Yüklendi');
    } else if (result.status === 'cancelled') {
      setBackupBanner({ type: 'info', message: 'İptal' });
    } else {
      setBackupBanner({
        type: 'error',
        message: formatCompactError(result.message, 'Hata'),
      });
    }
  };

  const handleImportFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    mode: 'verified' | 'legacy'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_BACKUP_JSON_BYTES) {
      setBackupBanner({
        type: 'error',
        message: `>${Math.round(MAX_BACKUP_JSON_BYTES / (1024 * 1024))} MB`,
      });
      e.target.value = '';
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseAndVerifyRestoredBackupText(text, mode, file.name);
      if (parsed.status !== 'restored' || !parsed.state) {
        setBackupBanner({
          type: 'error',
          message: formatCompactError(parsed.message, 'Hata'),
        });
        return;
      }
      await applyRestoredBackupState(parsed.state, 'Yüklendi');
    } catch {
      setBackupBanner({
        type: 'error',
        message: 'Hata',
      });
    } finally {
      e.target.value = '';
    }
  };

  const isNativeAndroid = detectNativeAndroidEnvironment();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Yedek"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="folio-modal max-w-md w-full p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-[var(--ink-rule)] pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[var(--accent-stamp)]" />
            <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
              Yedek
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] rounded-[3px] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="folio-inset px-3 py-2 text-xs flex items-center justify-between gap-2">
          <span className="font-mono-num font-semibold text-[var(--ink-muted)] shrink-0">
            SHA-256
          </span>
          <span className="font-mono-num font-semibold text-[var(--ink-primary)] truncate">
            {currentChecksum}
          </span>
        </div>

        {backupBanner && (
          <div
            role="alert"
            className={`px-3 py-2 text-xs font-semibold flex items-center gap-2 ${
              backupBanner.type === 'success'
                ? 'ink-notice-pine'
                : backupBanner.type === 'info'
                ? 'ink-notice-ochre'
                : 'ink-notice-carmine'
            }`}
          >
            {backupBanner.type === 'success' ? (
              <Check className="w-4 h-4 shrink-0" />
            ) : backupBanner.type === 'info' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span className="min-w-0 break-all">{backupBanner.message}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => void handleExportVerifiedBackup()}
            disabled={isSavingBackup}
            className="ink-btn-stamp p-3 disabled:opacity-60 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isSavingBackup ? '...' : 'İndir'}</span>
          </button>

          {isNativeAndroid ? (
            <button
              type="button"
              onClick={() => void handleNativeSafRestore('verified')}
              className="ink-btn-primary p-3 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Yükle</span>
            </button>
          ) : (
            <label className="ink-btn-primary p-3 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>Yükle</span>
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleImportFile(e, 'verified')}
                className="hidden"
              />
            </label>
          )}
        </div>

        <div className="px-3 py-2 ink-notice-ochre flex items-center justify-between gap-2 text-xs">
          <span className="font-mono-num font-bold">v1/v2</span>
          {isNativeAndroid ? (
            <button
              type="button"
              onClick={() => void handleNativeSafRestore('legacy')}
              className="ink-btn-secondary px-2.5 py-1 font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Aktar</span>
            </button>
          ) : (
            <label className="ink-btn-secondary px-2.5 py-1 font-semibold flex items-center gap-1.5 cursor-pointer shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>Aktar</span>
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleImportFile(e, 'legacy')}
                className="hidden"
              />
            </label>
          )}
        </div>
      </div>
    </div>
  );
};
