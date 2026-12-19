import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_RUBRICS } from '../data/seedData.ts';
import type {
  Classroom,
  EvaluationSession,
  Student,
  StudentEvaluation,
} from '../types.ts';
import {
  checkStudentDeletionImpact,
  generateSessionCsv,
  getStudentConsecutiveLowScoreReminder,
  isScoreAssigned,
  sanitizeExportFilename,
} from '../domain/index.ts';
import { computeTermComparisonAnalytics } from './academicTermLogic.ts';
import { validateUploadedImageMagicBytes } from './ocr/imagePreprocessor.ts';
import {
  decodePdfTextWithToUnicode,
  generatePaginatedSessionPdfBytes,
} from './pdfGenerator.ts';

function makeEval(
  studentId: string,
  overrides: Partial<StudentEvaluation> = {}
): StudentEvaluation {
  return {
    studentId,
    criterionScores: {},
    note: '',
    tags: [],
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  };
}

test('isScoreAssigned rejects Infinity and NaN while accepting finite numbers', () => {
  assert.equal(isScoreAssigned(0), true);
  assert.equal(isScoreAssigned(4), true);
  assert.equal(isScoreAssigned(Number.POSITIVE_INFINITY), false);
  assert.equal(isScoreAssigned(Number.NEGATIVE_INFINITY), false);
  assert.equal(isScoreAssigned(Number.NaN), false);
  assert.equal(isScoreAssigned(null), false);
  assert.equal(isScoreAssigned(undefined), false);
});

test('sanitizeExportFilename applies Turkish lowercase folding properly', () => {
  assert.equal(sanitizeExportFilename('İletişim Ödevi'), 'iletişim_ödevi');
  assert.equal(sanitizeExportFilename('IŞIK SINIFI'), 'ışık_sınıfı');
});

test('checkStudentDeletionImpact detects direct scores, group direct scores, groupNote, and tags', () => {
  const baseSession: EvaluationSession = {
    id: 'sess-1',
    title: 'Deneme',
    classId: 'cls-1',
    rubricId: INITIAL_RUBRICS[0].id,
    date: '2026-10-01',
    status: 'in_progress',
    mode: 'individual',
    generalSessionNote: '',
    evaluations: {
      'stu-direct': makeEval('stu-direct', {
        directCriterionScores: { [INITIAL_RUBRICS[0].criteria[0].id]: 15 },
      }),
      'stu-tags': makeEval('stu-tags', {
        tags: ['Özenli'],
      }),
      'stu-group-note': makeEval('stu-group-note', {
        groupNote: 'Grup sunumunda aktif',
      }),
    },
    groups: [
      {
        id: 'grp-1',
        name: 'Grup A',
        studentIds: ['stu-grp-direct'],
        criterionScores: {},
        directCriterionScores: { [INITIAL_RUBRICS[0].criteria[0].id]: 20 },
        groupNote: '',
      },
    ],
  };

  assert.equal(checkStudentDeletionImpact('stu-direct', [baseSession]).hasHistory, true);
  assert.equal(checkStudentDeletionImpact('stu-tags', [baseSession]).hasHistory, true);
  assert.equal(checkStudentDeletionImpact('stu-group-note', [baseSession]).hasHistory, true);
  assert.equal(checkStudentDeletionImpact('stu-grp-direct', [baseSession]).hasHistory, true);
  assert.equal(checkStudentDeletionImpact('stu-none', [baseSession]).hasHistory, false);
});

test('getStudentConsecutiveLowScoreReminder counts 0 scores as consecutive low scores', () => {
  const rubric = INITIAL_RUBRICS[0];
  const session: EvaluationSession = {
    id: 'sess-low',
    title: 'Düşük Puan Testi',
    classId: 'cls-1',
    rubricId: rubric.id,
    date: '2026-10-01',
    status: 'in_progress',
    mode: 'individual',
    generalSessionNote: '',
    evaluations: {
      'stu-1': makeEval('stu-1', {
        criterionScores: {
          [rubric.criteria[0].id]: 0,
          [rubric.criteria[1].id]: 0,
          [rubric.criteria[2].id]: 0,
        },
      }),
    },
    groups: [],
  };

  const reminder = getStudentConsecutiveLowScoreReminder(
    'stu-1',
    session,
    [session],
    { [rubric.id]: rubric }
  );
  assert.equal(reminder.shouldRemind, true);
  assert.ok(reminder.consecutiveCount >= 3);
});

