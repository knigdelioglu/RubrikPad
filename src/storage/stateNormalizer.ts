import type {
  Classroom,
  EvaluationSession,
  Rubric,
  Student,
  VerifiedBackupBundle,
} from '../types.ts';
import { isScoreAssigned } from '../domain/rubricMigration.ts';
import type { AppDataState } from './types.ts';
import {
  migrateV2ToV3,
  normalizeAndMigrateState,
  stripSyntheticSeedEntities,
} from './schemaMigration.ts';
import {
  CURRENT_SCHEMA_VERSION,
  computePayloadChecksum,
  createVerifiedBackupBundle,
  verifyAndParseBackupBundle,
} from './backupChecksum.ts';

export { migrateV2ToV3, normalizeAndMigrateState, stripSyntheticSeedEntities };

// Legacy v1/v2/v3 storage key constants — isolated strictly at the migration boundary
export const STORAGE_KEY = 'rubrikpad_state_v3';
export const LEGACY_V3_ROLLBACK_KEY = 'rubrikpad_state_v3_rollback_backup';
export const STORAGE_CONFLICT_BACKUP_KEY = 'rubrikpad_state_v3_conflict_backup';
export const PRE_RESET_ROLLBACK_KEY = 'rubrikpad_state_v3_pre_reset_backup';
export const LOCALSTORAGE_QUARANTINE_KEY = 'rubrikpad_quarantine_v3_backup';
export const INDEXEDDB_QUARANTINE_KEY = 'rubrikpad_quarantine_idb_backup';
export const LEGACY_V2_BUNDLE_KEY = 'rubrikpad_state_v2';
export const LEGACY_V2_KEYS = {
  classrooms: [
    'rubrikpad_classrooms_v2',
    'rubrikpad_classrooms_v1',
    'rubrikpad_classrooms',
  ],
  students: [
    'rubrikpad_students_v2',
    'rubrikpad_students_v1',
    'rubrikpad_students',
  ],
  rubrics: ['rubrikpad_rubrics_v2', 'rubrikpad_rubrics_v1', 'rubrikpad_rubrics'],
  sessions: [
    'rubrikpad_sessions_v2',
    'rubrikpad_sessions_v1',
    'rubrikpad_sessions',
  ],
} as const;

const LEGACY_IDB_NAME = 'RubrikPadTransactionalDB';
const LEGACY_IDB_STORE = 'app_state_tx';

// In-memory legacy snapshot holders for Node unit tests (no native window.indexedDB)
let memoryLegacyIdbSnapshot: string | null = null;
let memoryV3RollbackSnapshot: string | null = null;
let memoryConflictBackupSnapshot: string | null = null;
let memoryIndexedDbQuarantineSnapshot: string | null = null;

export function __clearMemoryIndexedDbForTests(): void {
  memoryLegacyIdbSnapshot = null;
  memoryV3RollbackSnapshot = null;
  memoryConflictBackupSnapshot = null;
  memoryIndexedDbQuarantineSnapshot = null;
}

export function __setMemoryIndexedDbSnapshotForTests(raw: string | null): void {
  memoryLegacyIdbSnapshot = raw;
}

export function __getMemoryIndexedDbSnapshotForTests(): string | null {
  return memoryLegacyIdbSnapshot;
}

export function getV3RollbackBackup(): string | null {
  if (typeof localStorage !== 'undefined') {
    try {
      const fromLs = localStorage.getItem(LEGACY_V3_ROLLBACK_KEY);
      if (fromLs) return fromLs;
    } catch {
      // ignore
    }
  }
  return memoryV3RollbackSnapshot;
}

export function getStorageConflictBackup(): string | null {
  if (typeof localStorage !== 'undefined') {
    try {
      const fromLs = localStorage.getItem(STORAGE_CONFLICT_BACKUP_KEY);
      if (fromLs) return fromLs;
    } catch {
      // ignore
    }
  }
  return memoryConflictBackupSnapshot;
}

export function getQuarantinedIndexedDbBackup(): string | null {
  if (typeof localStorage !== 'undefined') {
    try {
      const fromLs = localStorage.getItem(INDEXEDDB_QUARANTINE_KEY);
      if (fromLs) return fromLs;
    } catch {
      // ignore
    }
  }
  return memoryIndexedDbQuarantineSnapshot;
}

function saveOriginalV3RollbackCopy(rawOriginalJson: string): boolean {
  memoryV3RollbackSnapshot = rawOriginalJson;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LEGACY_V3_ROLLBACK_KEY, rawOriginalJson);
      return true;
    } catch {
      return false;
    }
  }
  return true;
}

