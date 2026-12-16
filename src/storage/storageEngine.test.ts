import test from 'node:test';
import assert from 'node:assert/strict';
import type { Classroom, EvaluationSession, Rubric, Student } from '../types.ts';
import {
  INITIAL_CLASSROOMS,
  INITIAL_RUBRICS,
  INITIAL_SESSIONS,
  INITIAL_STUDENTS,
} from '../data/seedData.ts';
import type { AppDataState } from './types.ts';
import { createVerifiedBackupBundle } from './backupChecksum.ts';
import {
  STORAGE_KEY,
  __clearMemoryIndexedDbForTests,
  __setMemoryIndexedDbSnapshotForTests,
} from './stateNormalizer.ts';
import {
  MemoryDbBackend,
  computeStateDelta,
  createStorageEngine,
  reconcileBuiltInRubricsInState,
  retireLegacyLocalStorageBlobs,
} from './index.ts';

function createMockLocalStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    storage: {
      get length() {
        return map.size;
      },
      clear() {
        map.clear();
      },
      getItem(key: string) {
        return map.has(key) ? map.get(key)! : null;
      },
      key(index: number) {
        return Array.from(map.keys())[index] ?? null;
      },
      removeItem(key: string) {
        map.delete(key);
      },
      setItem(key: string, value: string) {
        map.set(key, String(value));
      },
    } as Storage,
  };
}

function withMockLocalStorage<T>(
  initial: Record<string, string>,
  fn: (map: Map<string, string>) => Promise<T> | T
): Promise<T> {
  const prev = (globalThis as { localStorage?: Storage }).localStorage;
  const mock = createMockLocalStorage(initial);
  (globalThis as { localStorage?: Storage }).localStorage = mock.storage;
  return Promise.resolve()
    .then(() => fn(mock.map))
    .finally(() => {
      if (prev === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        (globalThis as { localStorage?: Storage }).localStorage = prev;
      }
      __clearMemoryIndexedDbForTests();
    });
}

function makeSeed(): AppDataState {
  return {
    classrooms: [...INITIAL_CLASSROOMS],
    students: [...INITIAL_STUDENTS],
    rubrics: [...INITIAL_RUBRICS],
    sessions: [...INITIAL_SESSIONS],
  };
}

function makeClassroom(id = 'cls-1', name = '11-A'): Classroom {
  return {
    id,
    name,
    gradeLevel: '11. Sınıf',
    subject: 'Türk Dili ve Edebiyatı',
    academicYear: '2026-2027',
  };
}

function makeStudent(id = 'stu-1', classId = 'cls-1', num = '101'): Student {
  return {
    id,
    studentNumber: num,
    firstName: 'Ayşe',
    lastName: 'Yılmaz',
    fullName: 'Ayşe Yılmaz',
    classId,
  };
}

function makeSession(
  id = 'ses-1',
  classId = 'cls-1',
  rubricId = INITIAL_RUBRICS[0].id
): EvaluationSession {
  return {
    id,
    title: 'Konuşma Sınavı 1',
    classId,
    rubricId,
    date: '2026-12-15',
    status: 'in_progress',
    mode: 'individual',
    evaluations: {},
    groups: [],
    generalSessionNote: '',
  };
}

test('v4 Storage Engine: fresh boot initializes normalized stores with zero localStorage data blob writes', async () => {
  await withMockLocalStorage({}, async (lsMap) => {
    const backend = new MemoryDbBackend();
    const engine = createStorageEngine(backend);

    const init = await engine.initialize(makeSeed());
    assert.equal(init.source, 'seed_initialized');
    assert.equal(init.writeLocked, false);
    assert.equal(init.revision, 1);
    assert.equal(init.state.rubrics.length, INITIAL_RUBRICS.length);

    // localStorage must NOT contain the legacy monolithic v3 blob
    assert.equal(lsMap.has(STORAGE_KEY), false);

    // Subsequent boot reads directly from v4 IndexedDB without re-running migration
    const engine2 = createStorageEngine(backend);
    const secondInit = await engine2.initialize(makeSeed());
    assert.equal(secondInit.source, 'indexeddb_v4');
    assert.equal(secondInit.revision, 1);
    assert.equal(secondInit.state.rubrics.length, INITIAL_RUBRICS.length);
  });
});

