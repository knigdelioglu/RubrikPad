import type {
  Classroom,
  EvaluationSession,
  Rubric,
  Student,
  VerifiedBackupBundle,
} from '../types.ts';
import {
  parseJsonSafelyWithoutPrototypePollution,
  type AppDataState,
  type BackupParseResult,
  type LegacyBackupImportResult,
  type LegacyRpkChecksumOptions,
  type LegacyRpkHashAlgorithm,
} from './types.ts';
import { migrateV2ToV3, normalizeAndMigrateState } from './schemaMigration.ts';

export const CURRENT_SCHEMA_VERSION = 3;
export const MAX_BACKUP_JSON_BYTES = 15 * 1024 * 1024; // 15 MB upper bound against OOM / DoS

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * Pure TypeScript synchronous SHA-256 implementation (FIPS 180-4) operating on UTF-8 bytes.
 */
export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLenHi = Math.floor((bytes.length * 8) / 0x100000000);
  const bitLenLo = (bytes.length * 8) >>> 0;

  const paddedLength = (((bytes.length + 8) >> 6) + 1) << 6;
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, bitLenHi, false);
  view.setUint32(paddedLength - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const v15 = w[i - 15];
      const s0 =
        ((v15 >>> 7) | (v15 << 25)) ^
        ((v15 >>> 18) | (v15 << 14)) ^
        (v15 >>> 3);
      const v2 = w[i - 2];
      const s1 =
        ((v2 >>> 17) | (v2 << 15)) ^
        ((v2 >>> 19) | (v2 << 13)) ^
        (v2 >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 =
        ((e >>> 6) | (e << 26)) ^
        ((e >>> 11) | (e << 21)) ^
        ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 =
        ((a >>> 2) | (a << 30)) ^
        ((a >>> 13) | (a << 19)) ^
        ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

function canonicalizeForChecksum(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeForChecksum(item));
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sortedKeys = Object.keys(record).sort();
    const result: Record<string, unknown> = {};
    for (const k of sortedKeys) {
      if (record[k] !== undefined) {
        result[k] = canonicalizeForChecksum(record[k]);
      }
    }
    return result;
  }
  return value;
}

/**
 * Computes a deterministic SHA-256 integrity checksum (`sha256-<64_hex>`) covering the full app state.
 */
export function computePayloadChecksum(payload: AppDataState): string {
  const fullDataToHash = {
    classrooms: (payload.classrooms || []).map((c) => ({
      ...c,
      id: c.id,
      name: c.name,
      gradeLevel: c.gradeLevel,
      subject: c.subject,
      academicYear: c.academicYear,
    })),
    students: (payload.students || []).map((s) => ({
      ...s,
      id: s.id,
      studentNumber: s.studentNumber,
      firstName: s.firstName || '',
      lastName: s.lastName || '',
      fullName: s.fullName,
      classId: s.classId,
      archived: Boolean(s.archived),
      updatedAt: s.updatedAt || null,
      auditLog: (s.auditLog || []).map((entry) => ({
        timestamp: entry.timestamp,
        action: entry.action,
        details: entry.details,
      })),
    })),
    rubrics: (payload.rubrics || []).map((r) => ({
      ...r,
      id: r.id,
      title: r.title,
      subject: r.subject,
      description: r.description,
      maxLevelPoints: r.maxLevelPoints,
      createdAt: r.createdAt || '',
      version: r.version ?? 3,
      criteria: (r.criteria || []).map((c) => ({
        ...c,
        id: c.id,
        title: c.title,
        category: c.category,
        weight: c.weight,
        maxPoints: c.maxPoints ?? c.weight,
        required: c.required !== false,
        levels: (c.levels || []).map((l) => ({
          ...l,
          level: l.level,
          label: l.label,
          points: l.points,
          description: l.description,
        })),
      })),
    })),
    sessions: (payload.sessions || []).map((ses) => ({
      ...ses,
      id: ses.id,
      title: ses.title,
      classId: ses.classId,
      classIds:
        Array.isArray(ses.classIds) && ses.classIds.length > 0
          ? ses.classIds
          : [ses.classId],
      rubricId: ses.rubricId,
      rubricSnapshot: ses.rubricSnapshot || null,
      date: ses.date,
      status: ses.status,
      mode: ses.mode,
      generalSessionNote: ses.generalSessionNote || '',
      groups: (ses.groups || []).map((g) => ({
        ...g,
        id: g.id,
        name: g.name,
        studentIds: g.studentIds || [],
        criterionScores: g.criterionScores || {},
        directCriterionScores: g.directCriterionScores || {},
        groupNote: g.groupNote || '',
        lastAppliedAt: g.lastAppliedAt || null,
      })),
      evaluations: Object.keys(ses.evaluations || {})
        .sort()
        .map((stuId) => {
          const ev = ses.evaluations[stuId];
          return {
            ...ev,
            studentId: ev.studentId || stuId,
            criterionScores: ev.criterionScores || {},
            directCriterionScores: ev.directCriterionScores || {},
            groupCriterionScores: ev.groupCriterionScores || {},
            groupDirectScores: ev.groupDirectScores || {},
            groupNote: ev.groupNote || '',
            groupId: ev.groupId || null,
            activeScoreSource: ev.activeScoreSource || 'individual',
            note: ev.note || '',
            tags: ev.tags || [],
            evaluatedViaGroup: ev.evaluatedViaGroup || null,
            updatedAt: ev.updatedAt || '',
          };
        }),
      undoHistory: (ses.undoHistory || []).map((u) => ({
        ...u,
        id: u.id,
        timestamp: u.timestamp,
        scope: u.scope,
        studentId: u.studentId || null,
        criterionId: u.criterionId || null,
        groupId: u.groupId || null,
        description: u.description,
        previousEvaluations: u.previousEvaluations || {},
        previousGroups: u.previousGroups || null,
        previousRubricId: u.previousRubricId || null,
        previousRubricSnapshot: u.previousRubricSnapshot || null,
      })),
    })),
  };

  const canonical = JSON.stringify(canonicalizeForChecksum(fullDataToHash));
  return `sha256-${sha256Hex(canonical)}`;
}

