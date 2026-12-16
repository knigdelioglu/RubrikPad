import type { AppDataState } from './types.ts';
import { normalizeAndMigrateState } from './stateNormalizer.ts';
import {
  computeStateDelta,
  createDefaultDbBackend,
  type EntityStoreName,
  type RubrikDbBackend,
} from './rubrikDb.ts';
import {
  bootstrapOrMigrateLegacyStorage,
  reconcileBuiltInRubricsInState,
  retireLegacyLocalStorageBlobs,
} from './legacyMigration.ts';
import {
  notifySiblingTabsOfCommit,
  subscribeToSiblingTabCommits,
  type CrossTabCommitEvent,
} from './syncChannel.ts';

export type StorageInitSource =
  | 'indexeddb_v4'
  | 'migrated_legacy'
  | 'seed_initialized'
  | 'corrupted_locked';

export interface StorageInitResult {
  state: AppDataState;
  source: StorageInitSource;
  revision: number;
  writeLocked: boolean;
  persistentStorageGranted: boolean;
  legacyLocalStorageCleared: boolean;
  recoveryNotice?: string;
  error?: string;
}

export interface StorageCommitResult {
  ok: boolean;
  skipped: boolean;
  revision: number;
  changedStores: EntityStoreName[];
  upsertedCount: number;
  deletedCount: number;
  errorMessage: string | null;
}

export interface StorageDiagnostics {
  engine: 'indexeddb_v4' | 'memory_v4';
  revision: number;
  writeLocked: boolean;
  persistentStorageGranted: boolean;
  counts: {
    classrooms: number;
    students: number;
    rubrics: number;
    sessions: number;
  };
}

