import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Download,
  ShieldCheck,
  Upload,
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
        message: res.errorMessage || 'Yedek yerel veritabanına kaydedilemedi.',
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
        setBackupBanner({ type: 'success', message: result.message });
      } else if (result.status === 'cancelled') {
        setBackupBanner({ type: 'info', message: result.message });
      } else {
        setBackupBanner({ type: 'error', message: result.message });
      }
    } catch {
      setBackupBanner({
        type: 'error',
        message: 'Yedek dosyası kaydedilirken beklenmeyen bir hata oluştu.',
      });
    } finally {
      setIsSavingBackup(false);
    }
  };

  const handleNativeSafRestore = async (mode: 'verified' | 'legacy') => {
    setBackupBanner(null);
    const result = await restoreBackupViaAndroidSaf({ mode });
    if (result.status === 'restored' && result.state) {
      await applyRestoredBackupState(result.state, result.message);
    } else if (result.status === 'cancelled') {
      setBackupBanner({ type: 'info', message: result.message });
    } else {
      setBackupBanner({ type: 'error', message: result.message });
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
        message: `Yedek dosyası boyutu güvenli sınırı (${Math.round(
          MAX_BACKUP_JSON_BYTES / (1024 * 1024)
        )} MB) aşıyor.`,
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
          message:
            parsed.message ||
            (mode === 'legacy'
              ? 'Eski sürüm yedek aktarma işlemi başarısız oldu.'
              : 'Yedek doğrulaması başarısız oldu.'),
        });
        return;
      }
      await applyRestoredBackupState(parsed.state, parsed.message);
    } catch {
      setBackupBanner({
        type: 'error',
        message:
          mode === 'legacy'
            ? 'Eski sürüm yedek dosyası okunurken bir hata oluştu.'
            : 'Yedek dosyası okunurken bir hata oluştu.',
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
      aria-label="Veri Güvenliği, Doğrulanabilir Yedekleme ve Geri Yükleme"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-900" />
            <h2 className="text-base font-bold text-slate-900">
              Yedekle ve Geri Yükle
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            Kapat
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-700 shrink-0">
              Bütünlük Özeti (SHA-256):
            </span>
            <span
              className="font-mono-num font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-300 truncate max-w-[240px]"
              title={currentChecksum}
            >
              {currentChecksum}
            </span>
          </div>
        </div>

        {backupBanner && (
          <div
            role="alert"
            className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => void handleExportVerifiedBackup()}
            disabled={isSavingBackup}
            className="p-3.5 rounded-xl bg-blue-900 hover:bg-blue-950 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>
              {isSavingBackup ? 'Konum Seçiliyor...' : 'Yedek İndir (.json)'}
            </span>
          </button>

          {isNativeAndroid ? (
            <button
              type="button"
              onClick={() => void handleNativeSafRestore('verified')}
              className="p-3.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer text-center"
            >
              <Upload className="w-4 h-4" />
              <span>Yedek Geri Yükle</span>
            </button>
          ) : (
            <label className="p-3.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer text-center">
              <Upload className="w-4 h-4" />
              <span>Yedek Geri Yükle</span>
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleImportFile(e, 'verified')}
                className="hidden"
              />
            </label>
          )}
        </div>

        <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-2 text-xs">
          <span className="font-bold text-amber-950">
            Eski Sürüm (v1/v2) Yedek:
          </span>
          {isNativeAndroid ? (
            <button
              type="button"
              onClick={() => void handleNativeSafRestore('legacy')}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-amber-100 text-amber-950 border border-amber-300 font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Eski Yedek Aktar</span>
            </button>
          ) : (
            <label className="px-3 py-1.5 rounded-lg bg-white hover:bg-amber-100 text-amber-950 border border-amber-300 font-bold flex items-center gap-1.5 cursor-pointer shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>Eski Yedek Aktar</span>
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
