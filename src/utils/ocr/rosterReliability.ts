import type { Student } from '../../types.ts';
import { createUniqueEntityId, splitTurkishFullName } from '../../domain/index.ts';
import type {
  OcrEngineAdapter,
  OcrWordToken,
  RawGrayImage,
  UncertaintyCode,
  VerifiedOcrRosterRow,
} from './ocrTypes.ts';

export function computeRowApprovalSignature(row: {
  studentNumber: string;
  firstName: string;
  lastName: string;
}): string {
  const n = row.studentNumber.trim();
  const f = row.firstName.trim().toLocaleUpperCase('tr-TR');
  const l = row.lastName.trim().toLocaleUpperCase('tr-TR');
  return `${n}|${f}|${l}`;
}

function normalizeNameForCompare(value: string): string {
  return value.trim().toLocaleUpperCase('tr-TR').replace(/\s+/g, ' ');
}

function rebuildFullName(firstName: string, lastName: string): string {
  return [firstName.trim(), lastName.trim()].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

/** Validates extracted/edited OCR roster rows, detects duplicates, and assigns reliability bands. */
export function evaluateRosterReliability(
  rows: VerifiedOcrRosterRow[],
  _tokens: OcrWordToken[] = [],
  existingClassroomStudents: Student[] = []
): VerifiedOcrRosterRow[] {
  const existingNumbers = new Set(
    existingClassroomStudents.filter((s) => !s.archived).map((s) => s.studentNumber.trim())
  );
  const batchNumberCounts = new Map<string, number>();
  const seenNames = new Map<string, number>();

  for (const r of rows) {
    const num = r.studentNumber.trim();
    if (num) batchNumberCounts.set(num, (batchNumberCounts.get(num) || 0) + 1);
    const full = normalizeNameForCompare(rebuildFullName(r.firstName, r.lastName));
    if (full) seenNames.set(full, (seenNames.get(full) || 0) + 1);
  }

  return rows.map((row) => {
    const firstName = row.firstName.trim();
    const lastName = row.lastName.trim();
    const studentNumber = row.studentNumber.trim();
    const fullName = rebuildFullName(firstName, lastName);
    const flags = new Set<UncertaintyCode>(
      row.uncertaintyFlags.filter((f) =>
        f === 'LOW_CONFIDENCE_OCR' || f === 'MISSING_ROW_GAP' || f === 'SEQUENCE_GAP' || f === 'COMBINED_NAME_SPLIT'
      )
    );
    const reasons: string[] = [];
    const errors: string[] = [];

    if (!studentNumber) {
      flags.add('MISSING_STUDENT_NUMBER');
      errors.push('Öğrenci numarası eksik');
    } else if (!/^\d+$/.test(studentNumber)) {
      errors.push('Numara yalnızca rakam olmalı');
    } else if (existingNumbers.has(studentNumber)) {
      flags.add('DUPLICATE_STUDENT_NUMBER');
      errors.push(`#${studentNumber} sınıfta kayıtlı`);
    } else if ((batchNumberCounts.get(studentNumber) || 0) > 1) {
      flags.add('DUPLICATE_STUDENT_NUMBER');
      errors.push(`#${studentNumber} listede mükerrer`);
    }

    if (!firstName) {
      flags.add('MISSING_FIRST_NAME');
      errors.push('Ad alanı eksik');
    }
    if (!lastName) {
      flags.add('MISSING_LAST_NAME');
      reasons.push('Soyad kontrol edilmeli');
    }
    if (fullName && (seenNames.get(normalizeNameForCompare(fullName)) || 0) > 1) {
      flags.add('SIMILAR_STUDENT_NAME');
      reasons.push('Benzer ad soyad');
    }
    if (row.confidence < 75 && row.rowKind === 'extracted') {
      flags.add('LOW_CONFIDENCE_OCR');
      reasons.push(`Düşük güven (%${Math.round(row.confidence)})`);
    }

    const sig = computeRowApprovalSignature({ studentNumber, firstName, lastName });
    const approvedByTeacher = errors.length === 0 && row.approvedByTeacher && row.approvedSignature === sig;
    const reliabilityLevel: VerifiedOcrRosterRow['reliabilityLevel'] =
      errors.length > 0 ? 'invalid' : flags.size > 0 ? 'review_required' : 'high';

    return {
      ...row,
      studentNumber, firstName, lastName, fullName,
      uncertaintyFlags: Array.from(flags),
      uncertaintyReasons: [...new Set([...errors, ...reasons])],
      validationErrors: errors,
      reliabilityLevel,
      approvedByTeacher,
      approvedSignature: approvedByTeacher ? sig : '',
    };
  });
}

/** Optional targeted cell re-read via native ML Kit bridge. */
export async function runTargetedCellReReads(
  rows: VerifiedOcrRosterRow[],
  image: RawGrayImage,
  adapter: OcrEngineAdapter
): Promise<VerifiedOcrRosterRow[]> {
  if (!adapter.recognizeCellRegion) return rows;
  const updated: VerifiedOcrRosterRow[] = [];
  for (const row of rows) {
    if (row.reliabilityLevel === 'high' || !row.cellBboxes.studentNumber || row.confidence >= 80) {
      updated.push(row);
      continue;
    }
    try {
      const res = await adapter.recognizeCellRegion(image, row.cellBboxes.studentNumber, 'studentNumber');
      if (res.text && /^\d+$/.test(res.text) && res.text !== row.studentNumber) {
        updated.push({
          ...row,
          reReadAttempted: true,
          suggestions: [
            ...row.suggestions,
            {
              id: `reread-${row.rowId}-no`,
              field: 'studentNumber',
              currentText: row.studentNumber,
              suggestedText: res.text,
              reason: 'ML Kit yakın okuma',
              confidence: res.confidence,
              source: 'local_reread',
            },
          ],
        });
      } else {
        updated.push({ ...row, reReadAttempted: true });
      }
    } catch {
      updated.push(row);
    }
  }
  return updated;
}

export function updateOcrRowIdentityField(
  rows: VerifiedOcrRosterRow[],
  rowId: string,
  field: 'studentNumber' | 'firstName' | 'lastName' | 'gender',
  newValue: string,
  tokens: OcrWordToken[] = [],
  existingStudents: Student[] = []
): VerifiedOcrRosterRow[] {
  const modified = rows.map((r) => {
    if (r.rowId !== rowId) return r;
    const identityChanged = field !== 'gender' && r[field].trim() !== newValue.trim();
    return {
      ...r,
      [field]: newValue,
      approvedByTeacher: identityChanged ? false : r.approvedByTeacher,
      approvedSignature: identityChanged ? '' : r.approvedSignature,
    };
  });
  return evaluateRosterReliability(modified, tokens, existingStudents);
}

export function applyOcrFieldSuggestion(
  rows: VerifiedOcrRosterRow[],
  rowId: string,
  suggestionId: string,
  tokens: OcrWordToken[] = [],
  existingStudents: Student[] = []
): VerifiedOcrRosterRow[] {
  const modified = rows.map((r) => {
    if (r.rowId !== rowId) return r;
    const sug = r.suggestions.find((s) => s.id === suggestionId);
    if (!sug) return r;
    return {
      ...r,
      [sug.field]: sug.suggestedText,
      suggestions: r.suggestions.filter((s) => s.id !== suggestionId),
      approvedByTeacher: false,
      approvedSignature: '',
    };
  });
  return evaluateRosterReliability(modified, tokens, existingStudents);
}

export function toggleOcrRowApproval(
  rows: VerifiedOcrRosterRow[],
  rowId: string,
  tokens: OcrWordToken[] = [],
  existingStudents: Student[] = []
): VerifiedOcrRosterRow[] {
  return evaluateRosterReliability(rows, tokens, existingStudents).map((r) => {
    if (r.rowId !== rowId) return r;
    if (r.validationErrors.length > 0) return { ...r, approvedByTeacher: false, approvedSignature: '' };
    const nextApproved = !r.approvedByTeacher;
    const sig = nextApproved ? computeRowApprovalSignature(r) : '';
    return { ...r, approvedByTeacher: nextApproved, approvedSignature: sig };
  });
}

export function bulkApproveReliableOcrRows(
  rows: VerifiedOcrRosterRow[],
  tokens: OcrWordToken[] = [],
  existingStudents: Student[] = []
): { rows: VerifiedOcrRosterRow[]; newlyApprovedCount: number; skippedUncertainCount: number } {
  let newlyApprovedCount = 0;
  let skippedUncertainCount = 0;
  const updated = evaluateRosterReliability(rows, tokens, existingStudents).map((r) => {
    if (r.reliabilityLevel === 'high' && r.validationErrors.length === 0) {
      if (!r.approvedByTeacher) newlyApprovedCount++;
      return { ...r, approvedByTeacher: true, approvedSignature: computeRowApprovalSignature(r) };
    }
    skippedUncertainCount++;
    return r;
  });
  return { rows: updated, newlyApprovedCount, skippedUncertainCount };
}

export function commitVerifiedOcrRosterAtomically(
  rows: VerifiedOcrRosterRow[],
  activeClassId: string,
  existingClassroomStudents: Student[],
  timestampIso: string = new Date().toISOString()
): { ok: boolean; error?: string; createdStudents: Student[] } {
  if (rows.length === 0) {
    return { ok: false, error: 'Kaydedilecek satır yok.', createdStudents: [] };
  }
  const fresh = evaluateRosterReliability(rows, [], existingClassroomStudents);
  const invalid = fresh.find((r) => r.validationErrors.length > 0);
  if (invalid) {
    return { ok: false, error: `${invalid.rowIndex}. satır hatalı: ${invalid.validationErrors[0]}`, createdStudents: [] };
  }
  const unapproved = fresh.filter(
    (r) => !r.approvedByTeacher || r.approvedSignature !== computeRowApprovalSignature(r)
  );
  if (unapproved.length > 0) {
    return { ok: false, error: `${unapproved.length} satır onaylanmadı.`, createdStudents: [] };
  }
  const createdStudents: Student[] = fresh.map((r) => {
    const names = splitTurkishFullName(rebuildFullName(r.firstName, r.lastName));
    return {
      id: createUniqueEntityId('stu'),
      classId: activeClassId,
      studentNumber: r.studentNumber.trim(),
      firstName: names.firstName,
      lastName: names.lastName,
      fullName: names.fullName,
      gender: r.gender || undefined,
      createdAt: timestampIso,
    };
  });
  return { ok: true, createdStudents };
}
