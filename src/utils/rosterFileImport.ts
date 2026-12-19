import * as XLSX from 'xlsx';
import type { ParsedRosterRow } from '../types.ts';
import { parseStudentRosterText } from '../domain/index.ts';

export const ACCEPTED_ROSTER_FILE_EXTENSIONS = '.xlsx,.xls,.csv,.tsv,.txt';

const STUDENT_NO_HEADER_RE = /^(okul\s*no|öğrenci\s*no|ogrenci\s*no|no|numara|numarası|numarasi)$/i;
const SEQ_HEADER_RE = /^(s\.?\s*n\.?|s\.?\s*no|sıra|sira|sıra\s*no|sira\s*no)$/i;
const FIRST_NAME_HEADER_RE = /^(ad|adı|adi|isim|öğrenci\s*adı|ogrenci\s*adi)$/i;
const LAST_NAME_HEADER_RE = /^(soyad|soyadı|soyadi|öğrenci\s*soyadı|ogrenci\s*soyadi)$/i;
const FULL_NAME_HEADER_RE = /^(ad\s*soyad|adı\s*soyadı|adi\s*soyadi|öğrenci\s*ad\s*soyad|isim\s*soyisim|öğrenci|ogrenci)$/i;

function normalizeCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

function normalizeHeaderCell(value: unknown): string {
  return normalizeCell(value)
    .toLocaleLowerCase('tr-TR')
    .replace(/[.:;_\-/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Decodes CSV/TSV bytes trying UTF-8 first, falling back to Windows-1254 (Turkish ANSI e-Okul exports)
 * if replacement characters appear.
 */
export function decodeRosterTextBytes(bytes: Uint8Array): string {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  if (!utf8.includes('\uFFFD')) return utf8;
  try {
    return new TextDecoder('windows-1254').decode(bytes);
  } catch {
    return utf8;
  }
}

/**
 * Converts a 2D spreadsheet matrix (from SheetJS `.xlsx`/`.xls` or parsed CSV/TSV) into
 * `ParsedRosterRow[]`, automatically locating e-Okul header rows when present.
 */
export function parseRosterMatrix(
  matrix: unknown[][],
  existingNumbers: Set<string> = new Set()
): ParsedRosterRow[] {
  const nonEmptyRows = matrix
    .map((row) => (Array.isArray(row) ? row.map(normalizeCell) : []))
    .filter((cells) => cells.some((c) => c.length > 0));

  if (nonEmptyRows.length === 0) return [];

  let headerRowIdx = -1;
  let colStudentNo = -1;
  let colSeq = -1;
  let colFirst = -1;
  let colLast = -1;
  let colFull = -1;

  for (let r = 0; r < Math.min(20, nonEmptyRows.length); r++) {
    const row = nonEmptyRows[r];
    let foundNo = -1;
    let foundSeq = -1;
    let foundFirst = -1;
    let foundLast = -1;
    let foundFull = -1;

    row.forEach((cell, idx) => {
      const h = normalizeHeaderCell(cell);
      if (!h) return;
      if (foundNo < 0 && STUDENT_NO_HEADER_RE.test(h)) foundNo = idx;
      else if (foundSeq < 0 && SEQ_HEADER_RE.test(h)) foundSeq = idx;
      else if (foundFull < 0 && FULL_NAME_HEADER_RE.test(h)) foundFull = idx;
      else if (foundFirst < 0 && FIRST_NAME_HEADER_RE.test(h)) foundFirst = idx;
      else if (foundLast < 0 && LAST_NAME_HEADER_RE.test(h)) foundLast = idx;
    });

    const hasNameCol = foundFull >= 0 || foundFirst >= 0;
    if (foundNo >= 0 && hasNameCol) {
      headerRowIdx = r;
      colStudentNo = foundNo;
      colSeq = foundSeq;
      colFirst = foundFirst;
      colLast = foundLast;
      colFull = foundFull;
      break;
    }
  }

  // Fallback to text-line parser if no explicit spreadsheet header row was found
  if (headerRowIdx < 0) {
    const lines = nonEmptyRows.map((cells) => cells.filter(Boolean).join('\t'));
    return parseStudentRosterText(lines.join('\n'), existingNumbers);
  }

  const lines: string[] = [];
  for (let r = headerRowIdx + 1; r < nonEmptyRows.length; r++) {
    const cells = nonEmptyRows[r];
    let rawNo = cells[colStudentNo] ?? '';
    if (!rawNo && colSeq >= 0 && /^\d{1,6}$/.test(cells[colSeq] ?? '')) {
      rawNo = cells[colSeq];
    }
    rawNo = rawNo.replace(/\.0+$/, '').trim();
    const rawName =
      colFull >= 0
        ? cells[colFull] ?? ''
        : [cells[colFirst] ?? '', colLast >= 0 ? cells[colLast] ?? '' : '']
            .filter(Boolean)
            .join(' ')
            .trim();
    if (!rawNo && !rawName) continue;
    // Skip trailing summary / signature lines
    if (!/^\d{1,6}$/.test(rawNo)) continue;
    lines.push(`${rawNo}\t${rawName}`);
  }

  return parseStudentRosterText(lines.join('\n'), existingNumbers);
}

/**
 * Parses an e-Okul Excel (`.xlsx`/`.xls`), CSV, or TSV file from raw bytes (works in Browser, Capacitor, and Node).
 */
export function parseRosterSpreadsheetBytes(
  fileName: string,
  bytes: Uint8Array,
  existingNumbers: Set<string> = new Set()
): ParsedRosterRow[] {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
    const text = decodeRosterTextBytes(bytes);
    const delimiter = lower.endsWith('.tsv')
      ? '\t'
      : text.includes(';') && !text.includes('\t')
      ? ';'
      : text.includes('\t')
      ? '\t'
      : ',';
    const matrix = text
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0)
      .map((line) => line.split(delimiter).map((cell) => cell.replace(/^"|"$/g, '').trim()));
    return parseRosterMatrix(matrix, existingNumbers);
  }

  const workbook = XLSX.read(bytes, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];
  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });
  return parseRosterMatrix(matrix, existingNumbers);
}

export async function parseRosterFile(
  file: File,
  existingNumbers: Set<string> = new Set()
): Promise<ParsedRosterRow[]> {
  const buffer = await file.arrayBuffer();
  return parseRosterSpreadsheetBytes(file.name, new Uint8Array(buffer), existingNumbers);
}