export function computeRpkHashFromSerialized(
  serialized: string,
  algorithm: LegacyRpkHashAlgorithm = 'cyrb53_16'
): string {
  if (
    algorithm === 'fnv1a_8' ||
    algorithm === 'fnv1a_base36' ||
    algorithm === 'fnv1a_len_hex'
  ) {
    let h = 0x811c9dc5;
    for (let i = 0; i < serialized.length; i++) {
      h ^= serialized.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    const u = h >>> 0;
    if (algorithm === 'fnv1a_base36') {
      return `rpk-${u.toString(36)}`;
    }
    if (algorithm === 'fnv1a_len_hex') {
      return `rpk-${u.toString(16).padStart(8, '0')}-${serialized.length.toString(16)}`;
    }
    return `rpk-${u.toString(16).padStart(8, '0')}`;
  }

  if (algorithm === 'fnv1a_float_8') {
    let h = 0x811c9dc5;
    for (let i = 0; i < serialized.length; i++) {
      h ^= serialized.charCodeAt(i);
      h = (h * 0x01000193) >>> 0;
    }
    return `rpk-${(h >>> 0).toString(16).padStart(8, '0')}`;
  }

  if (algorithm === 'fnv1_8') {
    let h = 0x811c9dc5;
    for (let i = 0; i < serialized.length; i++) {
      h = Math.imul(h, 0x01000193);
      h ^= serialized.charCodeAt(i);
    }
    return `rpk-${(h >>> 0).toString(16).padStart(8, '0')}`;
  }

  if (algorithm === 'djb2_8' || algorithm === 'djb2_base36') {
    let h = 5381;
    for (let i = 0; i < serialized.length; i++) {
      h = (Math.imul(h, 33) ^ serialized.charCodeAt(i)) >>> 0;
    }
    const u = h >>> 0;
    if (algorithm === 'djb2_base36') {
      return `rpk-${u.toString(36)}`;
    }
    return `rpk-${u.toString(16).padStart(8, '0')}`;
  }

  if (algorithm === 'djb2_add_8') {
    let h = 5381;
    for (let i = 0; i < serialized.length; i++) {
      h = ((h << 5) + h + serialized.charCodeAt(i)) >>> 0;
    }
    return `rpk-${(h >>> 0).toString(16).padStart(8, '0')}`;
  }

  if (algorithm === 'java31_8') {
    let h = 0;
    for (let i = 0; i < serialized.length; i++) {
      h = ((h << 5) - h + serialized.charCodeAt(i)) | 0;
    }
    return `rpk-${(h >>> 0).toString(16).padStart(8, '0')}`;
  }

  if (algorithm === 'sdbm_8') {
    let h = 0;
    for (let i = 0; i < serialized.length; i++) {
      h = (serialized.charCodeAt(i) + (h << 6) + (h << 16) - h) >>> 0;
    }
    return `rpk-${(h >>> 0).toString(16).padStart(8, '0')}`;
  }

  if (algorithm === 'dual_fnv1a_djb2_16') {
    let h1 = 0x811c9dc5;
    let h2 = 5381;
    for (let i = 0; i < serialized.length; i++) {
      const ch = serialized.charCodeAt(i);
      h1 ^= ch;
      h1 = Math.imul(h1, 0x01000193);
      h2 = (Math.imul(h2, 33) ^ ch) >>> 0;
    }
    const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
    const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
    return `rpk-${hex1}${hex2}`;
  }

  let h1 =
    algorithm === 'cyrb53_no_len_16'
      ? 0xdeadbeef
      : 0xdeadbeef ^ serialized.length;
  let h2 =
    algorithm === 'cyrb53_no_len_16'
      ? 0x41c6ce57
      : 0x41c6ce57 ^ serialized.length;
  for (let i = 0; i < serialized.length; i++) {
    const ch = serialized.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);

  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  if (algorithm === 'cyrb53_8') {
    return `rpk-${hex1}`;
  }
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `rpk-${hex1}${hex2}`;
}

function buildLegacyV3DataProjection(
  payload: AppDataState,
  options?: LegacyRpkChecksumOptions
): unknown {
  if (options?.rawPayloadDirect) {
    return {
      classrooms: payload.classrooms || [],
      students: payload.students || [],
      rubrics: payload.rubrics || [],
      sessions: payload.sessions || [],
    };
  }

  const formatMap = (
    map: Record<string, number | null> | undefined
  ): Record<string, number | null> => {
    const src = map || {};
    if (!options?.sortScoreMaps) return src;
    const out: Record<string, number | null> = {};
    for (const k of Object.keys(src).sort()) {
      out[k] = src[k];
    }
    return out;
  };

  const stuMode =
    options?.studentFields ??
    (options?.omitFullName ? 'omit_full_name' : 'with_full_name');
  const rubMode = options?.rubricFields ?? 'v3_latest';
  const grpMode = options?.groupFields ?? 'v3_latest';
  const evalMode = options?.evaluationFields ?? 'v3_latest';
  const sesMode =
    options?.sessionFields ??
    (options?.includeSessionExtras === false
      ? 'v3_standard'
      : 'v3_with_extras');
  const includeAuditAndUndo = Boolean(options?.includeAuditAndUndo);

  return {
    classrooms: (payload.classrooms || []).map((c) => ({
      id: c.id,
      name: c.name,
      gradeLevel: c.gradeLevel,
      subject: c.subject,
      academicYear: c.academicYear,
    })),
    students: (payload.students || []).map((s) => {
      const base =
        stuMode === 'omit_full_name'
          ? {
              id: s.id,
              studentNumber: s.studentNumber,
              firstName: s.firstName || '',
              lastName: s.lastName || '',
              classId: s.classId,
              archived: Boolean(s.archived),
            }
          : stuMode === 'only_full_name'
          ? {
              id: s.id,
              studentNumber: s.studentNumber,
              fullName: s.fullName,
              classId: s.classId,
              archived: Boolean(s.archived),
            }
          : stuMode === 'v3_turn1_no_archived'
          ? {
              id: s.id,
              studentNumber: s.studentNumber,
              firstName: s.firstName || '',
              lastName: s.lastName || '',
              fullName: s.fullName,
              classId: s.classId,
            }
          : stuMode === 'v3_turn1_only_full_name_no_archived'
          ? {
              id: s.id,
              studentNumber: s.studentNumber,
              fullName: s.fullName,
              classId: s.classId,
            }
          : {
              id: s.id,
              studentNumber: s.studentNumber,
              firstName: s.firstName || '',
              lastName: s.lastName || '',
              fullName: s.fullName,
              classId: s.classId,
              archived: Boolean(s.archived),
            };

      if (!includeAuditAndUndo) return base;
      return {
        ...base,
        updatedAt: s.updatedAt || null,
        auditLog: (s.auditLog || []).map((entry) => ({
          timestamp: entry.timestamp,
          action: entry.action,
          details: entry.details,
        })),
      };
    }),
    rubrics: (payload.rubrics || []).map((r) => {
      if (rubMode === 'v3_turn1_minimal') {
        return {
          id: r.id,
          title: r.title,
          subject: r.subject,
          description: r.description,
          maxLevelPoints: r.maxLevelPoints,
          criteria: (r.criteria || []).map((c) => ({
            id: c.id,
            title: c.title,
            weight: c.weight,
            maxPoints: c.maxPoints ?? c.weight,
          })),
        };
      }
      if (rubMode === 'v3_without_maxpoints_required') {
        return {
          id: r.id,
          title: r.title,
          subject: r.subject,
          description: r.description,
          maxLevelPoints: r.maxLevelPoints,
          criteria: (r.criteria || []).map((c) => ({
            id: c.id,
            title: c.title,
            category: c.category,
            weight: c.weight,
            levels: (c.levels || []).map((l) => ({
              level: l.level,
              label: l.label,
              points: l.points,
              description: l.description,
            })),
          })),
        };
      }
      if (rubMode === 'v3_with_version_created') {
        return {
          id: r.id,
          title: r.title,
          subject: r.subject,
          description: r.description,
          maxLevelPoints: r.maxLevelPoints,
          createdAt: r.createdAt || '',
          version: r.version ?? 3,
          criteria: (r.criteria || []).map((c) => ({
            id: c.id,
            title: c.title,
            category: c.category,
            weight: c.weight,
            maxPoints: c.maxPoints ?? c.weight,
            required: c.required !== false,
            levels: (c.levels || []).map((l) => ({
              level: l.level,
              label: l.label,
              points: l.points,
              description: l.description,
            })),
          })),
        };
      }
      return {
        id: r.id,
        title: r.title,
        subject: r.subject,
        description: r.description,
        maxLevelPoints: r.maxLevelPoints,
        criteria: (r.criteria || []).map((c) => ({
          id: c.id,
          title: c.title,
          category: c.category,
          weight: c.weight,
          maxPoints: c.maxPoints ?? c.weight,
          required: c.required !== false,
          levels: (c.levels || []).map((l) => ({
            level: l.level,
            label: l.label,
            points: l.points,
            description: l.description,
          })),
        })),
      };
    }),
    sessions: (payload.sessions || []).map((ses) => {
      const mappedGroups = (ses.groups || []).map((g) => {
        if (grpMode === 'v3_turn1_original') {
          return {
            id: g.id,
            name: g.name,
            studentIds: g.studentIds || [],
            criterionScores: formatMap(g.criterionScores),
          };
        }
        if (grpMode === 'v3_initial_minimal') {
          return {
            id: g.id,
            name: g.name,
            studentIds: g.studentIds || [],
            criterionScores: formatMap(g.criterionScores),
            groupNote: g.groupNote || '',
          };
        }
        if (grpMode === 'v3_without_last_applied') {
          return {
            id: g.id,
            name: g.name,
            studentIds: g.studentIds || [],
            criterionScores: formatMap(g.criterionScores),
            directCriterionScores: formatMap(g.directCriterionScores),
            groupNote: g.groupNote || '',
          };
        }
        return {
          id: g.id,
          name: g.name,
          studentIds: g.studentIds || [],
          criterionScores: formatMap(g.criterionScores),
          directCriterionScores: formatMap(g.directCriterionScores),
          groupNote: g.groupNote || '',
          lastAppliedAt: g.lastAppliedAt || null,
        };
      });

      const mappedEvaluations =
        evalMode === 'raw_record'
          ? ses.evaluations || {}
          : Object.keys(ses.evaluations || {})
              .sort()
              .map((stuId) => {
                const ev = ses.evaluations[stuId];
                if (evalMode === 'v3_turn1_original') {
                  return {
                    studentId: ev.studentId || stuId,
                    criterionScores: formatMap(ev.criterionScores),
                    note: ev.note || '',
                    tags: ev.tags || [],
                  };
                }
                if (evalMode === 'v3_audit2_exact') {
                  return {
                    studentId: ev.studentId || stuId,
                    criterionScores: formatMap(ev.criterionScores),
                    directCriterionScores: formatMap(ev.directCriterionScores),
                    groupCriterionScores: formatMap(ev.groupCriterionScores),
                    note: ev.note || '',
                    groupNote: ev.groupNote || '',
                    tags: ev.tags || [],
                    updatedAt: ev.updatedAt || '',
                  };
                }
                if (evalMode === 'v3_initial_minimal') {
                  return {
                    studentId: ev.studentId || stuId,
                    criterionScores: formatMap(ev.criterionScores),
                    groupCriterionScores: formatMap(ev.groupCriterionScores),
                    groupNote: ev.groupNote || '',
                    activeScoreSource: ev.activeScoreSource || 'individual',
                    note: ev.note || '',
                    tags: ev.tags || [],
                    evaluatedViaGroup: ev.evaluatedViaGroup || null,
                  };
                }
                if (evalMode === 'v3_without_group_direct') {
                  return {
                    studentId: ev.studentId || stuId,
                    criterionScores: formatMap(ev.criterionScores),
                    directCriterionScores: formatMap(ev.directCriterionScores),
                    groupCriterionScores: formatMap(ev.groupCriterionScores),
                    groupNote: ev.groupNote || '',
                    activeScoreSource: ev.activeScoreSource || 'individual',
                    note: ev.note || '',
                    tags: ev.tags || [],
                    evaluatedViaGroup: ev.evaluatedViaGroup || null,
                  };
                }
                if (evalMode === 'v3_without_group_id') {
                  return {
                    studentId: ev.studentId || stuId,
                    criterionScores: formatMap(ev.criterionScores),
                    directCriterionScores: formatMap(ev.directCriterionScores),
                    groupCriterionScores: formatMap(ev.groupCriterionScores),
                    groupDirectScores: formatMap(ev.groupDirectScores),
                    groupNote: ev.groupNote || '',
                    activeScoreSource: ev.activeScoreSource || 'individual',
                    note: ev.note || '',
                    tags: ev.tags || [],
                    evaluatedViaGroup: ev.evaluatedViaGroup || null,
                  };
                }
                if (evalMode === 'v3_with_updated_at') {
                  return {
                    studentId: ev.studentId || stuId,
                    criterionScores: formatMap(ev.criterionScores),
                    directCriterionScores: formatMap(ev.directCriterionScores),
                    groupCriterionScores: formatMap(ev.groupCriterionScores),
                    groupDirectScores: formatMap(ev.groupDirectScores),
                    groupNote: ev.groupNote || '',
                    groupId: ev.groupId || null,
                    activeScoreSource: ev.activeScoreSource || 'individual',
                    note: ev.note || '',
                    tags: ev.tags || [],
                    evaluatedViaGroup: ev.evaluatedViaGroup || null,
                    updatedAt: ev.updatedAt || '',
                  };
                }
                return {
                  studentId: ev.studentId || stuId,
                  criterionScores: formatMap(ev.criterionScores),
                  directCriterionScores: formatMap(ev.directCriterionScores),
                  groupCriterionScores: formatMap(ev.groupCriterionScores),
                  groupDirectScores: formatMap(ev.groupDirectScores),
                  groupNote: ev.groupNote || '',
                  groupId: ev.groupId || null,
                  activeScoreSource: ev.activeScoreSource || 'individual',
                  note: ev.note || '',
                  tags: ev.tags || [],
                  evaluatedViaGroup: ev.evaluatedViaGroup || null,
                };
              });

      const baseSession =
        sesMode === 'v3_turn1_no_general_note'
          ? {
              id: ses.id,
              title: ses.title,
              classId: ses.classId,
              rubricId: ses.rubricId,
              date: ses.date,
              status: ses.status,
              mode: ses.mode,
              groups: mappedGroups,
              evaluations: mappedEvaluations,
            }
          : sesMode === 'v3_with_extras'
          ? {
              id: ses.id,
              title: ses.title,
              classId: ses.classId,
              classIds:
                Array.isArray(ses.classIds) && ses.classIds.length > 0
                  ? ses.classIds
                  : [ses.classId],
              rubricId: ses.rubricId,
              rubricSnapshot: ses.rubricSnapshot || null,
              date: ses.date,
              status: ses.status,
              mode: ses.mode,
              generalSessionNote: ses.generalSessionNote || '',
              groups: mappedGroups,
              evaluations: mappedEvaluations,
            }
          : {
              id: ses.id,
              title: ses.title,
              classId: ses.classId,
              rubricId: ses.rubricId,
              date: ses.date,
              status: ses.status,
              mode: ses.mode,
              generalSessionNote: ses.generalSessionNote || '',
              groups: mappedGroups,
              evaluations: mappedEvaluations,
            };

      if (!includeAuditAndUndo) return baseSession;
      return {
        ...baseSession,
        undoHistory: (ses.undoHistory || []).map((u) => ({
          id: u.id,
          timestamp: u.timestamp,
          scope: u.scope,
          studentId: u.studentId || null,
          criterionId: u.criterionId || null,
          groupId: u.groupId || null,
          description: u.description,
          previousEvaluations: u.previousEvaluations || {},
          previousGroups: u.previousGroups || null,
          previousRubricId: u.previousRubricId || null,
          previousRubricSnapshot: u.previousRubricSnapshot || null,
        })),
      };
    }),
  };
}

export function computeInitialV3RpkChecksum(
  payload: AppDataState,
  hashAlgorithm: LegacyRpkHashAlgorithm = 'fnv1a_8'
): string {
  const proj = buildLegacyV3DataProjection(payload, {
    studentFields: 'v3_turn1_no_archived',
    rubricFields: 'v3_turn1_minimal',
    groupFields: 'v3_turn1_original',
    evaluationFields: 'v3_turn1_original',
    sessionFields: 'v3_turn1_no_general_note',
    includeAuditAndUndo: false,
    sortScoreMaps: true,
  });
  return computeRpkHashFromSerialized(JSON.stringify(proj), hashAlgorithm);
}

export function computeLegacyRpkChecksum(
  payload: AppDataState,
  options?: LegacyRpkChecksumOptions
): string {
  const fullDataToHash = buildLegacyV3DataProjection(payload, options);
  const shouldCanonicalize = options?.canonicalize ?? true;
  const serialized = shouldCanonicalize
    ? JSON.stringify(canonicalizeForChecksum(fullDataToHash))
    : JSON.stringify(fullDataToHash);

  return computeRpkHashFromSerialized(
    serialized,
    options?.hashAlgorithm ?? 'cyrb53_16'
  );
}

function getCandidateV3SerializedProjections(rawPayload: AppDataState): string[] {
  const seen = new Set<string>();
  const addObj = (obj: unknown, canonicalize: boolean) => {
    const str = canonicalize
      ? JSON.stringify(canonicalizeForChecksum(obj))
      : JSON.stringify(obj);
    seen.add(str);
  };

  const allFullNamesConsistent = (rawPayload.students || []).every((s) => {
    if (!s.fullName) return true;
    if (!s.firstName && !s.lastName) return true;
    const expectedFull = `${s.firstName?.trim() || ''} ${s.lastName?.trim() || ''}`.trim();
    return s.fullName.trim() === expectedFull;
  });

  addObj(rawPayload, true);
  addObj(rawPayload, false);
  addObj(
    {
      classrooms: rawPayload.classrooms || [],
      students: rawPayload.students || [],
      rubrics: rawPayload.rubrics || [],
      sessions: rawPayload.sessions || [],
    },
    true
  );
  addObj(
    {
      classrooms: rawPayload.classrooms || [],
      students: rawPayload.students || [],
      rubrics: rawPayload.rubrics || [],
      sessions: rawPayload.sessions || [],
    },
    false
  );

  const rubricModes: NonNullable<LegacyRpkChecksumOptions['rubricFields']>[] = [
    'v3_latest',
    'v3_with_version_created',
    'v3_without_maxpoints_required',
    'v3_turn1_minimal',
  ];
  const studentModes: NonNullable<LegacyRpkChecksumOptions['studentFields']>[] =
    allFullNamesConsistent
      ? [
          'with_full_name',
          'omit_full_name',
          'only_full_name',
          'v3_turn1_no_archived',
          'v3_turn1_only_full_name_no_archived',
        ]
      : [
          'with_full_name',
          'only_full_name',
          'v3_turn1_no_archived',
          'v3_turn1_only_full_name_no_archived',
        ];
  const groupModes: NonNullable<LegacyRpkChecksumOptions['groupFields']>[] = [
    'v3_latest',
    'v3_without_last_applied',
    'v3_initial_minimal',
    'v3_turn1_original',
  ];
  const evalModes: NonNullable<LegacyRpkChecksumOptions['evaluationFields']>[] = [
    'v3_latest',
    'v3_with_updated_at',
    'v3_without_group_id',
    'v3_without_group_direct',
    'v3_audit2_exact',
    'v3_initial_minimal',
    'v3_turn1_original',
    'raw_record',
  ];
  const sessionModes: NonNullable<LegacyRpkChecksumOptions['sessionFields']>[] = [
    'v3_with_extras',
    'v3_standard',
    'v3_turn1_no_general_note',
  ];

  for (const rubricFields of rubricModes) {
    for (const studentFields of studentModes) {
      for (const sessionFields of sessionModes) {
        for (const sortScoreMaps of [false, true]) {
          const turn1Proj = buildLegacyV3DataProjection(rawPayload, {
            studentFields,
            rubricFields,
            groupFields: 'v3_turn1_original',
            evaluationFields: 'v3_turn1_original',
            sessionFields,
            includeAuditAndUndo: false,
            sortScoreMaps,
          });
          addObj(turn1Proj, sortScoreMaps);

          const audit2Proj = buildLegacyV3DataProjection(rawPayload, {
            studentFields,
            rubricFields,
            groupFields: 'v3_initial_minimal',
            evaluationFields: 'v3_audit2_exact',
            sessionFields,
            includeAuditAndUndo: false,
            sortScoreMaps,
          });
          addObj(audit2Proj, sortScoreMaps);
        }
      }
    }
  }

  for (const studentFields of studentModes) {
    for (const rubricFields of [
      'v3_latest',
      'v3_with_version_created',
    ] as const) {
      for (const groupFields of groupModes) {
        for (const evaluationFields of evalModes) {
          for (const sessionFields of sessionModes) {
            for (const includeAuditAndUndo of [false, true]) {
              for (const sortScoreMaps of [false, true]) {
                const proj = buildLegacyV3DataProjection(rawPayload, {
                  studentFields,
                  rubricFields,
                  groupFields,
                  evaluationFields,
                  sessionFields,
                  includeAuditAndUndo,
                  sortScoreMaps,
                });
                addObj(proj, sortScoreMaps);
              }
            }
          }
        }
      }
    }
  }

  return Array.from(seen);
}

const ALL_LEGACY_RPK_ALGORITHMS: LegacyRpkHashAlgorithm[] = [
  'cyrb53_16',
  'cyrb53_no_len_16',
  'dual_fnv1a_djb2_16',
  'fnv1a_8',
  'fnv1a_float_8',
  'fnv1_8',
  'djb2_8',
  'djb2_add_8',
  'java31_8',
  'sdbm_8',
  'cyrb53_8',
  'fnv1a_base36',
  'djb2_base36',
  'fnv1a_len_hex',
];

function verifyLegacyRpkV3Checksum(
  rawPayload: AppDataState,
  checksum: string
): boolean {
  const normalizedChecksum = checksum.trim().toLowerCase();
  if (!/^rpk-[0-9a-z-]{5,28}$/.test(normalizedChecksum)) {
    return false;
  }

  const candidateSerializations = getCandidateV3SerializedProjections(rawPayload);

  for (const serialized of candidateSerializations) {
    for (const algo of ALL_LEGACY_RPK_ALGORITHMS) {
      if (
        normalizedChecksum === computeRpkHashFromSerialized(serialized, algo)
      ) {
        return true;
      }
    }
  }

  return false;
}

function verifySha256V3Checksum(
  rawPayload: AppDataState,
  checksum: string
): { valid: boolean; upgradedFromEarlierSha256: boolean } {
  const normalizedChecksum = checksum.trim().toLowerCase();
  if (!/^sha256-[0-9a-f]{64}$/.test(normalizedChecksum)) {
    return { valid: false, upgradedFromEarlierSha256: false };
  }

  const currentExpected = computePayloadChecksum(rawPayload).toLowerCase();
  if (normalizedChecksum === currentExpected) {
    return { valid: true, upgradedFromEarlierSha256: false };
  }

  const candidateSerializations = getCandidateV3SerializedProjections(rawPayload);
  for (const serialized of candidateSerializations) {
    if (normalizedChecksum === `sha256-${sha256Hex(serialized)}`) {
      return { valid: true, upgradedFromEarlierSha256: true };
    }
  }

  return { valid: false, upgradedFromEarlierSha256: false };
}

/**
 * Validates the complete structural integrity of an AppDataState payload.
 */
export function validateFullAppDataStructure(payload: unknown): {
  isValid: boolean;
  error?: string;
} {
  if (!payload || typeof payload !== 'object') {
    return { isValid: false, error: 'Veri yapısı geçersiz bir nesne.' };
  }

  const p = payload as Record<string, unknown>;
  if (
    !Array.isArray(p.classrooms) ||
    !Array.isArray(p.students) ||
    !Array.isArray(p.rubrics) ||
    !Array.isArray(p.sessions)
  ) {
    return {
      isValid: false,
      error:
        'Yedek dosyası eksik: Sınıflar, öğrenciler, rubrikler veya oturumlar dizi formatında değil.',
    };
  }

  if (
    p.classrooms.length > 500 ||
    p.students.length > 20000 ||
    p.rubrics.length > 1000 ||
    p.sessions.length > 5000
  ) {
    return {
      isValid: false,
      error: 'Yedek dosyasındaki kayıt sayısı güvenli sınırları aşıyor.',
    };
  }

  const isValidScoreMap = (map: unknown): boolean => {
    if (map === undefined || map === null) return true;
    if (typeof map !== 'object' || Array.isArray(map)) return false;
    for (const val of Object.values(map as Record<string, unknown>)) {
      if (val === null || val === undefined) continue;
      if (
        typeof val !== 'number' ||
        !Number.isFinite(val) ||
        val < 0 ||
        val > 1000
      ) {
        return false;
      }
    }
    return true;
  };

  for (const cls of p.classrooms) {
    if (
      !cls ||
      typeof cls !== 'object' ||
      typeof (cls as Classroom).id !== 'string' ||
      typeof (cls as Classroom).name !== 'string' ||
      (cls as Classroom).name.length > 500
    ) {
      return {
        isValid: false,
        error: 'Sınıf kayıtlarından biri geçersiz veya eksik alan içeriyor.',
      };
    }
  }

  for (const stu of p.students) {
    if (
      !stu ||
      typeof stu !== 'object' ||
      typeof (stu as Student).id !== 'string' ||
      typeof (stu as Student).studentNumber !== 'string' ||
      typeof (stu as Student).fullName !== 'string' ||
      typeof (stu as Student).classId !== 'string' ||
      (stu as Student).fullName.length > 500 ||
      (stu as Student).studentNumber.length > 64
    ) {
      return {
        isValid: false,
        error: 'Öğrenci kayıtlarından biri geçersiz veya zorunlu alanları eksik.',
      };
    }
    const auditLog = (stu as Student).auditLog;
    if (auditLog !== undefined) {
      if (!Array.isArray(auditLog) || auditLog.length > 500) {
        return {
          isValid: false,
          error:
            'Öğrenci denetim geçmişi (auditLog) dizi formatında olmalıdır ve sınırları aşmamalıdır.',
        };
      }
      for (const entry of auditLog) {
        if (
          !entry ||
          typeof entry !== 'object' ||
          typeof entry.timestamp !== 'string' ||
          typeof entry.action !== 'string' ||
          typeof entry.details !== 'string' ||
          entry.details.length > 2000
        ) {
          return {
            isValid: false,
            error: 'Öğrenci denetim geçmişi (auditLog) kaydı bozuk.',
          };
        }
      }
    }
  }

  for (const rub of p.rubrics) {
    if (
      !rub ||
      typeof rub !== 'object' ||
      typeof (rub as Rubric).id !== 'string' ||
      typeof (rub as Rubric).title !== 'string' ||
      (rub as Rubric).title.length > 500 ||
      !Array.isArray((rub as Rubric).criteria) ||
      (rub as Rubric).criteria.length === 0 ||
      (rub as Rubric).criteria.length > 100
    ) {
      return {
        isValid: false,
        error: 'Rubrik kayıtlarından biri geçersiz veya ölçütleri eksik.',
      };
    }
    for (const crit of (rub as Rubric).criteria) {
      if (
        !crit ||
        typeof crit !== 'object' ||
        typeof crit.id !== 'string' ||
        typeof crit.title !== 'string' ||
        crit.title.length > 500 ||
        typeof crit.weight !== 'number' ||
        !Number.isFinite(crit.weight) ||
        crit.weight < 0 ||
        crit.weight > 1000 ||
        (crit.maxPoints !== undefined &&
          (typeof crit.maxPoints !== 'number' ||
            !Number.isFinite(crit.maxPoints) ||
            crit.maxPoints <= 0 ||
            crit.maxPoints > 1000)) ||
        !Array.isArray(crit.levels)
      ) {
        return {
          isValid: false,
          error: 'Rubrik ölçüt yapısı veya ağırlık/puan sınırları geçersiz.',
        };
      }
      for (const lvl of crit.levels) {
        if (
          !lvl ||
          typeof lvl !== 'object' ||
          typeof lvl.points !== 'number' ||
          !Number.isFinite(lvl.points) ||
          lvl.points < 0 ||
          lvl.points > 1000
        ) {
          return {
            isValid: false,
            error: 'Rubrik seviye puanı geçersiz veya negatif.',
          };
        }
      }
    }
  }

  for (const ses of p.sessions) {
    if (
      !ses ||
      typeof ses !== 'object' ||
      typeof (ses as EvaluationSession).id !== 'string' ||
      typeof (ses as EvaluationSession).title !== 'string' ||
      (ses as EvaluationSession).title.length > 500 ||
      typeof (ses as EvaluationSession).classId !== 'string' ||
      typeof (ses as EvaluationSession).rubricId !== 'string' ||
      !Array.isArray((ses as EvaluationSession).groups) ||
      typeof (ses as EvaluationSession).evaluations !== 'object' ||
      (ses as EvaluationSession).evaluations === null
    ) {
      return {
        isValid: false,
        error: 'Değerlendirme oturumu kayıtlarından biri bozuk veya eksik.',
      };
    }
    if (
      typeof (ses as EvaluationSession).generalSessionNote === 'string' &&
      (ses as EvaluationSession).generalSessionNote.length > 5000
    ) {
      return {
        isValid: false,
        error: 'Oturum genel gözlem notu uzunluk sınırını aşıyor.',
      };
    }
    for (const grp of (ses as EvaluationSession).groups) {
      if (
        !grp ||
        typeof grp !== 'object' ||
        typeof grp.id !== 'string' ||
        typeof grp.name !== 'string' ||
        grp.name.length > 500 ||
        !Array.isArray(grp.studentIds) ||
        !isValidScoreMap(grp.criterionScores) ||
        !isValidScoreMap(grp.directCriterionScores)
      ) {
        return {
          isValid: false,
          error: 'Oturum grup kaydı veya grup puan değerleri geçersiz.',
        };
      }
    }
    for (const ev of Object.values((ses as EvaluationSession).evaluations)) {
      if (!ev || typeof ev !== 'object') {
        return { isValid: false, error: 'Öğrenci değerlendirme kaydı geçersiz.' };
      }
      if (typeof ev.note === 'string' && ev.note.length > 5000) {
        return {
          isValid: false,
          error: 'Öğrenci gözlem notu uzunluk sınırını aşıyor.',
        };
      }
      if (
        !isValidScoreMap(ev.criterionScores) ||
        !isValidScoreMap(ev.directCriterionScores) ||
        !isValidScoreMap(ev.groupCriterionScores) ||
        !isValidScoreMap(ev.groupDirectScores)
      ) {
        return {
          isValid: false,
          error:
            'Değerlendirme puan haritasında geçersiz (NaN, negatif veya sınır dışı) puan tespit edildi.',
        };
      }
    }
    const undoHistory = (ses as EvaluationSession).undoHistory;
    if (undoHistory !== undefined) {
      if (!Array.isArray(undoHistory) || undoHistory.length > 200) {
        return {
          isValid: false,
          error:
            'Oturum geri alma geçmişi (undoHistory) dizi formatında olmalıdır ve sınırları aşmamalıdır.',
        };
      }
      for (const u of undoHistory) {
        if (
          !u ||
          typeof u !== 'object' ||
          typeof u.id !== 'string' ||
          typeof u.timestamp !== 'string' ||
          typeof u.description !== 'string' ||
          u.description.length > 1000 ||
          typeof u.previousEvaluations !== 'object' ||
          u.previousEvaluations === null
        ) {
          return {
            isValid: false,
            error: 'Oturum geri alma geçmişi (undoHistory) kaydı bozuk.',
          };
        }
        for (const prevEv of Object.values(u.previousEvaluations)) {
          if (
            !prevEv ||
            typeof prevEv !== 'object' ||
            !isValidScoreMap(prevEv.criterionScores) ||
            !isValidScoreMap(prevEv.directCriterionScores) ||
            !isValidScoreMap(prevEv.groupCriterionScores) ||
            !isValidScoreMap(prevEv.groupDirectScores)
          ) {
            return {
              isValid: false,
              error:
                'Geri alma geçmişinde (undoHistory) geçersiz puan haritası tespit edildi.',
            };
          }
        }
      }
    }
  }

  return { isValid: true };
}

/**
 * Creates a verifiable v3 backup bundle with schema version, timestamp, and mandatory SHA-256 checksum.
 */
export function createVerifiedBackupBundle(
  state: AppDataState
): VerifiedBackupBundle {
  const normalized = normalizeAndMigrateState(state);
  const checksum = computePayloadChecksum(normalized);
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    checksum,
    payload: normalized,
  };
}

