import type { Student } from '../../types.ts';
import { splitTurkishFullName } from '../../domain/index.ts';
import type {
  BoundingBox,
  ColumnRole,
  DetectedColumnBand,
  GeometricTableAnalysisResult,
  OcrEngineAdapter,
  OcrEngineOutput,
  OcrWordToken,
  PreprocessingOptions,
  RawGrayImage,
  VerifiedOcrRosterRow,
} from './ocrTypes.ts';
import { defaultMlKitOcrEngine, isNativeMlKitAvailable } from './mlKitOcrEngine.ts';
import { evaluateRosterReliability, runTargetedCellReReads } from './rosterReliability.ts';

export { isNativeMlKitAvailable };

export interface RosterOcrPerformanceMetrics {
  preprocessingAndOcrMs: number;
  geometricParsingMs: number;
  reliabilityAndReReadMs: number;
  totalDurationMs: number;
  throughputRowsPerSec: number;
  recognizedWordCount: number;
  averageWordConfidence: number;
  imageMegapixels: number;
  downscaleFactor?: number;
  executedInWebWorker?: boolean;
}

export interface FullRosterOcrPipelineResult {
  ocrOutput: OcrEngineOutput;
  tableAnalysis: GeometricTableAnalysisResult;
  verifiedRows: VerifiedOcrRosterRow[];
  performanceMetrics: RosterOcrPerformanceMetrics;
}

export interface GroundTruthRosterStudent {
  studentNumber: string;
  firstName: string;
  lastName: string;
  fullName: string;
  gender?: string;
}

export interface RosterOcrAccuracyMetrics {
  studentRecallPct: number;
  exactRowMatchPct: number;
  numberAccuracyPct: number;
  nameAccuracyPct: number;
  totalGroundTruth: number;
  matchedCount: number;
}

const HEADER_KEYWORDS = /^(S\.?\s*N\.?|SIRA|OKUL|NO|NUMARA|ADI?|SOYADI?|AD\s*SOYAD|CİNSİYET|AÇIKLAMA|İMZA)$/i;
const SKIP_LINE_RE = /(T\.C\.|BAKANLIĞI|MÜDÜRLÜĞÜ|E-OKUL|SINIF\s+LİSTESİ|DERS\s+YILI|TARİH|SAYFA)/i;

function tokenCenterY(t: OcrWordToken): number {
  return (t.bbox.y0 + t.bbox.y1) / 2;
}

function mergeBbox(tokens: OcrWordToken[]): BoundingBox {
  if (tokens.length === 0) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  return {
    x0: Math.min(...tokens.map((t) => t.bbox.x0)),
    y0: Math.min(...tokens.map((t) => t.bbox.y0)),
    x1: Math.max(...tokens.map((t) => t.bbox.x1)),
    y1: Math.max(...tokens.map((t) => t.bbox.y1)),
  };
}

/** Groups ML Kit word tokens into horizontal table rows sorted top-to-bottom, left-to-right. */
function groupTokensIntoRows(tokens: OcrWordToken[]): OcrWordToken[][] {
  if (tokens.length === 0) return [];
  const heights = tokens.map((t) => Math.max(4, t.bbox.y1 - t.bbox.y0)).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)] || 16;
  const rowTolerance = Math.max(8, medianH * 0.55);

  const sorted = [...tokens].sort((a, b) => tokenCenterY(a) - tokenCenterY(b) || a.bbox.x0 - b.bbox.x0);
  const rows: Array<{ centerY: number; tokens: OcrWordToken[] }> = [];

  for (const tok of sorted) {
    const cy = tokenCenterY(tok);
    let bestRow: { centerY: number; tokens: OcrWordToken[] } | null = null;
    let bestDist = Infinity;
    for (const row of rows) {
      const dist = Math.abs(row.centerY - cy);
      if (dist <= rowTolerance && dist < bestDist) {
        bestDist = dist;
        bestRow = row;
      }
    }
    if (bestRow) {
      bestRow.tokens.push(tok);
      bestRow.centerY =
        bestRow.tokens.reduce((s, item) => s + tokenCenterY(item), 0) / bestRow.tokens.length;
    } else {
      rows.push({ centerY: cy, tokens: [tok] });
    }
  }

  return rows
    .sort((a, b) => a.centerY - b.centerY)
    .map((r) => r.tokens.sort((a, b) => a.bbox.x0 - b.bbox.x0));
}

function isHeaderRow(rowTokens: OcrWordToken[]): boolean {
  const joined = rowTokens.map((t) => t.text).join(' ').trim();
  if (HEADER_KEYWORDS.test(joined)) return true;
  const matches = rowTokens.filter((t) => HEADER_KEYWORDS.test(t.text.trim())).length;
  return matches >= 2;
}

