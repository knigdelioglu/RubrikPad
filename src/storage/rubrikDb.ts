import type {
  Classroom,
  EvaluationSession,
  Rubric,
  Student,
} from '../types.ts';
import type { AppDataState } from '../utils/storageLayer.ts';

export const RUBRIK_DB_NAME = 'RubrikPadDB';
export const RUBRIK_DB_VERSION = 1;
export const STORAGE_SCHEMA_VERSION_V4 = 4;

export const ENTITY_STORES = [
  'classrooms',
  'students',
  'rubrics',
  'sessions',
] as const;

export type EntityStoreName = (typeof ENTITY_STORES)[number];
export type DbStoreName = EntityStoreName | 'meta';

export interface DbMetaRecord {
  key: 'app_meta';
  schemaVersion: number;
  revision: number;
  updatedAt: string;
  migratedFromLegacyAt?: string;
  migratedFromSource?: string;
}

export interface EntityDelta<T extends { id: string }> {
  upserted: T[];
  deletedIds: string[];
}

export interface StateDelta {
  classrooms: EntityDelta<Classroom>;
  students: EntityDelta<Student>;
  rubrics: EntityDelta<Rubric>;
  sessions: EntityDelta<EvaluationSession>;
  changedStores: EntityStoreName[];
  upsertedCount: number;
  deletedCount: number;
  isEmpty: boolean;
}

export interface DbSnapshot {
  meta: DbMetaRecord | null;
  state: AppDataState;
}

export interface CommitResult {
  revision: number;
  updatedAt: string;
  changedStores: EntityStoreName[];
  upsertedCount: number;
  deletedCount: number;
}

export interface RubrikDbBackend {
  readonly kind: 'indexeddb' | 'memory';
  readAll(): Promise<DbSnapshot>;
  readMeta(): Promise<DbMetaRecord | null>;
  commitDelta(
    delta: StateDelta,
    options?: {
      migratedFromLegacyAt?: string;
      migratedFromSource?: string;
    }
  ): Promise<CommitResult>;
  replaceAll(
    state: AppDataState,
    options?: {
      migratedFromLegacyAt?: string;
      migratedFromSource?: string;
    }
  ): Promise<CommitResult>;
  clearAll(): Promise<void>;
  close(): void;
}

function diffEntityList<T extends { id: string }>(
  prevList: readonly T[],
  nextList: readonly T[]
): EntityDelta<T> {
  if (prevList === nextList) {
    return { upserted: [], deletedIds: [] };
  }

  const prevById = new Map<string, T>();
  for (let i = 0; i < prevList.length; i++) {
    const item = prevList[i];
    if (item && typeof item.id === 'string') {
      prevById.set(item.id, item);
    }
  }

  const nextIds = new Set<string>();
  const upserted: T[] = [];

  for (let i = 0; i < nextList.length; i++) {
    const item = nextList[i];
    if (!item || typeof item.id !== 'string') continue;
    nextIds.add(item.id);
    const prevItem = prevById.get(item.id);
    if (prevItem === item) {
      continue;
    }
    if (!prevItem || JSON.stringify(prevItem) !== JSON.stringify(item)) {
      upserted.push(item);
    }
  }

  const deletedIds: string[] = [];
  for (const id of prevById.keys()) {
    if (!nextIds.has(id)) {
      deletedIds.push(id);
    }
  }

  return { upserted, deletedIds };
}

/**
 * Computes the minimal entity-level diff between two AppDataState snapshots.
 * Unchanged entities are skipped in O(1) via referential equality.
 */
export function computeStateDelta(
  prev: AppDataState,
  next: AppDataState
): StateDelta {
  const classrooms = diffEntityList(prev.classrooms, next.classrooms);
  const students = diffEntityList(prev.students, next.students);
  const rubrics = diffEntityList(prev.rubrics, next.rubrics);
  const sessions = diffEntityList(prev.sessions, next.sessions);

  const changedStores: EntityStoreName[] = [];
  if (classrooms.upserted.length > 0 || classrooms.deletedIds.length > 0) {
    changedStores.push('classrooms');
  }
  if (students.upserted.length > 0 || students.deletedIds.length > 0) {
    changedStores.push('students');
  }
  if (rubrics.upserted.length > 0 || rubrics.deletedIds.length > 0) {
    changedStores.push('rubrics');
  }
  if (sessions.upserted.length > 0 || sessions.deletedIds.length > 0) {
    changedStores.push('sessions');
  }

  const upsertedCount =
    classrooms.upserted.length +
    students.upserted.length +
    rubrics.upserted.length +
    sessions.upserted.length;
  const deletedCount =
    classrooms.deletedIds.length +
    students.deletedIds.length +
    rubrics.deletedIds.length +
    sessions.deletedIds.length;

  return {
    classrooms,
    students,
    rubrics,
    sessions,
    changedStores,
    upsertedCount,
    deletedCount,
    isEmpty: changedStores.length === 0,
  };
}

