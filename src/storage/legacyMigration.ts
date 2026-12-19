import type { Rubric } from '../types.ts';
import {
  BOOK_PRESENTATION_RUBRIC_IDS,
  LEGACY_BOOK_PRESENTATION_RUBRIC,
  LEGACY_BOOK_PRESENTATION_RUBRIC_ID,
  LEGACY_V3_INFORMATIVE_BOOK_RUBRIC,
  LEGACY_V3_LITERARY_BOOK_RUBRIC,
  LITERARY_BOOK_PRESENTATION_RUBRIC_ID,
} from '../data/bookPresentationRubric.ts';
import { SPEAKING_EXAM_RUBRIC_ID } from '../data/speakingExamRubric.ts';
import { LISTENING_EXAM_RUBRIC_ID } from '../data/listeningExamRubric.ts';
import { updateBuiltInRubricTerminology } from '../data/rubricTerminology.ts';
import { freezeRubricSnapshot } from '../domain/rubricMigration.ts';
import type { AppDataState } from './types.ts';
import {
  INDEXEDDB_QUARANTINE_KEY,
  LEGACY_V2_BUNDLE_KEY,
  LEGACY_V2_KEYS,
  LEGACY_V3_ROLLBACK_KEY,
  LOCALSTORAGE_QUARANTINE_KEY,
  PRE_RESET_ROLLBACK_KEY,
  STORAGE_CONFLICT_BACKUP_KEY,
  STORAGE_KEY,
  loadInitialStateWithRecovery,
  normalizeAndMigrateState,
} from './stateNormalizer.ts';
import type { RubrikDbBackend } from './rubrikDb.ts';

const SYNTHETIC_CLASSROOM_IDS = new Set(['cls-7a', 'cls-8b', 'cls-6c']);
const SYNTHETIC_STUDENT_IDS = new Set([
  'stu-101', 'stu-102', 'stu-103', 'stu-104', 'stu-105', 'stu-106', 'stu-107', 'stu-108',
  'stu-201', 'stu-202', 'stu-203', 'stu-204', 'stu-205',
  'stu-301', 'stu-302', 'stu-303', 'stu-304',
]);
const SYNTHETIC_RUBRIC_IDS = new Set(['rub-lab', 'rub-pres', 'rub-group', 'rub-stem-8']);
const SYNTHETIC_SESSION_IDS = new Set(['ses-hist-1', 'ses-hist-2', 'ses-active-3']);

/**
 * One-time legacy migration sanitizer: strips obsolete synthetic demo entities
 * strictly during legacy storage migration — never during general app startup.
 */
export function stripSyntheticSeedEntities(state: AppDataState): {
  cleaned: AppDataState;
  hadSynthetic: boolean;
} {
  const classrooms = (state.classrooms || []).filter((c) => !SYNTHETIC_CLASSROOM_IDS.has(c.id));
  const students = (state.students || []).filter(
    (s) => !SYNTHETIC_STUDENT_IDS.has(s.id) && !SYNTHETIC_CLASSROOM_IDS.has(s.classId)
  );
  const rubrics = (state.rubrics || []).filter((r) => !SYNTHETIC_RUBRIC_IDS.has(r.id));
  const sessions = (state.sessions || []).filter(
    (ses) =>
      !SYNTHETIC_SESSION_IDS.has(ses.id) &&
      !SYNTHETIC_CLASSROOM_IDS.has(ses.classId) &&
      !SYNTHETIC_RUBRIC_IDS.has(ses.rubricId)
  );
  const hadSynthetic =
    classrooms.length !== (state.classrooms || []).length ||
    students.length !== (state.students || []).length ||
    rubrics.length !== (state.rubrics || []).length ||
    sessions.length !== (state.sessions || []).length;
  return { cleaned: { classrooms, students, rubrics, sessions }, hadSynthetic };
}

export interface ReconcileResult {
  state: AppDataState;
  changed: boolean;
}