test('v4 Storage Engine: entity-level delta writes touch ONLY modified stores and skip unchanged commits', async () => {
  await withMockLocalStorage({}, async (lsMap) => {
    const backend = new MemoryDbBackend();
    const engine = createStorageEngine(backend);
    const init = await engine.initialize(makeSeed());

    const cls = makeClassroom();
    const stu = makeStudent();
    const ses = makeSession();

    // 1. Add classroom + student + session
    const state1: AppDataState = {
      classrooms: [cls],
      students: [stu],
      rubrics: init.state.rubrics,
      sessions: [ses],
    };
    const commit1 = await engine.commitState(state1);
    assert.equal(commit1.ok, true);
    assert.equal(commit1.skipped, false);
    assert.deepEqual(commit1.changedStores, ['classrooms', 'students', 'sessions']);
    assert.equal(commit1.upsertedCount, 3);
    assert.equal(commit1.deletedCount, 0);
    assert.equal(commit1.revision, 2);

    // 2. Identical state commit is skipped with 0 DB writes
    const commitNoop = await engine.commitState(state1);
    assert.equal(commitNoop.ok, true);
    assert.equal(commitNoop.skipped, true);
    assert.equal(commitNoop.revision, 2);

    // 3. Grading 1 student touches ONLY the `sessions` store (classrooms, students, rubrics untouched!)
    const updatedSes: EvaluationSession = {
      ...ses,
      evaluations: {
        [stu.id]: {
          studentId: stu.id,
          criterionScores: { 'crit-ie-1': 4 },
          note: 'Çok başarılı sunum',
          tags: ['Aktif Katılım'],
          updatedAt: '2026-12-15T10:00:00.000Z',
        },
      },
    };
    const state2: AppDataState = {
      classrooms: state1.classrooms,
      students: state1.students,
      rubrics: state1.rubrics,
      sessions: [updatedSes],
    };
    const commit2 = await engine.commitState(state2);
    assert.equal(commit2.ok, true);
    assert.deepEqual(commit2.changedStores, ['sessions']);
    assert.equal(commit2.upsertedCount, 1);
    assert.equal(commit2.deletedCount, 0);
    assert.equal(commit2.revision, 3);

    // 4. Deleting a student touches ONLY the `students` store
    const state3: AppDataState = {
      ...state2,
      students: [],
    };
    const commit3 = await engine.commitState(state3);
    assert.equal(commit3.ok, true);
    assert.deepEqual(commit3.changedStores, ['students']);
    assert.equal(commit3.upsertedCount, 0);
    assert.equal(commit3.deletedCount, 1);
    assert.equal(commit3.revision, 4);

    // Verify zero app data was ever written to localStorage
    assert.equal(lsMap.has(STORAGE_KEY), false);

    // Verify full read-back from backend matches state3 exactly
    const persisted = await backend.readAll();
    assert.equal(persisted.state.classrooms.length, 1);
    assert.equal(persisted.state.students.length, 0);
    assert.equal(persisted.state.sessions.length, 1);
    assert.equal(
      persisted.state.sessions[0].evaluations[stu.id]?.criterionScores['crit-ie-1'],
      4
    );
  });
});

test('v4 Storage Engine: serialized write queue preserves final state across rapid concurrent commits', async () => {
  await withMockLocalStorage({}, async () => {
    const backend = new MemoryDbBackend();
    const engine = createStorageEngine(backend);
    const init = await engine.initialize(makeSeed());

    const cls = makeClassroom();
    const stu = makeStudent();
    const baseSession = makeSession();

    const commits = Array.from({ length: 10 }, (_, idx) => {
      const nextSession: EvaluationSession = {
        ...baseSession,
        generalSessionNote: `Revizyon #${idx + 1}`,
      };
      return engine.commitState({
        classrooms: [cls],
        students: [stu],
        rubrics: init.state.rubrics,
        sessions: [nextSession],
      });
    });

    const results = await Promise.all(commits);
    assert.equal(results.every((r) => r.ok), true);
    assert.equal(results[results.length - 1].revision, 11);

    const persisted = await backend.readAll();
    assert.equal(persisted.state.sessions[0].generalSessionNote, 'Revizyon #10');
  });
});