function cloneRecord<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function createObjectStores(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains('classrooms')) {
    const store = db.createObjectStore('classrooms', { keyPath: 'id' });
    store.createIndex('academicYear', 'academicYear', { unique: false });
  }
  if (!db.objectStoreNames.contains('students')) {
    const store = db.createObjectStore('students', { keyPath: 'id' });
    store.createIndex('classId', 'classId', { unique: false });
    store.createIndex('archived', 'archived', { unique: false });
  }
  if (!db.objectStoreNames.contains('rubrics')) {
    const store = db.createObjectStore('rubrics', { keyPath: 'id' });
    store.createIndex('subject', 'subject', { unique: false });
    store.createIndex('gradeLevel', 'gradeLevel', { unique: false });
  }
  if (!db.objectStoreNames.contains('sessions')) {
    const store = db.createObjectStore('sessions', { keyPath: 'id' });
    store.createIndex('classId', 'classId', { unique: false });
    store.createIndex('date', 'date', { unique: false });
  }
  if (!db.objectStoreNames.contains('meta')) {
    db.createObjectStore('meta', { keyPath: 'key' });
  }
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error('IndexedDB request failed'));
  });
}

function transactionToPromise(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () =>
      reject(tx.error || new Error('IndexedDB transaction aborted'));
    tx.onerror = () =>
      reject(tx.error || new Error('IndexedDB transaction failed'));
  });
}

/**
 * Production IndexedDB backend with persistent connection pooling and
 * per-entity atomic transactions across normalized object stores.
 */
export class IndexedDbBackend implements RubrikDbBackend {
  readonly kind = 'indexeddb' as const;
  private dbName: string;
  private dbPromise: Promise<IDBDatabase> | null = null;
  private openDb: IDBDatabase | null = null;

  constructor(dbName: string = RUBRIK_DB_NAME) {
    this.dbName = dbName;
  }

  private async getDb(): Promise<IDBDatabase> {
    if (this.openDb) {
      return this.openDb;
    }
    if (this.dbPromise) {
      return this.dbPromise;
    }

    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB bu ortamda kullanılamıyor.'));
        return;
      }