function saveConflictBackupCopy(rawLoserJson: string): void {
  memoryConflictBackupSnapshot = rawLoserJson;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_CONFLICT_BACKUP_KEY, rawLoserJson);
    } catch {
      // ignore quota error
    }
  }
}

function quarantineCorruptedIndexedDbRecord(rawCorruptedJson: string): void {
  memoryIndexedDbQuarantineSnapshot = rawCorruptedJson;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(INDEXEDDB_QUARANTINE_KEY, rawCorruptedJson);
    } catch {
      // ignore
    }
  }
}

/**
 * Attempts to read legacy v1/v2 keys from localStorage and migrate them to v3/v4 shape.
 */
export function loadLegacyV2FromLocalStorage(
  fallbackSeed?: AppDataState
): AppDataState | null {
  if (typeof localStorage === 'undefined') return null;

  try {
    const v2BundleRaw = localStorage.getItem(LEGACY_V2_BUNDLE_KEY);
    if (v2BundleRaw) {
      const parsed = JSON.parse(v2BundleRaw);
      const payload = parsed?.payload || parsed;
      if (
        payload &&
        (Array.isArray(payload.classrooms) ||
          Array.isArray(payload.students) ||
          Array.isArray(payload.rubrics) ||
          Array.isArray(payload.sessions))
      ) {
        return migrateV2ToV3({
          classrooms: payload.classrooms || fallbackSeed?.classrooms || [],
          students: payload.students || fallbackSeed?.students || [],
          rubrics: payload.rubrics || fallbackSeed?.rubrics || [],
          sessions: payload.sessions || fallbackSeed?.sessions || [],
        });
      }
    }

    const readFirstMatchingKey = <T>(keys: readonly string[]): T[] | null => {
      for (const k of keys) {
        const val = localStorage.getItem(k);
        if (val) {
          const parsed = JSON.parse(val);
          if (Array.isArray(parsed)) return parsed as T[];
        }
      }
      return null;
    };

    const v2Classrooms = readFirstMatchingKey<Classroom>(
      LEGACY_V2_KEYS.classrooms
    );
    const v2Students = readFirstMatchingKey<Student>(LEGACY_V2_KEYS.students);
    const v2Rubrics = readFirstMatchingKey<Rubric>(LEGACY_V2_KEYS.rubrics);
    const v2Sessions = readFirstMatchingKey<EvaluationSession>(
      LEGACY_V2_KEYS.sessions
    );

    if (v2Classrooms || v2Students || v2Rubrics || v2Sessions) {
      return migrateV2ToV3({
        classrooms: v2Classrooms || fallbackSeed?.classrooms || [],
        students: v2Students || fallbackSeed?.students || [],
        rubrics: v2Rubrics || fallbackSeed?.rubrics || [],
        sessions: v2Sessions || fallbackSeed?.sessions || [],
      });
    }
  } catch {
    return null;
  }

  return null;
}

async function inspectLegacyIndexedDbState(): Promise<{
  hasRecord: boolean;
  isValid: boolean;
  corrupted: boolean;
  rawJson: string | null;
  exportedAt?: string;
  state?: AppDataState;
  upgradedFromRpkChecksum?: boolean;
  error?: string;
}> {
  let rawBundleJson: string | null = null;

  if (typeof indexedDB !== 'undefined') {
    try {
      const idbRecord = await new Promise<unknown>((resolve, reject) => {
        const req = indexedDB.open(LEGACY_IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(LEGACY_IDB_STORE)) {
            db.createObjectStore(LEGACY_IDB_STORE);
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(LEGACY_IDB_STORE)) {
            db.close();
            resolve(null);
            return;
          }
          const tx = db.transaction(LEGACY_IDB_STORE, 'readonly');
          const getReq = tx.objectStore(LEGACY_IDB_STORE).get('latest');
          getReq.onsuccess = () => {
            db.close();
            resolve(getReq.result ?? null);
          };
          getReq.onerror = () => {
            db.close();
            reject(getReq.error);
          };
        };
        req.onerror = () => reject(req.error);
      });

      if (idbRecord !== null && idbRecord !== undefined) {
        rawBundleJson =
          typeof idbRecord === 'string' ? idbRecord : JSON.stringify(idbRecord);
      }
    } catch {
      // Fall back to memory snapshot
    }
  }

  if (rawBundleJson === null && memoryLegacyIdbSnapshot !== null) {
    rawBundleJson = memoryLegacyIdbSnapshot;
  }

  if (rawBundleJson === null) {
    return {
      hasRecord: false,
      isValid: false,
      corrupted: false,
      rawJson: null,
      error: 'Eski IndexedDB deposunda kurtarılacak kayıt bulunamadı.',
    };
  }

  const verified = verifyAndParseBackupBundle(rawBundleJson);
  if (!verified.isValid || !verified.state) {
    quarantineCorruptedIndexedDbRecord(rawBundleJson);
    return {
      hasRecord: true,
      isValid: false,
      corrupted: true,
      rawJson: rawBundleJson,
      error: verified.error || 'IndexedDB kaydı bozuk veya doğrulanamadı.',
    };
  }

  let exportedAt: string | undefined;
  try {
    const parsedMeta = JSON.parse(rawBundleJson) as { exportedAt?: string };
    if (typeof parsedMeta.exportedAt === 'string') {
      exportedAt = parsedMeta.exportedAt;
    }
  } catch {
    // ignore
  }

  return {
    hasRecord: true,
    isValid: true,
    corrupted: false,
    rawJson: rawBundleJson,
    exportedAt,
    state: verified.state,
    upgradedFromRpkChecksum: Boolean(verified.upgradedFromRpkChecksum),
  };
}