/** Parses ML Kit word tokens into structured student rows via bounding-box order. */
export function parseMlKitWordsToTable(
  tokens: OcrWordToken[],
  overrideRoles?: Record<number, ColumnRole>
): GeometricTableAnalysisResult {
  const groupedRows = groupTokensIntoRows(tokens);
  const extractedRows: VerifiedOcrRosterRow[] = [];
  let headerRowYBand: { y0: number; y1: number } | null = null;
  let seqFallback = 1;

  for (const rowTokens of groupedRows) {
    const rowText = rowTokens.map((t) => t.text).join(' ').trim();
    if (!rowText || SKIP_LINE_RE.test(rowText)) continue;
    if (isHeaderRow(rowTokens)) {
      const hb = mergeBbox(rowTokens);
      headerRowYBand = { y0: hb.y0, y1: hb.y1 };
      continue;
    }

    const numericTokens = rowTokens.filter((t) => /^\d{1,6}$/.test(t.text.trim()));
    const alphaTokens = rowTokens.filter((t) => /[A-ZÇĞİÖŞÜa-zçğıöşü]{2,}/.test(t.text.trim()));
    if (numericTokens.length === 0 || alphaTokens.length === 0) continue;

    // In e-Okul rosters, if 2 leading numbers appear (e.g. "1  245"), the first is sequence and second is student no.
    let seqNum: number | null = null;
    let numToken = numericTokens[0];
    if (numericTokens.length >= 2 && numericTokens[1].bbox.x0 < alphaTokens[0].bbox.x0) {
      seqNum = parseInt(numericTokens[0].text, 10);
      numToken = numericTokens[1];
    }

    const role0 = overrideRoles?.[0];
    const role1 = overrideRoles?.[1];
    const numberIsIgnored = role0 === 'ignore' && role1 === 'ignore';
    const studentNumber = numberIsIgnored ? '' : numToken.text.trim();

    const genderTok = alphaTokens.find((t) => /^(K|E|KIZ|ERKEK)$/i.test(t.text.trim()));
    const nameTokens = alphaTokens.filter((t) => t !== genderTok && !/^(K|E)$/i.test(t.text.trim()));
    const rawFullName = nameTokens.map((t) => t.text.trim()).join(' ').trim();
    if (!rawFullName) continue;

    const { firstName, lastName, fullName } = splitTurkishFullName(rawFullName);
    const avgConf = Math.round(
      rowTokens.reduce((s, t) => s + (t.confidence || 0), 0) / rowTokens.length
    );
    const rowIdx = seqFallback++;
    const rowBbox = mergeBbox(rowTokens);

    extractedRows.push({
      rowId: `mlkit-row-${rowIdx}`,
      physicalRowId: `phys-${rowIdx}-${Math.round(rowBbox.y0)}`,
      rowIndex: rowIdx,
      rowKind: 'extracted',
      sequenceNumber: seqNum,
      studentNumber,
      firstName,
      lastName,
      gender: genderTok ? genderTok.text.trim().toLocaleUpperCase('tr-TR').slice(0, 1) : '',
      fullName,
      rowBbox,
      cellBboxes: {
        studentNumber: numToken.bbox,
        firstName: nameTokens[0]?.bbox,
        lastName: nameTokens[nameTokens.length - 1]?.bbox,
      },
      sourceTokenIds: rowTokens.map((t) => t.id),
      rawCells: {
        sequence: seqNum !== null ? String(seqNum) : '',
        studentNumber,
        firstName,
        lastName,
        gender: genderTok?.text || '',
      },
      confidence: avgConf,
      reliabilityLevel: avgConf < 75 ? 'review_required' : 'high',
      uncertaintyFlags: avgConf < 75 ? ['LOW_CONFIDENCE_OCR'] : [],
      uncertaintyReasons: [],
      validationErrors: [],
      suggestions: [],
      approvedByTeacher: false,
      approvedSignature: '',
    });
  }

  const columns: DetectedColumnBand[] = [
    { columnIndex: 0, role: 'studentNumber', headerText: 'No', x0: 0, x1: 120, centerX: 60, driftSlopeXPerY: 0, inferredWithoutHeader: !headerRowYBand, confidence: 85 },
    { columnIndex: 1, role: 'fullName', headerText: 'Ad Soyad', x0: 120, x1: 600, centerX: 360, driftSlopeXPerY: 0, inferredWithoutHeader: !headerRowYBand, confidence: 85 },
  ];

  return {
    headerDetected: Boolean(headerRowYBand),
    headerRowYBand,
    headerlessRecoveryRequired: false,
    estimatedRowSlantDeg: 0,
    columns,
    rows: extractedRows,
    unassignedTokens: [],
    medianRowHeight: 16,
    medianRowStepY: 28,
  };
}