test('v4 Storage Engine: one-time lossless legacy v3 localStorage migration retires heavy blob after verified commit', async () => {
  const cls = makeClassroom('cls-legacy', '11-B');
  const stu = makeStudent('stu-legacy', 'cls-legacy', '205');
  const ses = makeSession('ses-legacy', 'cls-legacy', INITIAL_RUBRICS[0].id);
  ses.evaluations[stu.id] = {
    studentId: stu.id,
    criterionScores: { 'crit-ie-1': 3, 'crit-ie-2': 4 },
    note: 'Eski v3 oturumu',
    tags: [],
    updatedAt: '2026-12-10T09:00:00.000Z',
  };

  const legacyState: AppDataState = {
    classrooms: [cls],
    students: [stu],
    rubrics: [...INITIAL_RUBRICS],
    sessions: [ses],
  };
  const legacyBundle = createVerifiedBackupBundle(legacyState);

  await withMockLocalStorage(
    {
      [STORAGE_KEY]: JSON.stringify(legacyBundle),
      rubrikpad_theme_mode_v1: 'dark',
    },
    async (lsMap) => {
      const backend = new MemoryDbBackend();
      const engine = createStorageEngine(backend);

      const init = await engine.initialize(makeSeed());
      assert.equal(init.source, 'migrated_legacy');
      assert.equal(init.writeLocked, false);
      assert.equal(init.legacyLocalStorageCleared, true);
      assert.equal(init.state.classrooms.length, 1);
      assert.equal(init.state.classrooms[0].name, '11-B');
      assert.equal(init.state.students.length, 1);
      assert.equal(init.state.students[0].studentNumber, '205');
      assert.equal(init.state.sessions.length, 1);
      assert.equal(
        init.state.sessions[0].evaluations[stu.id]?.criterionScores['crit-ie-2'],
        4
      );

      // Heavy legacy v3 blob MUST be retired from localStorage while tiny theme preference remains intact!
      assert.equal(lsMap.has(STORAGE_KEY), false);
      assert.equal(lsMap.get('rubrikpad_theme_mode_v1'), 'dark');

      // Meta records migration provenance
      const meta = await backend.readMeta();
      assert.equal(meta?.schemaVersion, 4);
      assert.ok(meta?.migratedFromLegacyAt);
      assert.equal(meta?.migratedFromSource, 'localStorage_v3');
    }
  );
});

test('v4 Storage Engine: corrupted legacy storage activates write-lock and refuses overwrite until explicit backup restore', async () => {
  await withMockLocalStorage(
    {
      [STORAGE_KEY]: '{corrupted-v3-payload',
    },
    async () => {
      __setMemoryIndexedDbSnapshotForTests(null);
      const backend = new MemoryDbBackend();
      const engine = createStorageEngine(backend);

      const init = await engine.initialize(makeSeed());
      assert.equal(init.source, 'corrupted_locked');
      assert.equal(init.writeLocked, true);
      assert.equal(engine.isWriteLocked(), true);

      // Attempting normal commit while write-locked MUST fail without writing to DB
      const blocked = await engine.commitState(makeSeed());
      assert.equal(blocked.ok, false);
      assert.equal(await backend.readMeta(), null);

      // Explicit full backup restore atomically replaces stores and unlocks write-lock
      const restoredState: AppDataState = {
        classrooms: [makeClassroom('cls-restored', '12-A')],
        students: [makeStudent('stu-restored', 'cls-restored', '309')],
        rubrics: [...INITIAL_RUBRICS],
        sessions: [],
      };
      const replaced = await engine.replaceAllState(restoredState);
      assert.equal(replaced.ok, true);
      assert.equal(engine.isWriteLocked(), false);

      const snapshot = await backend.readAll();
      assert.equal(snapshot.state.classrooms[0].name, '12-A');
      assert.equal(snapshot.state.students[0].studentNumber, '309');
    }
  );
});

