import type {
  Classroom,
  EvaluationSession,
  Rubric,
  Student,
} from '../types.ts';

export interface AppDataState {
  classrooms: Classroom[];
  students: Student[];
  rubrics: Rubric[];
  sessions: EvaluationSession[];
}

export type LegacyRpkHashAlgorithm =
  | 'cyrb53_16'
  | 'cyrb53_no_len_16'
  | 'dual_fnv1a_djb2_16'
  | 'fnv1a_8'
  | 'fnv1a_float_8'
  | 'fnv1_8'
  | 'djb2_8'
  | 'djb2_add_8'
  | 'java31_8'
  | 'sdbm_8'
  | 'cyrb53_8'
  | 'fnv1a_base36'
  | 'djb2_base36'
  | 'fnv1a_len_hex';

export interface LegacyRpkChecksumOptions {
  omitFullName?: boolean;
  studentFields?:
    | 'with_full_name'
    | 'omit_full_name'
    | 'only_full_name'
    | 'v3_turn1_no_archived'
    | 'v3_turn1_only_full_name_no_archived';
  rubricFields?:
    | 'v3_latest'
    | 'v3_with_version_created'
    | 'v3_without_maxpoints_required'
    | 'v3_turn1_minimal';
  groupFields?:
    | 'v3_latest'
    | 'v3_without_last_applied'
    | 'v3_initial_minimal'
    | 'v3_turn1_original';
  evaluationFields?:
    | 'v3_latest'
    | 'v3_with_updated_at'
    | 'v3_without_group_id'
    | 'v3_without_group_direct'
    | 'v3_audit2_exact'
    | 'v3_initial_minimal'
    | 'v3_turn1_original'
    | 'raw_record';
  sessionFields?:
    | 'v3_with_extras'
    | 'v3_standard'
    | 'v3_turn1_no_general_note';
  includeSessionExtras?: boolean;
  includeAuditAndUndo?: boolean;
  rawPayloadDirect?: boolean;
  canonicalize?: boolean;
  sortScoreMaps?: boolean;
  hashAlgorithm?: LegacyRpkHashAlgorithm;
}

export interface BackupParseResult {
  isValid: boolean;
  error?: string;
  state?: AppDataState;
  requiresLegacyImport?: boolean;
  upgradedFromRpkChecksum?: boolean;
}

export interface LegacyBackupImportResult {
  isValid: boolean;
  error?: string;
  state?: AppDataState;
  migratedFromV2: boolean;
  newChecksum?: string;
}

/**
 * Safely parses JSON while stripping dangerous prototype-pollution keys (`__proto__`, `constructor`, `prototype`).
 */
export function parseJsonSafelyWithoutPrototypePollution<T = unknown>(
  jsonString: string
): T {
  return JSON.parse(jsonString, (key, value) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return undefined;
    }
    return value;
  }) as T;
}
