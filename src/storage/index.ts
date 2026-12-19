export {
  parseJsonSafelyWithoutPrototypePollution,
  type AppDataState,
  type LegacyRpkHashAlgorithm,
  type LegacyRpkChecksumOptions,
  type BackupParseResult,
  type LegacyBackupImportResult,
} from './types.ts';

export {
  INSTITUTION_SETTINGS_STORAGE_KEY,
  DEFAULT_INSTITUTION_SETTINGS,
  sanitizeInstitutionSettings,
  loadInstitutionSettings,
  saveInstitutionSettings,
  __clearInstitutionSettingsForTests,
  THEME_MODE_STORAGE_KEY,
  sanitizeThemeMode,
  getSystemPrefersDark,
  resolveEffectiveTheme,
  loadThemeMode,
  saveThemeMode,
  __clearThemeModeForTests,
  SCORING_ENTRY_MODE_STORAGE_KEY,
  sanitizeScoringEntryMode,
  loadScoringEntryMode,
  saveScoringEntryMode,
  __clearScoringEntryModeForTests,
  type ScoringEntryMode,
  SWIPE_GRADING_ENABLED_STORAGE_KEY,
  sanitizeSwipeGradingEnabled,
  loadSwipeGradingEnabled,
  saveSwipeGradingEnabled,
  __clearSwipeGradingEnabledForTests,
} from './preferences.ts';

export {
  CURRENT_SCHEMA_VERSION,
  MAX_BACKUP_JSON_BYTES,
  sha256Hex,
  computePayloadChecksum,
  computeRpkHashFromSerialized,
  computeInitialV3RpkChecksum,
  computeLegacyRpkChecksum,
  validateFullAppDataStructure,
  createVerifiedBackupBundle,
  verifyAndParseBackupBundle,
  importLegacyBackupBundle,
} from './backupChecksum.ts';

export {
  STORAGE_KEY,
  LEGACY_V3_ROLLBACK_KEY,
  STORAGE_CONFLICT_BACKUP_KEY,
  PRE_RESET_ROLLBACK_KEY,
  LOCALSTORAGE_QUARANTINE_KEY,
  INDEXEDDB_QUARANTINE_KEY,
  LEGACY_V2_BUNDLE_KEY,
  LEGACY_V2_KEYS,
  migrateV2ToV3,
  normalizeAndMigrateState,
  loadLegacyV2FromLocalStorage,
  loadVerifiedInitialStateWithMeta,
  loadVerifiedInitialState,
  loadInitialStateWithRecovery,
  getV3RollbackBackup,
  getStorageConflictBackup,
  getQuarantinedIndexedDbBackup,
  __clearMemoryIndexedDbForTests,
  __setMemoryIndexedDbSnapshotForTests,
  __getMemoryIndexedDbSnapshotForTests,
} from './stateNormalizer.ts';

export {
  RUBRIK_DB_NAME,
  RUBRIK_DB_VERSION,
  STORAGE_SCHEMA_VERSION_V4,
  ENTITY_STORES,
  IndexedDbBackend,
  MemoryDbBackend,
  computeStateDelta,
  createDefaultDbBackend,
  type EntityStoreName,
  type DbStoreName,
  type DbMetaRecord,
  type EntityDelta,
  type StateDelta,
  type DbSnapshot,
  type CommitResult,
  type RubrikDbBackend,
} from './rubrikDb.ts';

export {
  SYNC_CHANNEL_NAME,
  SYNC_PING_STORAGE_KEY,
  notifySiblingTabsOfCommit,
  subscribeToSiblingTabCommits,
  type CrossTabCommitEvent,
} from './syncChannel.ts';

export {
  reconcileBuiltInRubricsInState,
  stripSyntheticSeedEntities,
  retireLegacyLocalStorageBlobs,
  bootstrapOrMigrateLegacyStorage,
  type ReconcileResult,
  type LegacyMigrationResult,
} from './legacyMigration.ts';

export {
  RubrikStorageEngine,
  createStorageEngine,
  appStorageEngine,
  type StorageInitSource,
  type StorageInitResult,
  type StorageCommitResult,
  type StorageDiagnostics,
} from './storageEngine.ts';