/**
 * Pure, idempotent built-in rubric catalog reconciliation for v4 state.
 * Upgrades built-in templates when newer app versions ship while freezing
 * existing sessions' rubricSnapshot so historical scores never change.
 */
export function reconcileBuiltInRubricsInState(
  state: AppDataState,
  seedRubrics: readonly Rubric[]
): ReconcileResult {
  if (!seedRubrics || seedRubrics.length === 0) {
    return { state, changed: false };
  }

  const seedById = new Map(seedRubrics.map((sr) => [sr.id, sr]));
  const hasNewBookSeedRubrics = BOOK_PRESENTATION_RUBRIC_IDS.every((id) =>
    seedById.has(id)
  );
  const legacyBookRubricInState = state.rubrics.find(
    (r) => r.id === LEGACY_BOOK_PRESENTATION_RUBRIC_ID
  );
  const existingBookRubricsById = new Map<string, Rubric>();
  for (const r of state.rubrics) {
    if ((BOOK_PRESENTATION_RUBRIC_IDS as readonly string[]).includes(r.id)) {
      existingBookRubricsById.set(r.id, r);
    }
  }

  const oldSpeakingRubric = state.rubrics.find(
    (r) =>
      r.id === SPEAKING_EXAM_RUBRIC_ID &&
      (r.version ?? 1) <= 3 &&
      r.criteria.length === 7
  );
  const speakingSeed = seedById.get(SPEAKING_EXAM_RUBRIC_ID);
  const oldListeningRubric = state.rubrics.find(
    (r) =>
      r.id === LISTENING_EXAM_RUBRIC_ID &&
      (r.version ?? 1) <= 4 &&
      r.criteria.length === 5
  );
  const listeningSeed = seedById.get(LISTENING_EXAM_RUBRIC_ID);

  let sessionsUpdated = false;
  const syncedSessions = state.sessions.map((ses) => {
    if (
      oldSpeakingRubric &&
      speakingSeed &&
      ses.rubricId === SPEAKING_EXAM_RUBRIC_ID &&
      (!ses.rubricSnapshot || ses.rubricSnapshot.id !== ses.rubricId)
    ) {
      sessionsUpdated = true;
      return { ...ses, rubricSnapshot: freezeRubricSnapshot(oldSpeakingRubric) };
    }
    if (
      oldListeningRubric &&
      listeningSeed &&
      ses.rubricId === LISTENING_EXAM_RUBRIC_ID &&
      (!ses.rubricSnapshot || ses.rubricSnapshot.id !== ses.rubricId)
    ) {
      sessionsUpdated = true;
      return { ...ses, rubricSnapshot: freezeRubricSnapshot(oldListeningRubric) };
    }
    if (
      ses.rubricId === LEGACY_BOOK_PRESENTATION_RUBRIC_ID &&
      (!ses.rubricSnapshot ||
        ses.rubricSnapshot.id !== LEGACY_BOOK_PRESENTATION_RUBRIC_ID)
    ) {
      sessionsUpdated = true;
      return {
        ...ses,
        rubricSnapshot: freezeRubricSnapshot(
          legacyBookRubricInState || LEGACY_BOOK_PRESENTATION_RUBRIC
        ),
      };
    }
    if (
      (BOOK_PRESENTATION_RUBRIC_IDS as readonly string[]).includes(
        ses.rubricId
      ) &&
      (!ses.rubricSnapshot || ses.rubricSnapshot.id !== ses.rubricId)
    ) {
      const existingRubric = existingBookRubricsById.get(ses.rubricId);
      const fallbackV3 =
        ses.rubricId === LITERARY_BOOK_PRESENTATION_RUBRIC_ID
          ? LEGACY_V3_LITERARY_BOOK_RUBRIC
          : LEGACY_V3_INFORMATIVE_BOOK_RUBRIC;
      sessionsUpdated = true;
      return {
        ...ses,
        rubricSnapshot: freezeRubricSnapshot(existingRubric || fallbackV3),
      };
    }
    if (ses.rubricSnapshot) {
      const updatedSnapshot = updateBuiltInRubricTerminology(ses.rubricSnapshot);
      if (updatedSnapshot !== ses.rubricSnapshot) {
        sessionsUpdated = true;
        return { ...ses, rubricSnapshot: updatedSnapshot };
      }
    }
    return ses;
  });

  let rubricsUpdated = false;
  const filteredRubrics = hasNewBookSeedRubrics
    ? state.rubrics.filter((r) => {
        if (r.id === LEGACY_BOOK_PRESENTATION_RUBRIC_ID) {
          rubricsUpdated = true;
          return false;
        }
        return true;
      })
    : state.rubrics;

  const syncedRubrics = filteredRubrics.map((r) => {
    const seedMatch = seedById.get(r.id);
    if (
      seedMatch &&
      r.id === SPEAKING_EXAM_RUBRIC_ID &&
      (r.version ?? 1) <= 3 &&
      r.criteria.length === 7
    ) {
      rubricsUpdated = true;
      return { ...seedMatch };
    }
    if (
      seedMatch &&
      r.id === LISTENING_EXAM_RUBRIC_ID &&
      (r.version ?? 1) <= 4 &&
      r.criteria.length === 5
    ) {
      rubricsUpdated = true;
      return { ...seedMatch };
    }
    if (
      seedMatch &&
      (BOOK_PRESENTATION_RUBRIC_IDS as readonly string[]).includes(r.id) &&
      (r.version ?? 3) < (seedMatch.version ?? 4) &&
      (r.criteria.length === 7 ||
        ((r.version === 4 ||
          r.version === 5 ||
          r.version === 6 ||
          r.version === 7) &&
          r.criteria.length === 10))
    ) {
      rubricsUpdated = true;
      return r.criteria.length === 7
        ? { ...seedMatch }
        : {
            ...r,
            version: seedMatch.version,
            scoringMode: seedMatch.scoringMode,
            description: seedMatch.description,
            criteria: r.criteria.map((criterion, index) => {
              const seedCriterion = seedMatch.criteria[index];
              if (index === 0 && seedCriterion) {
                return {
                  ...criterion,
                  title: seedCriterion.title,
                  levels: seedCriterion.levels,
                  weight: seedCriterion.weight,
                  maxPoints: seedCriterion.maxPoints,
                };
              }
              return seedCriterion
                ? {
                    ...criterion,
                    weight: seedCriterion.weight,
                    maxPoints: seedCriterion.maxPoints,
                  }
                : criterion;
            }),
          };
    }
    const renamedRubric = updateBuiltInRubricTerminology(r);
    if (renamedRubric !== r) {
      rubricsUpdated = true;
    }
    if (seedMatch?.gradeLevel && r.gradeLevel !== seedMatch.gradeLevel) {
      rubricsUpdated = true;
      return { ...renamedRubric, gradeLevel: seedMatch.gradeLevel };
    }
    return renamedRubric;
  });

  const existingIds = new Set(syncedRubrics.map((r) => r.id));
  const missingSeedRubrics = seedRubrics.filter((sr) => !existingIds.has(sr.id));

  if (!sessionsUpdated && !rubricsUpdated && missingSeedRubrics.length === 0) {
    return { state, changed: false };
  }

  return {
    changed: true,
    state: {
      ...state,
      rubrics: [...syncedRubrics, ...missingSeedRubrics],
      sessions: syncedSessions,
    },
  };
}