test('generateSessionCsv retains archived students with evaluations and escapes carriage returns', () => {
  const rubric = INITIAL_RUBRICS[0];
  const students: Student[] = [
    { id: 'stu-active', studentNumber: '10', fullName: 'Aktif Öğrenci', classId: 'cls-1' },
    {
      id: 'stu-archived-eval',
      studentNumber: '11',
      fullName: 'Arşivli Puanlı',
      classId: 'cls-1',
      archived: true,
    },
    {
      id: 'stu-archived-empty',
      studentNumber: '12',
      fullName: 'Arşivli Boş',
      classId: 'cls-1',
      archived: true,
    },
  ];
  const session: EvaluationSession = {
    id: 'sess-csv',
    title: 'CSV Testi',
    classId: 'cls-1',
    rubricId: rubric.id,
    date: '2026-10-01',
    status: 'in_progress',
    mode: 'individual',
    generalSessionNote: '',
    evaluations: {
      'stu-active': makeEval('stu-active', {
        criterionScores: { [rubric.criteria[0].id]: 4 },
        note: 'Satır1\rSatır2',
      }),
      'stu-archived-eval': makeEval('stu-archived-eval', {
        criterionScores: { [rubric.criteria[0].id]: 3 },
      }),
    },
    groups: [],
  };

  const csv = generateSessionCsv(session, rubric, students, 'cls-1');
  assert.ok(csv.includes('Aktif Öğrenci'));
  assert.ok(csv.includes('Arşivli Puanlı'));
  assert.ok(!csv.includes('Arşivli Boş'));
  assert.ok(csv.includes('"Satır1\rSatır2"'));
});

test('computeTermComparisonAnalytics compares Güz term against prior year Bahar term chronologically', () => {
  const rubric = INITIAL_RUBRICS[0];
  const classroom: Classroom = {
    id: 'cls-1',
    gradeLevel: '11. Sınıf',
    name: 'A',
    subject: 'Türk Dili ve Edebiyatı',
    academicYear: '2026-2027',
  };
  const allFullScores = Object.fromEntries(
    rubric.criteria.map((c) => [c.id, Math.max(...c.levels.map((l) => l.points))])
  );
  const allMidScores = Object.fromEntries(
    rubric.criteria.map((c) => {
      const pts = c.levels.map((l) => l.points).sort((a, b) => a - b);
      return [c.id, pts[Math.floor(pts.length / 2)] ?? 0];
    })
  );

  const sessions: EvaluationSession[] = [
    {
      id: 'sess-prev-bahar',
      title: 'Geçmiş Bahar',
      classId: 'cls-1',
      rubricId: rubric.id,
      date: '2026-04-10',
      status: 'completed',
      mode: 'individual',
      generalSessionNote: '',
      evaluations: { 'stu-1': makeEval('stu-1', { criterionScores: allMidScores }) },
      groups: [],
    },
    {
      id: 'sess-curr-guz',
      title: 'Yeni Güz',
      classId: 'cls-1',
      rubricId: rubric.id,
      date: '2026-10-10',
      status: 'completed',
      mode: 'individual',
      generalSessionNote: '',
      evaluations: { 'stu-1': makeEval('stu-1', { criterionScores: allFullScores }) },
      groups: [],
    },
    {
      id: 'sess-future-bahar',
      title: 'Gelecek Bahar',
      classId: 'cls-1',
      rubricId: rubric.id,
      date: '2027-04-10',
      status: 'completed',
      mode: 'individual',
      generalSessionNote: '',
      evaluations: { 'stu-1': makeEval('stu-1', { criterionScores: allMidScores }) },
      groups: [],
    },
  ];

  const analytics = computeTermComparisonAnalytics(
    sessions,
    { [rubric.id]: rubric },
    '2026-2027 Güz',
    classroom
  );

  assert.equal(analytics.comparisonSnapshot?.term, '2025-2026 Bahar');
  assert.ok(analytics.scoreDelta !== null && analytics.scoreDelta > 0);
});