      const req = indexedDB.open(this.dbName, RUBRIK_DB_VERSION);
      req.onupgradeneeded = () => {
        createObjectStores(req.result);
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          if (this.openDb === db) {
            this.openDb = null;
            this.dbPromise = null;
          }
        };
        db.onclose = () => {
          if (this.openDb === db) {
            this.openDb = null;
            this.dbPromise = null;
          }
        };
        this.openDb = db;
        resolve(db);
      };
      req.onerror = () => {
        this.dbPromise = null;
        reject(req.error || new Error('IndexedDB bağlantısı açılamadı.'));
      };
      req.onblocked = () => {
        this.dbPromise = null;
        reject(new Error('IndexedDB bağlantısı başka bir sekme tarafından engellendi.'));
      };
    });

    return this.dbPromise;
  }

  async readMeta(): Promise<DbMetaRecord | null> {
    const db = await this.getDb();
    const tx = db.transaction(['meta'], 'readonly');
    const result = await requestToPromise(
      tx.objectStore('meta').get('app_meta') as IDBRequest<
        DbMetaRecord | undefined
      >
    );
    return result ?? null;
  }

  async readAll(): Promise<DbSnapshot> {
    const db = await this.getDb();
    const tx = db.transaction(
      ['classrooms', 'students', 'rubrics', 'sessions', 'meta'],
      'readonly'
    );
    const [classrooms, students, rubrics, sessions, meta] = await Promise.all([
      requestToPromise(
        tx.objectStore('classrooms').getAll() as IDBRequest<Classroom[]>
      ),
      requestToPromise(
        tx.objectStore('students').getAll() as IDBRequest<Student[]>
      ),
      requestToPromise(
        tx.objectStore('rubrics').getAll() as IDBRequest<Rubric[]>
      ),
      requestToPromise(
        tx.objectStore('sessions').getAll() as IDBRequest<EvaluationSession[]>
      ),
      requestToPromise(
        tx.objectStore('meta').get('app_meta') as IDBRequest<
          DbMetaRecord | undefined
        >
      ),
    ]);

    return {
      meta: meta ?? null,
      state: {
        classrooms: classrooms || [],
        students: students || [],
        rubrics: rubrics || [],
        sessions: sessions || [],
      },
    };
  }

  async commitDelta(
    delta: StateDelta,
    options?: {
      migratedFromLegacyAt?: string;
      migratedFromSource?: string;
    }
  ): Promise<CommitResult> {
    const db = await this.getDb();
    const storeNames: DbStoreName[] = [...delta.changedStores, 'meta'];
    const tx = db.transaction(storeNames, 'readwrite');
    const metaStore = tx.objectStore('meta');

    const existingMeta = await requestToPromise(
      metaStore.get('app_meta') as IDBRequest<DbMetaRecord | undefined>
    );

    const nowIso = new Date().toISOString();
    const nextRevision = (existingMeta?.revision ?? 0) + 1;

    for (const storeName of delta.changedStores) {
      const store = tx.objectStore(storeName);
      const storeDelta = delta[storeName];
      for (const id of storeDelta.deletedIds) {
        store.delete(id);
      }
      for (const record of storeDelta.upserted) {
        store.put(record);
      }
    }

    const nextMeta: DbMetaRecord = {
      key: 'app_meta',
      schemaVersion: STORAGE_SCHEMA_VERSION_V4,
      revision: nextRevision,
      updatedAt: nowIso,
      migratedFromLegacyAt:
        options?.migratedFromLegacyAt ?? existingMeta?.migratedFromLegacyAt,
      migratedFromSource:
        options?.migratedFromSource ?? existingMeta?.migratedFromSource,
    };
    metaStore.put(nextMeta);

    await transactionToPromise(tx);

    return {
      revision: nextRevision,
      updatedAt: nowIso,
      changedStores: delta.changedStores,
      upsertedCount: delta.upsertedCount,
      deletedCount: delta.deletedCount,
    };
  }

  async replaceAll(
    state: AppDataState,
    options?: {
      migratedFromLegacyAt?: string;
      migratedFromSource?: string;
    }
  ): Promise<CommitResult> {
    const db = await this.getDb();
    const tx = db.transaction(
      ['classrooms', 'students', 'rubrics', 'sessions', 'meta'],
      'readwrite'
    );
    const metaStore = tx.objectStore('meta');
    const existingMeta = await requestToPromise(
      metaStore.get('app_meta') as IDBRequest<DbMetaRecord | undefined>
    );

    const nowIso = new Date().toISOString();
    const nextRevision = (existingMeta?.revision ?? 0) + 1;

    for (const storeName of ENTITY_STORES) {
      const store = tx.objectStore(storeName);
      store.clear();
      const records = state[storeName];
      for (let i = 0; i < records.length; i++) {
        store.put(records[i]);
      }
    }

    const nextMeta: DbMetaRecord = {
      key: 'app_meta',
      schemaVersion: STORAGE_SCHEMA_VERSION_V4,
      revision: nextRevision,
      updatedAt: nowIso,
      migratedFromLegacyAt:
        options?.migratedFromLegacyAt ?? existingMeta?.migratedFromLegacyAt,
      migratedFromSource:
        options?.migratedFromSource ?? existingMeta?.migratedFromSource,
    };
    metaStore.put(nextMeta);

    await transactionToPromise(tx);

    const upsertedCount =
      state.classrooms.length +
      state.students.length +
      state.rubrics.length +
      state.sessions.length;

    return {
      revision: nextRevision,
      updatedAt: nowIso,
      changedStores: [...ENTITY_STORES],
      upsertedCount,
      deletedCount: 0,
    };
  }

  async clearAll(): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(
      ['classrooms', 'students', 'rubrics', 'sessions', 'meta'],
      'readwrite'
    );
    for (const storeName of ENTITY_STORES) {
      tx.objectStore(storeName).clear();
    }
    tx.objectStore('meta').clear();
    await transactionToPromise(tx);
  }

  close(): void {
    if (this.openDb) {
      this.openDb.close();
      this.openDb = null;
    }
    this.dbPromise = null;
  }
}

/**
 * In-memory normalized store backend mirroring IndexedDbBackend semantics exactly.
 * Used in headless Node unit tests and environments where native IndexedDB is absent.
 */
export class MemoryDbBackend implements RubrikDbBackend {
  readonly kind = 'memory' as const;
  private stores = {
    classrooms: new Map<string, Classroom>(),
    students: new Map<string, Student>(),
    rubrics: new Map<string, Rubric>(),
    sessions: new Map<string, EvaluationSession>(),
  };
  private meta: DbMetaRecord | null = null;
  public failNextWriteError: Error | null = null;
  public commitHistory: Array<{
    type: 'delta' | 'replace';
    changedStores: EntityStoreName[];
    upsertedCount: number;
    deletedCount: number;
    revision: number;
  }> = [];

  async readMeta(): Promise<DbMetaRecord | null> {
    return this.meta ? cloneRecord(this.meta) : null;
  }

  async readAll(): Promise<DbSnapshot> {
    return {
      meta: this.meta ? cloneRecord(this.meta) : null,
      state: {
        classrooms: Array.from(this.stores.classrooms.values()).map(cloneRecord),
        students: Array.from(this.stores.students.values()).map(cloneRecord),
        rubrics: Array.from(this.stores.rubrics.values()).map(cloneRecord),
        sessions: Array.from(this.stores.sessions.values()).map(cloneRecord),
      },
    };
  }