export async function runLocalRosterOcrPipeline(
  image: RawGrayImage,
  existingClassroomStudents: Student[] = [],
  options: {
    engineAdapter?: OcrEngineAdapter;
    preprocessing?: PreprocessingOptions;
    overrideColumnRoles?: Record<number, ColumnRole>;
    enableTargetedReRead?: boolean;
  } = {}
): Promise<FullRosterOcrPipelineResult> {
  const t0 = performance.now();
  const adapter = options.engineAdapter ?? defaultMlKitOcrEngine;
  const ocrOutput = await adapter.recognizeImage(image, {
    preprocessing: options.preprocessing,
  });
  const t1 = performance.now();
  const tableAnalysis = parseMlKitWordsToTable(ocrOutput.words, options.overrideColumnRoles);
  const t2 = performance.now();
  let verifiedRows = evaluateRosterReliability(
    tableAnalysis.rows,
    ocrOutput.words,
    existingClassroomStudents
  );
  if (options.enableTargetedReRead && adapter.recognizeCellRegion) {
    verifiedRows = await runTargetedCellReReads(verifiedRows, ocrOutput.preprocessing.grayImage, adapter);
    verifiedRows = evaluateRosterReliability(verifiedRows, ocrOutput.words, existingClassroomStudents);
  }
  const t3 = performance.now();
  const totalDurationMs = Math.max(0.1, t3 - t0);
  const avgConf = ocrOutput.words.length > 0
    ? Math.round(ocrOutput.words.reduce((s, w) => s + w.confidence, 0) / ocrOutput.words.length)
    : 0;

  return {
    ocrOutput,
    tableAnalysis: { ...tableAnalysis, rows: verifiedRows },
    verifiedRows,
    performanceMetrics: {
      preprocessingAndOcrMs: Number((t1 - t0).toFixed(1)),
      geometricParsingMs: Number((t2 - t1).toFixed(1)),
      reliabilityAndReReadMs: Number((t3 - t2).toFixed(1)),
      totalDurationMs: Number(totalDurationMs.toFixed(1)),
      throughputRowsPerSec: Number(((verifiedRows.length / totalDurationMs) * 1000).toFixed(1)),
      recognizedWordCount: ocrOutput.words.length,
      averageWordConfidence: avgConf,
      imageMegapixels: Number(((image.width * image.height) / 1_000_000).toFixed(2)),
      downscaleFactor: ocrOutput.preprocessing.diagnostics.downscaleFactor,
      executedInWebWorker: false,
    },
  };
}

export function terminateActiveOcrWorker(): void {
  // Web worker removed with handmade OCR fallback; kept as no-op for caller compatibility.
}

export const runLocalRosterOcrPipelineAsync = runLocalRosterOcrPipeline;

export function reparseOcrWithColumnRoles(
  ocrOutput: OcrEngineOutput,
  overrideRoles: Record<number, ColumnRole>,
  existingClassroomStudents: Student[] = []
): { tableAnalysis: GeometricTableAnalysisResult; verifiedRows: VerifiedOcrRosterRow[] } {
  const tableAnalysis = parseMlKitWordsToTable(ocrOutput.words, overrideRoles);
  const verifiedRows = evaluateRosterReliability(tableAnalysis.rows, ocrOutput.words, existingClassroomStudents);
  return { tableAnalysis: { ...tableAnalysis, rows: verifiedRows }, verifiedRows };
}

export function parseGroundTruthRosterText(text: string): GroundTruthRosterStudent[] {
  const out: GroundTruthRosterStudent[] = [];
  for (const line of text.split(/\r?\n/)) {
    const cleaned = line.trim();
    if (!cleaned || SKIP_LINE_RE.test(cleaned)) continue;
    const match = cleaned.match(/^(?:\d+[\t\s]+)?(\d{1,6})[\t,;\s]+([A-ZÇĞİÖŞÜa-zçğıöşü\s]+)$/);
    if (!match) continue;
    const names = splitTurkishFullName(match[2].trim());
    if (!names.fullName) continue;
    out.push({ studentNumber: match[1], ...names });
  }
  return out;
}

export function evaluateRosterOcrAccuracyMetrics(
  rows: VerifiedOcrRosterRow[],
  groundTruth: GroundTruthRosterStudent[]
): RosterOcrAccuracyMetrics {
  const total = groundTruth.length;
  if (total === 0) {
    return { studentRecallPct: 0, exactRowMatchPct: 0, numberAccuracyPct: 0, nameAccuracyPct: 0, totalGroundTruth: 0, matchedCount: 0 };
  }
  let matched = 0, exact = 0, numOk = 0, nameOk = 0;
  for (const gt of groundTruth) {
    const hit = rows.find((r) => r.studentNumber.trim() === gt.studentNumber.trim());
    if (!hit) continue;
    matched++; numOk++;
    const sameName = hit.fullName.toLocaleUpperCase('tr-TR') === gt.fullName.toLocaleUpperCase('tr-TR');
    if (sameName) { nameOk++; exact++; }
  }
  return {
    studentRecallPct: Math.round((matched / total) * 100),
    exactRowMatchPct: Math.round((exact / total) * 100),
    numberAccuracyPct: Math.round((numOk / total) * 100),
    nameAccuracyPct: Math.round((nameOk / total) * 100),
    totalGroundTruth: total,
    matchedCount: matched,
  };
}
