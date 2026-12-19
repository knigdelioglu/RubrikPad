import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateUploadedImageMagicBytes,
  validateAndPlanOcrImageDimensions,
  rgbaToGrayImage,
  cropGrayImageRegion,
  analyzeLiveScanFrameReadiness,
} from './imageUtils.ts';
import {
  convertMlKitResponseToWordTokens,
  encodeGrayImageToPngBase64,
  normalizeMlKitTurkishToken,
  CapacitorMlKitOcrEngine,
  type MlKitRecognizeResponse,
} from './mlKitOcrEngine.ts';
import {
  evaluateRosterOcrAccuracyMetrics,
  parseGroundTruthRosterText,
  parseMlKitWordsToTable,
  runLocalRosterOcrPipeline,
} from './rosterOcrPipeline.ts';
import {
  applyOcrFieldSuggestion,
  bulkApproveReliableOcrRows,
  commitVerifiedOcrRosterAtomically,
  evaluateRosterReliability,
  toggleOcrRowApproval,
  updateOcrRowIdentityField,
} from './rosterReliability.ts';
import type { RawGrayImage } from './ocrTypes.ts';

function makeBlankGray(w: number, h: number, val = 240): RawGrayImage {
  const data = new Uint8Array(w * h);
  data.fill(val);
  return { width: w, height: h, data };
}

function makeMockMlKitResponse(): MlKitRecognizeResponse {
  return {
    text: 'No Ad Soyad\n1 245 AYSE CELIK K\n2 246 MEHMET DEMIR E',
    imageWidth: 600,
    imageHeight: 200,
    elapsedMs: 12,
    isLocalOnly: true,
    blocks: [
      {
        blockIndex: 0,
        text: 'header',
        bbox: { x0: 10, y0: 10, x1: 500, y1: 35 },
        lines: [
          {
            lineIndex: 0,
            text: 'NO AD SOYAD',
            confidence: 0.95,
            angle: 0,
            bbox: { x0: 10, y0: 10, x1: 500, y1: 35 },
            elements: [
              { elementIndex: 0, text: 'NO', confidence: 0.95, angle: 0, bbox: { x0: 40, y0: 12, x1: 80, y1: 32 } },
              { elementIndex: 1, text: 'AD', confidence: 0.95, angle: 0, bbox: { x0: 120, y0: 12, x1: 160, y1: 32 } },
              { elementIndex: 2, text: 'SOYAD', confidence: 0.95, angle: 0, bbox: { x0: 210, y0: 12, x1: 290, y1: 32 } },
            ],
          },
          {
            lineIndex: 1,
            text: '1 245 AYSE CELIK K',
            confidence: 0.92,
            angle: 0,
            bbox: { x0: 10, y0: 50, x1: 500, y1: 75 },
            elements: [
              { elementIndex: 0, text: '1', confidence: 0.94, angle: 0, bbox: { x0: 10, y0: 52, x1: 26, y1: 72 } },
              { elementIndex: 1, text: '245', confidence: 0.96, angle: 0, bbox: { x0: 45, y0: 52, x1: 90, y1: 72 } },
              { elementIndex: 2, text: 'AYSE', confidence: 0.91, angle: 0, bbox: { x0: 120, y0: 52, x1: 190, y1: 72 } },
              { elementIndex: 3, text: 'CELIK', confidence: 0.89, angle: 0, bbox: { x0: 210, y0: 52, x1: 290, y1: 72 } },
              { elementIndex: 4, text: 'K', confidence: 0.93, angle: 0, bbox: { x0: 360, y0: 52, x1: 378, y1: 72 } },
            ],
          },
          {
            lineIndex: 2,
            text: '2 246 MEHMET DEMIR E',
            confidence: 0.90,
            angle: 0,
            bbox: { x0: 10, y0: 95, x1: 500, y1: 120 },
            elements: [
              { elementIndex: 0, text: '2', confidence: 0.92, angle: 0, bbox: { x0: 10, y0: 97, x1: 26, y1: 117 } },
              { elementIndex: 1, text: '246', confidence: 0.94, angle: 0, bbox: { x0: 45, y0: 97, x1: 90, y1: 117 } },
              { elementIndex: 2, text: 'MEHMET', confidence: 0.91, angle: 0, bbox: { x0: 120, y0: 97, x1: 205, y1: 117 } },
              { elementIndex: 3, text: 'DEMIR', confidence: 0.88, angle: 0, bbox: { x0: 220, y0: 97, x1: 300, y1: 117 } },
              { elementIndex: 4, text: 'E', confidence: 0.90, angle: 0, bbox: { x0: 360, y0: 97, x1: 378, y1: 117 } },
            ],
          },
        ],
      },
    ],
  };
}

test('normalizeMlKitTurkishToken repairs Turkish diacritics and numeric lookalikes without inflating confidence', () => {
  const name = normalizeMlKitTurkishToken('celik', 0.60, 'lastName');
  assert.equal(name.text, 'ÇELİK');
  assert.ok(name.confidence <= 60);

  const num = normalizeMlKitTurkishToken('24S', 0.88, 'studentNumber');
  assert.equal(num.text, '245');
  assert.ok(num.confidence <= 88);
  assert.equal(num.alternatives.length, 1);

  const zero = normalizeMlKitTurkishToken('AYŞE', 0, 'firstName');
  assert.equal(zero.confidence, 0);
});