test('v4 Storage Engine: reloadFromDbIfNewer syncs updates written by another tab without localStorage blobs', async () => {
  await withMockLocalStorage({}, async () => {
    const sharedBackend = new MemoryDbBackend();
    const tabA = createStorageEngine(sharedBackend);
    const tabB = createStorageEngine(sharedBackend);

    const initA = await tabA.initialize(makeSeed());
    const initB = await tabB.initialize(makeSeed());
    assert.equal(initA.revision, 1);
    assert.equal(initB.revision, 1);

    // Tab A adds a classroom
    const cls = makeClassroom('cls-tab-a', '10-C');
    const commitA = await tabA.commitState({
      ...initA.state,
      classrooms: [cls],
    });
    assert.equal(commitA.revision, 2);

    // Tab B checks for newer revision and loads directly from shared DB
    const syncB = await tabB.reloadFromDbIfNewer(commitA.revision);
    assert.equal(syncB.updated, true);
    assert.equal(syncB.revision, 2);
    assert.equal(syncB.state?.classrooms.length, 1);
    assert.equal(syncB.state?.classrooms[0].name, '10-C');

    // Calling again with same revision is a no-op
    const syncAgain = await tabB.reloadFromDbIfNewer(commitA.revision);
    assert.equal(syncAgain.updated, false);
  });
});

test('v4 Storage Engine: computeStateDelta skips unchanged references in O(1) and detects in-place mutations', () => {
  const cls1 = makeClassroom('cls-1', '11-A');
  const cls2 = makeClassroom('cls-2', '11-B');
  const prev: AppDataState = {
    classrooms: [cls1, cls2],
    students: [],
    rubrics: [],
    sessions: [],
  };
  const next: AppDataState = {
    classrooms: [cls1, { ...cls2, name: '11-B (Güncel)' }],
    students: [],
    rubrics: [],
    sessions: [],
  };

  const delta = computeStateDelta(prev, next);
  assert.equal(delta.isEmpty, false);
  assert.deepEqual(delta.changedStores, ['classrooms']);
  assert.equal(delta.classrooms.upserted.length, 1);
  assert.equal(delta.classrooms.upserted[0].id, 'cls-2');
  assert.equal(delta.classrooms.deletedIds.length, 0);
});

test('v4 Storage Engine: reconcileBuiltInRubricsInState adds missing built-in rubrics idempotently', () => {
  const partial: AppDataState = {
    classrooms: [],
    students: [],
    rubrics: [INITIAL_RUBRICS[0]],
    sessions: [],
  };
  const first = reconcileBuiltInRubricsInState(partial, INITIAL_RUBRICS);
  assert.equal(first.changed, true);
  assert.equal(first.state.rubrics.length, INITIAL_RUBRICS.length);

  const second = reconcileBuiltInRubricsInState(first.state, INITIAL_RUBRICS);
  assert.equal(second.changed, false);
});

test('v4 Storage Engine: retireLegacyLocalStorageBlobs clears legacy keys and preserves preferences', async () => {
  await withMockLocalStorage(
    {
      [STORAGE_KEY]: '{"old":true}',
      rubrikpad_state_v2: '{"v2":true}',
      rubrikpad_theme_mode_v1: 'system',
      rubrikpad_institution_settings_v1: '{"schoolName":"Atatürk Lisesi"}',
    },
    (lsMap) => {
      const removed = retireLegacyLocalStorageBlobs();
      assert.equal(removed, true);
      assert.equal(lsMap.has(STORAGE_KEY), false);
      assert.equal(lsMap.has('rubrikpad_state_v2'), false);
      assert.equal(lsMap.get('rubrikpad_theme_mode_v1'), 'system');
      assert.equal(
        lsMap.get('rubrikpad_institution_settings_v1'),
        '{"schoolName":"Atatürk Lisesi"}'
      );
    }
  );
});