  async commitDelta(
    delta: StateDelta,
    options?: {
      migratedFromLegacyAt?: string;
      migratedFromSource?: string;
    }
  ): Promise<CommitResult> {
    if (this.failNextWriteError) {
      const err = this.failNextWriteError;
      this.failNextWriteError = null;
      throw err;
    }

    const nowIso = new Date().toISOString();
    const nextRevision = (this.meta?.revision ?? 0) + 1;

    for (const id of delta.classrooms.deletedIds) {
      this.stores.classrooms.delete(id);
    }
    for (const item of delta.classrooms.upserted) {
      this.stores.classrooms.set(item.id, cloneRecord(item));
    }

    for (const id of delta.students.deletedIds) {
      this.stores.students.delete(id);
    }
    for (const item of delta.students.upserted) {
      this.stores.students.set(item.id, cloneRecord(item));
    }

    for (const id of delta.rubrics.deletedIds) {
      this.stores.rubrics.delete(id);
    }
    for (const item of delta.rubrics.upserted) {
      this.stores.rubrics.set(item.id, cloneRecord(item));
    }

    for (const id of delta.sessions.deletedIds) {
      this.stores.sessions.delete(id);
    }
    for (const item of delta.sessions.upserted) {
      this.stores.sessions.set(item.id, cloneRecord(item));
    }

    this.meta = {
      key: 'app_meta',
      schemaVersion: STORAGE_SCHEMA_VERSION_V4,
      revision: nextRevision,
      updatedAt: nowIso,
      migratedFromLegacyAt:
        options?.migratedFromLegacyAt ?? this.meta?.migratedFromLegacyAt,
      migratedFromSource:
        options?.migratedFromSource ?? this.meta?.migratedFromSource,
    };

    this.commitHistory.push({
      type: 'delta',
      changedStores: [...delta.changedStores],
      upsertedCount: delta.upsertedCount,
      deletedCount: delta.deletedCount,
      revision: nextRevision,
    });

    return {
      revision: nextRevision,
      updatedAt: nowIso,
      changedStores: delta.changedStores,
      upsertedCount: delta.upsertedCount,
      deletedCount: delta.deletedCount,
    };
  }

  async replaceAll(
    state: AppDataState,
    options?: {
      migratedFromLegacyAt?: string;
      migratedFromSource?: string;
    }
  ): Promise<CommitResult> {
    if (this.failNextWriteError) {
      const err = this.failNextWriteError;
      this.failNextWriteError = null;
      throw err;
    }

    const nowIso = new Date().toISOString();
    const nextRevision = (this.meta?.revision ?? 0) + 1;

    this.stores.classrooms.clear();
    for (const item of state.classrooms) {
      this.stores.classrooms.set(item.id, cloneRecord(item));
    }
    this.stores.students.clear();
    for (const item of state.students) {
      this.stores.students.set(item.id, cloneRecord(item));
    }
    this.stores.rubrics.clear();
    for (const item of state.rubrics) {
      this.stores.rubrics.set(item.id, cloneRecord(item));
    }
    this.stores.sessions.clear();
    for (const item of state.sessions) {
      this.stores.sessions.set(item.id, cloneRecord(item));
    }

    this.meta = {
      key: 'app_meta',
      schemaVersion: STORAGE_SCHEMA_VERSION_V4,
      revision: nextRevision,
      updatedAt: nowIso,
      migratedFromLegacyAt:
        options?.migratedFromLegacyAt ?? this.meta?.migratedFromLegacyAt,
      migratedFromSource:
        options?.migratedFromSource ?? this.meta?.migratedFromSource,
    };

    const upsertedCount =
      state.classrooms.length +
      state.students.length +
      state.rubrics.length +
      state.sessions.length;

    this.commitHistory.push({
      type: 'replace',
      changedStores: [...ENTITY_STORES],
      upsertedCount,
      deletedCount: 0,
      revision: nextRevision,
    });

    return {
      revision: nextRevision,
      updatedAt: nowIso,
      changedStores: [...ENTITY_STORES],
      upsertedCount,
      deletedCount: 0,
    };
  }

  async clearAll(): Promise<void> {
    this.stores.classrooms.clear();
    this.stores.students.clear();
    this.stores.rubrics.clear();
    this.stores.sessions.clear();
    this.meta = null;
    this.commitHistory = [];
  }

  close(): void {
    // No-op for memory backend
  }
}

export function createDefaultDbBackend(): RubrikDbBackend {
  if (typeof indexedDB !== 'undefined') {
    return new IndexedDbBackend(RUBRIK_DB_NAME);
  }
  return new MemoryDbBackend();
}