function getLatestStateActivityMs(
  exportedAtIso: string | undefined,
  state: AppDataState
): number {
  let maxMs = 0;
  const considerIso = (iso?: string | null) => {
    if (!iso || typeof iso !== 'string') return;
    const t = Date.parse(iso);
    if (!Number.isNaN(t) && t > maxMs) {
      maxMs = t;
    }
  };

  considerIso(exportedAtIso);
  for (const stu of state.students || []) {
    considerIso(stu.updatedAt);
    for (const log of stu.auditLog || []) {
      considerIso(log.timestamp);
    }
  }
  for (const ses of state.sessions || []) {
    for (const grp of ses.groups || []) {
      considerIso(grp.lastAppliedAt);
    }
    for (const ev of Object.values(ses.evaluations || {})) {
      considerIso(ev.updatedAt);
    }
    for (const u of ses.undoHistory || []) {
      considerIso(u.timestamp);
    }
  }
  return maxMs;
}

function getStateCompletenessScore(state: AppDataState): number {
  let score = 0;
  score += (state.classrooms || []).length * 2;
  score += (state.students || []).length * 5;
  score += (state.sessions || []).length * 10;
  for (const ses of state.sessions || []) {
    if (ses.generalSessionNote?.trim()) score += 3;
    for (const grp of ses.groups || []) {
      score +=
        Object.values(grp.criterionScores || {}).filter(isScoreAssigned).length *
        4;
      if (grp.groupNote?.trim()) score += 2;
    }
    for (const ev of Object.values(ses.evaluations || {})) {
      score +=
        Object.values(ev.criterionScores || {}).filter(isScoreAssigned).length *
        4;
      score +=
        Object.values(ev.directCriterionScores || {}).filter(isScoreAssigned)
          .length * 4;
      score +=
        Object.values(ev.groupCriterionScores || {}).filter(isScoreAssigned)
          .length * 2;
      if (ev.note?.trim()) score += 3;
      if (ev.groupNote?.trim()) score += 2;
    }
    score += (ses.undoHistory || []).length;
  }
  return score;
}

/**
 * Synchronously inspects and verifies legacy localStorage (v3 SHA-256, legacy v3 rpk-, or v1/v2).
 * Used only at the legacy migration boundary.
 */