/**
 * Strictly validates a v3 backup JSON string (SHA-256 or verified legacy v3 `rpk-` signature).
 */
export function verifyAndParseBackupBundle(
  jsonString: string
): BackupParseResult {
  if (typeof jsonString !== 'string' || !jsonString.trim()) {
    return {
      isValid: false,
      error: 'Yedek dosyası boş veya geçersiz.',
    };
  }

  if (jsonString.length > MAX_BACKUP_JSON_BYTES) {
    return {
      isValid: false,
      error: `Yedek dosyası boyutu güvenli sınırı (${Math.round(
        MAX_BACKUP_JSON_BYTES / (1024 * 1024)
      )} MB) aşıyor.`,
    };
  }

  try {
    const parsed = parseJsonSafelyWithoutPrototypePollution<
      Partial<VerifiedBackupBundle> & Partial<AppDataState>
    >(jsonString);
    if (!parsed || typeof parsed !== 'object') {
      return {
        isValid: false,
        error: 'Geçersiz yedek dosyası formatı.',
      };
    }

    const isWrapped = Boolean(
      parsed.payload && typeof parsed.payload === 'object'
    );
    const isLegacySchema =
      !isWrapped ||
      (typeof parsed.schemaVersion === 'number' &&
        parsed.schemaVersion < CURRENT_SCHEMA_VERSION);

    if (isLegacySchema) {
      return {
        isValid: false,
        requiresLegacyImport: true,
        error:
          'Bu dosya eski sürüm (v1/v2) veya sarmalanmamış bir yedektir. Doğrulanabilir v3 yedeklerde bütünlük imzası (checksum) zorunludur; eski yedekler için "Eski Sürüm (Checksumsız) Yedek Aktar" seçeneğini kullanın.',
      };
    }

    if (
      typeof parsed.checksum !== 'string' ||
      !parsed.checksum.trim() ||
      (!parsed.checksum.startsWith('sha256-') &&
        !parsed.checksum.startsWith('rpk-'))
    ) {
      return {
        isValid: false,
        requiresLegacyImport: true,
        error:
          'Yedek dosyasında zorunlu bütünlük imzası (checksum) bulunamadı veya geçersiz. Checksumsız dosyalar güvenlik nedeniyle reddedildi.',
      };
    }

    const rawPayload = parsed.payload as AppDataState;
    const structureCheck = validateFullAppDataStructure(rawPayload);
    if (!structureCheck.isValid) {
      return {
        isValid: false,
        error:
          structureCheck.error || 'Yedek veri yapısı doğrulaması başarısız.',
      };
    }

    if (parsed.checksum.startsWith('sha256-')) {
      const shaCheck = verifySha256V3Checksum(rawPayload, parsed.checksum);
      if (!shaCheck.valid) {
        return {
          isValid: false,
          error:
            'Yedek bütünlük doğrulaması (SHA-256 Checksum) başarısız: Puanlar, notlar, işlem geçmişi (undoHistory) veya denetim kayıtları (auditLog) değiştirilmiş ya da bozulmuş.',
        };
      }
      const normalized = migrateV2ToV3(rawPayload);
      return {
        isValid: true,
        state: normalized,
        upgradedFromRpkChecksum: shaCheck.upgradedFromEarlierSha256,
      };
    }

    if (!verifyLegacyRpkV3Checksum(rawPayload, parsed.checksum)) {
      return {
        isValid: false,
        error:
          'Yedek bütünlük doğrulaması (rpk Checksum) başarısız: Puanlar, notlar veya kayıtlar değiştirilmiş ya da bozulmuş.',
      };
    }

    const normalized = migrateV2ToV3(rawPayload);
    return {
      isValid: true,
      state: normalized,
      upgradedFromRpkChecksum: true,
    };
  } catch {
    return {
      isValid: false,
      error: 'Yedek dosyası JSON olarak okunamadı.',
    };
  }
}