/**
 * Retires legacy monolithic JSON blobs from localStorage AFTER verified v4 IndexedDB commit.
 * Reclaims the ~5 MB localStorage quota while preserving small UI preferences (theme, institution).
 */
export function retireLegacyLocalStorageBlobs(): boolean {
  if (typeof localStorage === 'undefined') {
    return false;
  }

  let removedAny = false;
  const keysToRemove: string[] = [
    STORAGE_KEY,
    LEGACY_V3_ROLLBACK_KEY,
    STORAGE_CONFLICT_BACKUP_KEY,
    PRE_RESET_ROLLBACK_KEY,
    LOCALSTORAGE_QUARANTINE_KEY,
    INDEXEDDB_QUARANTINE_KEY,
    LEGACY_V2_BUNDLE_KEY,
  ];
  for (const keyList of Object.values(LEGACY_V2_KEYS)) {
    for (const k of keyList) {
      keysToRemove.push(k);
    }
  }

  for (const key of keysToRemove) {
    try {
      if (localStorage.getItem(key) !== null) {
        localStorage.removeItem(key);
        removedAny = true;
      }
    } catch {
      // Ignore storage access errors
    }
  }
  return removedAny;
}

export interface LegacyMigrationResult {
  state: AppDataState;
  source: 'migrated_legacy' | 'seed_initialized' | 'corrupted_locked';
  revision: number;
  writeLocked: boolean;
  legacyLocalStorageCleared: boolean;
  recoveryNotice?: string;
  error?: string;
}