export function loadVerifiedInitialStateWithMeta(fallbackSeed: AppDataState): {
  state: AppDataState;
  source: 'localStorage_v3' | 'migrated_v2' | 'seed_fallback';
  localStorageCorrupted: boolean;
  upgradedFromRpkChecksum?: boolean;
  rollbackBackupKey?: string;
  originalRawJson?: string;
  originalExportedAt?: string;
  error?: string;
} {
  let localStorageCorrupted = false;
  let corruptionError: string | undefined;

  if (typeof localStorage !== 'undefined') {
    try {
      const savedV3 = localStorage.getItem(STORAGE_KEY);
      if (savedV3) {
        const verified = verifyAndParseBackupBundle(savedV3);
        if (verified.isValid && verified.state) {
          let originalExportedAt: string | undefined;
          try {
            const parsedMeta = JSON.parse(savedV3) as { exportedAt?: string };
            if (typeof parsedMeta.exportedAt === 'string') {
              originalExportedAt = parsedMeta.exportedAt;
            }
          } catch {
            // ignore
          }

          let rollbackBackupKey: string | undefined;
          if (verified.upgradedFromRpkChecksum) {
            const rollbackSaved = saveOriginalV3RollbackCopy(savedV3);
            if (rollbackSaved) {
              rollbackBackupKey = LEGACY_V3_ROLLBACK_KEY;
              const upgradedBundle: VerifiedBackupBundle = {
                schemaVersion: CURRENT_SCHEMA_VERSION,
                exportedAt: originalExportedAt || new Date().toISOString(),
                checksum: computePayloadChecksum(verified.state),
                payload: verified.state,
              };
              try {
                localStorage.setItem(
                  STORAGE_KEY,
                  JSON.stringify(upgradedBundle)
                );
              } catch {
                // ignore quota error
              }
            }
          }
          return {
            state: verified.state,
            source: 'localStorage_v3',
            localStorageCorrupted: false,
            upgradedFromRpkChecksum: Boolean(verified.upgradedFromRpkChecksum),
            rollbackBackupKey,
            originalRawJson: savedV3,
            originalExportedAt,
          };
        } else {
          try {
            localStorage.setItem(LOCALSTORAGE_QUARANTINE_KEY, savedV3);
          } catch {
            // ignore
          }
          localStorageCorrupted = true;
          corruptionError = verified.error;
        }
      }

      if (!localStorageCorrupted) {
        const migratedV2 = loadLegacyV2FromLocalStorage(fallbackSeed);
        if (migratedV2) {
          return {
            state: migratedV2,
            source: 'migrated_v2',
            localStorageCorrupted: false,
          };
        }
      }
    } catch {
      localStorageCorrupted = true;
    }
  }

  return {
    state: normalizeAndMigrateState(fallbackSeed),
    source: 'seed_fallback',
    localStorageCorrupted,
    error: corruptionError,
  };
}

export function loadVerifiedInitialState(
  fallbackSeed: AppDataState
): AppDataState {
  return loadVerifiedInitialStateWithMeta(fallbackSeed).state;
}

/**
 * Legacy one-time migration reader: inspects legacy v1/v2/v3 localStorage and legacy v3 IndexedDB,
 * resolves conflicts deterministically, quarantines corrupted blobs, and signals write-lock when needed.
 */
