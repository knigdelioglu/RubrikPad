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
        message: res.errorMessage || 'Hata',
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
        setBackupBanner({ type: 'error', message: result.message || 'Hata' });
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
      setBackupBanner({ type: 'error', message: result.message || 'Hata' });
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
          message: parsed.message || 'Hata',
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
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-900" />
            <h2 className="text-base font-bold text-slate-900">Yedek</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs flex items-center justify-between gap-2">
          <span className="font-mono-num font-bold text-slate-500 shrink-0">
            SHA-256
          </span>
          <span className="font-mono-num font-semibold text-slate-900 truncate">
            {currentChecksum}
          </span>
        </div>

        {backupBanner && (
          <div
            role="alert"
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2 ${
              backupBanner.type === 'success'
                ? 'bg-slate-100 text-slate-900 border border-slate-300'
                : backupBanner.type === 'info'
                ? 'bg-amber-50 text-amber-950 border border-amber-200'
                : 'bg-red-50 text-red-900 border border-red-200'
            }`}
          >
            {backupBanner.type === 'success' ? (
              <Check className="w-4 h-4 text-blue-900 shrink-0" />
            ) : backupBanner.type === 'info' ? (
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
            )}
            <span className="min-w-0 break-all">{backupBanner.message}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => void handleExportVerifiedBackup()}
            disabled={isSavingBackup}
            className="p-3 rounded-xl bg-blue-900 hover:bg-blue-950 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isSavingBackup ? '...' : 'İndir'}</span>
          </button>

          {isNativeAndroid ? (
            <button
              type="button"
              onClick={() => void handleNativeSafRestore('verified')}
              className="p-3 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Yükle</span>
            </button>
          ) : (
            <label className="p-3 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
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

        <div className="px-3 py-2 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-2 text-xs">
          <span className="font-mono-num font-bold text-amber-950">v1/v2</span>
          {isNativeAndroid ? (
            <button
              type="button"
              onClick={() => void handleNativeSafRestore('legacy')}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 text-amber-950 border border-amber-300 font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Aktar</span>
            </button>
          ) : (
            <label className="px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 text-amber-950 border border-amber-300 font-bold flex items-center gap-1.5 cursor-pointer shrink-0">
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