async function requestPersistentStorageBestEffort(): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.persist !== 'function'
  ) {
    return false;
  }
  try {
    if (typeof navigator.storage.persisted === 'function') {
      const alreadyPersisted = await navigator.storage.persisted();
      if (alreadyPersisted) return true;
    }
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/**
 * Single-source-of-truth v4 storage engine backed by normalized IndexedDB stores.
 *
 * Key guarantees:
 * - Zero app-data writes to localStorage (eliminates 5 MB quota & main-thread stalls).
 * - O(1) reference-equality diffing writes only modified/deleted entities in one atomic transaction.
 * - Serialized write queue guarantees strictly ordered, race-free async commits.
 * - Lossless automatic one-time migration from legacy v1/v2/v3 storage.
 * - Lightweight BroadcastChannel cross-tab synchronization.
 */
export class RubrikStorageEngine {
  private backend: RubrikDbBackend;
  private lastCommittedState: AppDataState | null = null;
  private currentRevision = 0;
  private writeLocked = false;
  private persistentStorageGranted = false;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(backend: RubrikDbBackend = createDefaultDbBackend()) {
    this.backend = backend;
  }

  getBackend(): RubrikDbBackend {
    return this.backend;
  }

  getRevision(): number {
    return this.currentRevision;
  }

  isWriteLocked(): boolean {
    return this.writeLocked;
  }

  unlockWriteLock(): void {
    this.writeLocked = false;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.writeQueue.then(task, task);
    this.writeQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  async initialize(fallbackSeed: AppDataState): Promise<StorageInitResult> {
    return this.enqueue(async () => {
      this.persistentStorageGranted = await requestPersistentStorageBestEffort();

      const snapshot = await this.backend.readAll();
      if (snapshot.meta && snapshot.meta.revision >= 1) {
        const normalized = normalizeAndMigrateState(snapshot.state);
        const reconciled = reconcileBuiltInRubricsInState(
          normalized,
          fallbackSeed.rubrics
        );
        let revision = snapshot.meta.revision;
        let finalState = reconciled.state;

        if (reconciled.changed) {
          const delta = computeStateDelta(snapshot.state, reconciled.state);
          if (!delta.isEmpty) {
            const committed = await this.backend.commitDelta(delta);
            revision = committed.revision;
          }
        }

        // Ensure no leftover legacy localStorage data blobs linger from earlier versions
        const legacyLocalStorageCleared = retireLegacyLocalStorageBlobs();

        this.lastCommittedState = finalState;
        this.currentRevision = revision;
        this.writeLocked = false;

        return {
          state: finalState,
          source: 'indexeddb_v4',
          revision,
          writeLocked: false,
          persistentStorageGranted: this.persistentStorageGranted,
          legacyLocalStorageCleared,
        };
      }

      // First boot on v4: migrate any legacy v1/v2/v3 data or initialize cleanly with seed rubrics
      const migration = await bootstrapOrMigrateLegacyStorage(
        this.backend,
        fallbackSeed
      );

      this.writeLocked = migration.writeLocked;
      this.currentRevision = migration.revision;
      this.lastCommittedState = migration.writeLocked ? null : migration.state;

      return {
        state: migration.state,
        source: migration.source,
        revision: migration.revision,
        writeLocked: migration.writeLocked,
        persistentStorageGranted: this.persistentStorageGranted,
        legacyLocalStorageCleared: migration.legacyLocalStorageCleared,
        recoveryNotice: migration.recoveryNotice,
        error: migration.error,
      };
    });
  }

  async commitState(
    nextState: AppDataState,
    options?: {
      onSaveError?: (errorMessage: string) => void;
      silentBroadcast?: boolean;
    }
  ): Promise<StorageCommitResult> {
    return this.enqueue(async () => {
      if (this.writeLocked) {
        const lockMsg =
          'Depolama kilidi aktif: bozuk önceki sürüm kayıtlarının üzerine veri yazılması engellendi. Lütfen geçerli bir yedekten geri yükleyin.';
        options?.onSaveError?.(lockMsg);
        return {
          ok: false,
          skipped: true,
          revision: this.currentRevision,
          changedStores: [],
          upsertedCount: 0,
          deletedCount: 0,
          errorMessage: lockMsg,
        };
      }

      const baseline: AppDataState = this.lastCommittedState ?? {
        classrooms: [],
        students: [],
        rubrics: [],
        sessions: [],
      };
      const delta = computeStateDelta(baseline, nextState);

      if (delta.isEmpty) {
        return {
          ok: true,
          skipped: true,
          revision: this.currentRevision,
          changedStores: [],
          upsertedCount: 0,
          deletedCount: 0,
          errorMessage: null,
        };
      }

      try {
        const result = await this.backend.commitDelta(delta);
        this.lastCommittedState = nextState;
        this.currentRevision = result.revision;

        if (!options?.silentBroadcast) {
          notifySiblingTabsOfCommit(result.revision, result.changedStores);
        }

        return {
          ok: true,
          skipped: false,
          revision: result.revision,
          changedStores: result.changedStores,
          upsertedCount: result.upsertedCount,
          deletedCount: result.deletedCount,
          errorMessage: null,
        };
      } catch (err) {
        const detail =
          err instanceof Error ? err.message : 'Bilinmeyen veritabanı hatası';
        const errorMessage = `Yerel veritabanına kayıt başarısız oldu (${detail}).`;
        options?.onSaveError?.(errorMessage);
        return {
          ok: false,
          skipped: false,
          revision: this.currentRevision,
          changedStores: delta.changedStores,
          upsertedCount: 0,
          deletedCount: 0,
          errorMessage,
        };
      }
    });
  }

  /**
   * Atomically replaces all entity stores (used for verified backup restore or full reset).
   * Unlocks any corruption write-lock once the replacement commits cleanly.
   */
  async replaceAllState(
    restoredState: AppDataState,
    options?: {
      onSaveError?: (errorMessage: string) => void;
    }
  ): Promise<StorageCommitResult> {
    return this.enqueue(async () => {
      try {
        const normalized = normalizeAndMigrateState(restoredState);
        const result = await this.backend.replaceAll(normalized);
        this.unlockWriteLock();
        retireLegacyLocalStorageBlobs();

        this.lastCommittedState = normalized;
        this.currentRevision = result.revision;

        notifySiblingTabsOfCommit(result.revision, result.changedStores);

        return {
          ok: true,
          skipped: false,
          revision: result.revision,
          changedStores: result.changedStores,
          upsertedCount: result.upsertedCount,
          deletedCount: 0,
          errorMessage: null,
        };
      } catch (err) {
        const detail =
          err instanceof Error ? err.message : 'Bilinmeyen veritabanı hatası';
        const errorMessage = `Yedek veritabanına yazılamadı (${detail}).`;
        options?.onSaveError?.(errorMessage);
        return {
          ok: false,
          skipped: false,
          revision: this.currentRevision,
          changedStores: [],
          upsertedCount: 0,
          deletedCount: 0,
          errorMessage,
        };
      }
    });
  }

  /**
   * Reloads the latest state directly from IndexedDB when another tab broadcasts a newer revision.
   */
  async reloadFromDbIfNewer(
    remoteRevision?: number
  ): Promise<{ updated: boolean; state?: AppDataState; revision: number }> {
    return this.enqueue(async () => {
      if (
        typeof remoteRevision === 'number' &&
        remoteRevision <= this.currentRevision
      ) {
        return { updated: false, revision: this.currentRevision };
      }

      const snapshot = await this.backend.readAll();
      const dbRevision = snapshot.meta?.revision ?? 0;
      if (dbRevision <= this.currentRevision) {
        return { updated: false, revision: this.currentRevision };
      }

      const normalized = normalizeAndMigrateState(snapshot.state);
      this.lastCommittedState = normalized;
      this.currentRevision = dbRevision;
      return {
        updated: true,
        state: normalized,
        revision: dbRevision,
      };
    });
  }

  subscribeToExternalCommits(
    onExternalSync: (payload: {
      state: AppDataState;
      revision: number;
      event: CrossTabCommitEvent;
    }) => void
  ): () => void {
    return subscribeToSiblingTabCommits((event) => {
      if (event.revision <= this.currentRevision) {
        return;
      }
      void this.reloadFromDbIfNewer(event.revision).then((res) => {
        if (res.updated && res.state) {
          onExternalSync({
            state: res.state,
            revision: res.revision,
            event,
          });
        }
      });
    });
  }

  getDiagnostics(): StorageDiagnostics {
    const state = this.lastCommittedState;
    return {
      engine: this.backend.kind === 'indexeddb' ? 'indexeddb_v4' : 'memory_v4',
      revision: this.currentRevision,
      writeLocked: this.writeLocked,
      persistentStorageGranted: this.persistentStorageGranted,
      counts: {
        classrooms: state?.classrooms.length ?? 0,
        students: state?.students.length ?? 0,
        rubrics: state?.rubrics.length ?? 0,
        sessions: state?.sessions.length ?? 0,
      },
    };
  }

  async flush(): Promise<void> {
    await this.writeQueue;
  }

  close(): void {
    this.backend.close();
  }
}

export function createStorageEngine(
  backend: RubrikDbBackend = createDefaultDbBackend()
): RubrikStorageEngine {
  return new RubrikStorageEngine(backend);
}

export const appStorageEngine = createStorageEngine();