/**
 * Dedicated legacy import boundary for older (v1/v2) or checksumless backup files.
 */
export function importLegacyBackupBundle(
  jsonString: string
): LegacyBackupImportResult {
  if (typeof jsonString !== 'string' || !jsonString.trim()) {
    return {
      isValid: false,
      migratedFromV2: false,
      error: 'Eski sürüm yedek dosyası boş veya geçersiz.',
    };
  }

  if (jsonString.length > MAX_BACKUP_JSON_BYTES) {
    return {
      isValid: false,
      migratedFromV2: false,
      error: `Yedek dosyası boyutu güvenli sınırı (${Math.round(
        MAX_BACKUP_JSON_BYTES / (1024 * 1024)
      )} MB) aşıyor.`,
    };
  }

  try {
    const parsed = parseJsonSafelyWithoutPrototypePollution<
      Partial<VerifiedBackupBundle> & Partial<AppDataState>
    >(jsonString);
    if (!parsed || typeof parsed !== 'object') {
      return {
        isValid: false,
        migratedFromV2: false,
        error: 'Geçersiz eski sürüm yedek dosyası formatı.',
      };
    }

    const isWrapped = Boolean(
      parsed.payload && typeof parsed.payload === 'object'
    );
    const rawPayload = isWrapped
      ? parsed.payload!
      : {
          classrooms: parsed.classrooms,
          students: parsed.students,
          rubrics: parsed.rubrics,
          sessions: parsed.sessions,
        };

    if (
      parsed.checksum !== undefined &&
      parsed.checksum !== null &&
      String(parsed.checksum).trim() !== ''
    ) {
      if (typeof parsed.checksum !== 'string') {
        return {
          isValid: false,
          migratedFromV2: false,
          error: 'Dosyadaki bütünlük imzası (Checksum) geçersiz tipte.',
        };
      }
      const trimmedChecksum = parsed.checksum.trim();
      const preStructureCheck = validateFullAppDataStructure(rawPayload);
      if (!preStructureCheck.isValid) {
        return {
          isValid: false,
          migratedFromV2: false,
          error:
            preStructureCheck.error ||
            'Dosya veri yapısı doğrulaması başarısız.',
        };
      }

      if (trimmedChecksum.startsWith('sha256-')) {
        const computed = computePayloadChecksum(rawPayload as AppDataState);
        if (trimmedChecksum !== computed) {
          return {
            isValid: false,
            migratedFromV2: false,
            error:
              'Dosyadaki SHA-256 bütünlük imzası (Checksum) veri içeriğiyle eşleşmiyor.',
          };
        }
      } else if (trimmedChecksum.startsWith('rpk-')) {
        if (
          !verifyLegacyRpkV3Checksum(rawPayload as AppDataState, trimmedChecksum)
        ) {
          return {
            isValid: false,
            migratedFromV2: false,
            error:
              'Dosyadaki eski sürüm (rpk-) bütünlük imzası veri içeriğiyle eşleşmiyor. Veri değiştirilmiş veya bozulmuş.',
          };
        }
      } else {
        return {
          isValid: false,
          migratedFromV2: false,
          error:
            'Dosyadaki bütünlük imzası (Checksum) formatı tanınmıyor veya geçersiz.',
        };
      }
    }

    const migrated = migrateV2ToV3(rawPayload);
    const structureCheck = validateFullAppDataStructure(migrated);
    if (!structureCheck.isValid) {
      return {
        isValid: false,
        migratedFromV2: false,
        error:
          structureCheck.error ||
          'Eski sürüm yedek dosyası v3 şemasına dönüştürülürken eksik veri tespit edildi.',
      };
    }

    return {
      isValid: true,
      state: migrated,
      migratedFromV2: true,
      newChecksum: computePayloadChecksum(migrated),
    };
  } catch {
    return {
      isValid: false,
      migratedFromV2: false,
      error: 'Eski sürüm yedek dosyası JSON olarak okunamadı.',
    };
  }
}