test('convertMlKitResponseToWordTokens splits pipe and sequence-number punctuation cleanly', () => {
  const res = makeMockMlKitResponse();
  res.blocks[0].lines[1].elements[0] = {
    elementIndex: 0,
    text: '1.245',
    confidence: 0.9,
    angle: 0,
    bbox: { x0: 10, y0: 52, x1: 90, y1: 72 },
  };
  const tokens = convertMlKitResponseToWordTokens(res);
  assert.ok(tokens.some((t) => t.text === '1'));
  assert.ok(tokens.some((t) => t.text === '245'));
  assert.ok(tokens.some((t) => t.text === 'ÇELİK'));
});

test('runLocalRosterOcrPipeline processes ML Kit bridge output end-to-end and commits atomically', async () => {
  const adapter = new CapacitorMlKitOcrEngine({
    getCapabilities: async () => ({
      available: true,
      engineId: 'google-mlkit-android-v2',
      engineName: 'Google ML Kit v2',
      isLocalOnly: true,
      script: 'latin',
    }),
    recognizeText: async () => makeMockMlKitResponse(),
  });

  const img = makeBlankGray(400, 200);
  const pngB64 = encodeGrayImageToPngBase64(img);
  assert.ok(pngB64.length > 20);

  const result = await runLocalRosterOcrPipeline(img, [], { engineAdapter: adapter });
  assert.equal(result.verifiedRows.length, 2);
  assert.equal(result.verifiedRows[0].studentNumber, '245');
  assert.equal(result.verifiedRows[0].firstName, 'AYŞE');
  assert.equal(result.verifiedRows[0].lastName, 'ÇELİK');
  assert.equal(result.verifiedRows[1].studentNumber, '246');
  assert.equal(result.tableAnalysis.headerDetected, true);

  const approved = bulkApproveReliableOcrRows(result.verifiedRows);
  assert.equal(approved.newlyApprovedCount, 2);
  const commit = commitVerifiedOcrRosterAtomically(approved.rows, 'cls-1', []);
  assert.equal(commit.ok, true);
  assert.equal(commit.createdStudents.length, 2);
});

test('rosterReliability blocks unapproved, duplicate, and edited-after-approval rows', () => {
  const tokens = convertMlKitResponseToWordTokens(makeMockMlKitResponse());
  const parsed = parseMlKitWordsToTable(tokens);
  const evaluated = evaluateRosterReliability(parsed.rows, tokens, [
    { id: 's1', classId: 'c1', studentNumber: '245', firstName: 'A', lastName: 'B', fullName: 'A B', createdAt: '' },
  ]);
  assert.equal(evaluated[0].reliabilityLevel, 'invalid');
  assert.ok(evaluated[0].uncertaintyFlags.includes('DUPLICATE_STUDENT_NUMBER'));

  const approved = toggleOcrRowApproval(evaluated, evaluated[1].rowId, tokens, []);
  assert.equal(approved[1].approvedByTeacher, true);

  const edited = updateOcrRowIdentityField(approved, approved[1].rowId, 'studentNumber', '999', tokens, []);
  assert.equal(edited[1].approvedByTeacher, false);

  const withSug = edited.map((r, i) =>
    i === 1 ? { ...r, suggestions: [{ id: 'sg1', field: 'firstName' as const, currentText: r.firstName, suggestedText: 'AHMET', reason: 'test', confidence: 90, source: 'local_reread' as const }] } : r
  );
  const applied = applyOcrFieldSuggestion(withSug, withSug[1].rowId, 'sg1', tokens, []);
  assert.equal(applied[1].firstName, 'AHMET');
});

test('imageUtils guards magic bytes, dimensions, grayscale conversion, crop, and readiness', () => {
  assert.equal(validateUploadedImageMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png').valid, true);
  assert.equal(validateUploadedImageMagicBytes(new Uint8Array([0x3c, 0x73, 0x76, 0x67]), 'image/svg+xml').valid, false);
  const plan = validateAndPlanOcrImageDimensions(4000, 3000, 1024, 2000);
  assert.equal(plan.valid, true);
  assert.equal(plan.wasDownscaled, true);
  assert.equal(plan.targetWidth, 2000);

  const gray = rgbaToGrayImage(new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1);
  assert.equal(gray.data[0], 0);
  assert.equal(gray.data[1], 255);
  assert.equal(cropGrayImageRegion(makeBlankGray(100, 100), 10, 10, 40, 30).width, 40);
  assert.equal(analyzeLiveScanFrameReadiness(makeBlankGray(10, 10)).isReadyToScan, false);
});

test('parseGroundTruthRosterText and evaluateRosterOcrAccuracyMetrics compute exact percentages', () => {
  const gt = parseGroundTruthRosterText('1 245 AYŞE ÇELİK\n2 246 MEHMET DEMİR');
  assert.equal(gt.length, 2);
  const parsed = parseMlKitWordsToTable(convertMlKitResponseToWordTokens(makeMockMlKitResponse()));
  const metrics = evaluateRosterOcrAccuracyMetrics(parsed.rows, gt);
  assert.equal(metrics.studentRecallPct, 100);
  assert.equal(metrics.numberAccuracyPct, 100);
  assert.equal(metrics.nameAccuracyPct, 100);
});