export async function loadInitialStateWithRecovery(
  fallbackSeed: AppDataState
): Promise<{
  state: AppDataState;
  source:
    | 'localStorage_v3'
    | 'migrated_v2'
    | 'indexeddb_recovered'
    | 'conflict_resolved_indexeddb'
    | 'conflict_resolved_localstorage'
    | 'seed_fallback';
  localStorageCorrupted?: boolean;
  indexedDbCorrupted?: boolean;
  writeLocked?: boolean;
  conflictDetected?: boolean;
  conflictWinner?: 'indexeddb' | 'localStorage';
  conflictBackupKey?: string;
  upgradedFromRpkChecksum?: boolean;
  rollbackBackupKey?: string;
  recoveryNotice?: string;
  error?: string;
}> {
  const syncResult = loadVerifiedInitialStateWithMeta(fallbackSeed);
  const idbInspect = await inspectLegacyIndexedDbState();

  // Case 1: Both legacy localStorage and legacy IndexedDB have valid v3 states
  if (
    syncResult.source === 'localStorage_v3' &&
    idbInspect.hasRecord &&
    idbInspect.isValid &&
    idbInspect.state
  ) {
    if (idbInspect.upgradedFromRpkChecksum && idbInspect.rawJson) {
      saveOriginalV3RollbackCopy(idbInspect.rawJson);
    }

    const localChecksum = computePayloadChecksum(syncResult.state);
    const idbChecksum = computePayloadChecksum(idbInspect.state);

    if (localChecksum === idbChecksum) {
      return {
        state: syncResult.state,
        source: 'localStorage_v3',
        localStorageCorrupted: false,
        indexedDbCorrupted: false,
        writeLocked: false,
        conflictDetected: false,
        upgradedFromRpkChecksum: Boolean(
          syncResult.upgradedFromRpkChecksum || idbInspect.upgradedFromRpkChecksum
        ),
        rollbackBackupKey:
          syncResult.rollbackBackupKey ||
          (idbInspect.upgradedFromRpkChecksum
            ? LEGACY_V3_ROLLBACK_KEY
            : undefined),
      };
    }

    const localTimeMs = getLatestStateActivityMs(
      syncResult.originalExportedAt,
      syncResult.state
    );
    const idbTimeMs = getLatestStateActivityMs(
      idbInspect.exportedAt,
      idbInspect.state
    );

    let winner: 'indexeddb' | 'localStorage';
    if (idbTimeMs !== localTimeMs) {
      winner = idbTimeMs > localTimeMs ? 'indexeddb' : 'localStorage';
    } else {
      const localCompleteness = getStateCompletenessScore(syncResult.state);
      const idbCompleteness = getStateCompletenessScore(idbInspect.state);
      if (idbCompleteness !== localCompleteness) {
        winner =
          idbCompleteness > localCompleteness ? 'indexeddb' : 'localStorage';
      } else {
        winner =
          syncResult.upgradedFromRpkChecksum &&
          !idbInspect.upgradedFromRpkChecksum
            ? 'indexeddb'
            : !syncResult.upgradedFromRpkChecksum &&
              idbInspect.upgradedFromRpkChecksum
            ? 'localStorage'
            : 'indexeddb';
      }
    }

    const winningState =
      winner === 'indexeddb' ? idbInspect.state : syncResult.state;
    const losingRawJson =
      winner === 'indexeddb'
        ? syncResult.originalRawJson ||
          JSON.stringify(createVerifiedBackupBundle(syncResult.state))
        : idbInspect.rawJson ||
          JSON.stringify(createVerifiedBackupBundle(idbInspect.state));

    saveConflictBackupCopy(losingRawJson);

    return {
      state: winningState,
      source:
        winner === 'indexeddb'
          ? 'conflict_resolved_indexeddb'
          : 'conflict_resolved_localstorage',
      localStorageCorrupted: false,
      indexedDbCorrupted: false,
      writeLocked: false,
      conflictDetected: true,
      conflictWinner: winner,
      conflictBackupKey: STORAGE_CONFLICT_BACKUP_KEY,
      upgradedFromRpkChecksum: Boolean(
        syncResult.upgradedFromRpkChecksum || idbInspect.upgradedFromRpkChecksum
      ),
    };
  }

  // Case 2: Valid v3 localStorage
  if (syncResult.source === 'localStorage_v3') {
    return {
      state: syncResult.state,
      source: 'localStorage_v3',
      localStorageCorrupted: false,
      indexedDbCorrupted: idbInspect.corrupted,
      writeLocked: false,
      upgradedFromRpkChecksum: syncResult.upgradedFromRpkChecksum,
      rollbackBackupKey: syncResult.rollbackBackupKey,
    };
  }

  // Case 3: Legacy v2 localStorage vs valid v3 IndexedDB
  if (syncResult.source === 'migrated_v2') {
    if (idbInspect.hasRecord && idbInspect.isValid && idbInspect.state) {
      saveConflictBackupCopy(
        JSON.stringify(createVerifiedBackupBundle(syncResult.state))
      );
      return {
        state: idbInspect.state,
        source: 'conflict_resolved_indexeddb',
        conflictDetected: true,
        conflictWinner: 'indexeddb',
        conflictBackupKey: STORAGE_CONFLICT_BACKUP_KEY,
      };
    }
    return {
      state: syncResult.state,
      source: 'migrated_v2',
      localStorageCorrupted: false,
      indexedDbCorrupted: idbInspect.corrupted,
      writeLocked: false,
    };
  }

  // Case 4: Recover from legacy v3 IndexedDB when localStorage is empty or corrupted
  if (idbInspect.hasRecord && idbInspect.isValid && idbInspect.state) {
    let rollbackBackupKey: string | undefined;
    if (idbInspect.upgradedFromRpkChecksum && idbInspect.rawJson) {
      saveOriginalV3RollbackCopy(idbInspect.rawJson);
      rollbackBackupKey = LEGACY_V3_ROLLBACK_KEY;
    }
    return {
      state: idbInspect.state,
      source: 'indexeddb_recovered',
      localStorageCorrupted: syncResult.localStorageCorrupted,
      indexedDbCorrupted: false,
      writeLocked: false,
      upgradedFromRpkChecksum: idbInspect.upgradedFromRpkChecksum,
      rollbackBackupKey,
    };
  }

  // Case 5: No valid legacy data; engage write-lock if corruption was detected
  const anyCorrupted = Boolean(
    syncResult.localStorageCorrupted || idbInspect.corrupted
  );
  return {
    state: syncResult.state,
    source: 'seed_fallback',
    localStorageCorrupted: syncResult.localStorageCorrupted,
    indexedDbCorrupted: idbInspect.corrupted,
    writeLocked: anyCorrupted,
    error: idbInspect.error || syncResult.error,
  };
}