test('validateUploadedImageMagicBytes rejects MP4/MOV video files while allowing HEIC/AVIF images', () => {
  // ISO BMFF header with 'ftypisom' (MP4 video)
  const mp4Header = new Uint8Array([
    0x00, 0x00, 0x00, 0x18,
    0x66, 0x74, 0x79, 0x70, // ftyp
    0x69, 0x73, 0x6f, 0x6d, // isom
  ]);
  assert.equal(validateUploadedImageMagicBytes(mp4Header, 'video/mp4').valid, false);

  // ISO BMFF header with 'ftypheic' (HEIC image)
  const heicHeader = new Uint8Array([
    0x00, 0x00, 0x00, 0x18,
    0x66, 0x74, 0x79, 0x70, // ftyp
    0x68, 0x65, 0x69, 0x63, // heic
  ]);
  assert.equal(validateUploadedImageMagicBytes(heicHeader, 'image/heic').valid, true);
});

test('PDF export chunks ToUnicode bfchar blocks <= 100, uses classroom subject in signature, formats lowercase branch, and retains evaluated archived students', () => {
  const rubric = INITIAL_RUBRICS[0];
  const classroom: Classroom = {
    id: 'cls-math',
    gradeLevel: '11. Sınıf',
    name: 'a',
    subject: 'Matematik',
    academicYear: '2026-2027',
  };
  const students: Student[] = [
    {
      id: 'stu-1',
      studentNumber: '101',
      fullName: 'İpek Yılmaz',
      classId: 'cls-math',
    },
    {
      id: 'stu-2',
      studentNumber: '102',
      fullName: 'Arşivli Öğrenci',
      classId: 'cls-math',
      archived: true,
    },
  ];
  const session: EvaluationSession = {
    id: 'sess-pdf',
    title: 'Matematik Sunumu',
    classId: 'cls-math',
    rubricId: rubric.id,
    date: '2026-10-15',
    status: 'completed',
    mode: 'individual',
    generalSessionNote: '',
    evaluations: {
      'stu-1': makeEval('stu-1', {
        criterionScores: { [rubric.criteria[0].id]: 4 },
        note: 'AaBbCcDdEeFfGgHhIiJjKkLlMmNnOoPpQqRrSsTtUuVvWwXxYyZz0123456789 ÇçĞğİıÖöŞşÜü !@#$%^&*()_+-=[]{}|;:,.<>?/',
      }),
      'stu-2': makeEval('stu-2', {
        criterionScores: { [rubric.criteria[0].id]: 3 },
      }),
    },
    groups: [],
  };

  const pdfBytes = generatePaginatedSessionPdfBytes(
    session,
    rubric,
    classroom,
    students
  );
  const rawLatin1 = new TextDecoder('latin1').decode(pdfBytes);

  // Every beginbfchar block in PDF ToUnicode CMap must have <= 100 entries (PDF spec)
  const bfcharCounts = Array.from(rawLatin1.matchAll(/(\d+)\s+beginbfchar/g)).map((m) =>
    Number(m[1])
  );
  assert.ok(bfcharCounts.length > 0);
  for (const count of bfcharCounts) {
    assert.ok(count <= 100, `Expected beginbfchar count <= 100, got ${count}`);
  }

  const decodedText = decodePdfTextWithToUnicode(pdfBytes).replace(/\s+/g, ' ');
  assert.ok(decodedText.includes('11/A Sınıfı'));
  assert.ok(decodedText.includes('Matematik Öğretmeni'));
  assert.ok(decodedText.includes('Arşivli Öğrenci'));
});