/**
 * Runs one-time lossless migration from legacy v1/v2/v3 storage (localStorage & legacy IndexedDB)
 * into the normalized v4 IndexedDB backend.
 */
export async function bootstrapOrMigrateLegacyStorage(
  backend: RubrikDbBackend,
  fallbackSeed: AppDataState
): Promise<LegacyMigrationResult> {
  const legacy = await loadInitialStateWithRecovery(fallbackSeed);

  if (legacy.writeLocked) {
    return {
      state: normalizeAndMigrateState(fallbackSeed),
      source: 'corrupted_locked',
      revision: 0,
      writeLocked: true,
      legacyLocalStorageCleared: false,
      error:
        legacy.error ||
        'Önceki depolama sürümündeki kayıtlar bozulmuş ve doğrulanamadı. Veri kaybını önlemek için otomatik kayıt duraklatıldı; yedeğinizden geri yükleyebilirsiniz.',
    };
  }

  const isLegacyDataPresent = legacy.source !== 'seed_fallback';
  const sourceState = isLegacyDataPresent
    ? stripSyntheticSeedEntities(legacy.state).cleaned
    : legacy.state;
  const normalized = normalizeAndMigrateState(sourceState);
  const reconciled = reconcileBuiltInRubricsInState(
    normalized,
    fallbackSeed.rubrics
  );
  const finalState = reconciled.state;
  const nowIso = new Date().toISOString();

  const commit = await backend.replaceAll(
    finalState,
    isLegacyDataPresent
      ? {
          migratedFromLegacyAt: nowIso,
          migratedFromSource: legacy.source,
        }
      : undefined
  );

  // Verify read-back counts match before retiring heavy localStorage blobs
  const verify = await backend.readAll();
  const countsMatch =
    verify.state.classrooms.length === finalState.classrooms.length &&
    verify.state.students.length === finalState.students.length &&
    verify.state.rubrics.length === finalState.rubrics.length &&
    verify.state.sessions.length === finalState.sessions.length;

  const legacyLocalStorageCleared = countsMatch
    ? retireLegacyLocalStorageBlobs()
    : false;

  if (isLegacyDataPresent) {
    return {
      state: finalState,
      source: 'migrated_legacy',
      revision: commit.revision,
      writeLocked: false,
      legacyLocalStorageCleared,
      recoveryNotice:
        'Mevcut kayıtlarınız yeni yüksek kapasiteli yerel veritabanı yapısına (v4) kayıpsız olarak aktarıldı.',
    };
  }

  return {
    state: finalState,
    source: 'seed_initialized',
    revision: commit.revision,
    writeLocked: false,
    legacyLocalStorageCleared,
  };
}
