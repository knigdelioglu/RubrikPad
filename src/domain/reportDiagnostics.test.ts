import test from 'node:test';
import assert from 'node:assert/strict';
import type { EvaluationSession, Rubric, Student } from '../types.ts';
import { INITIAL_RUBRICS } from '../data/seedData.ts';
import { isDualBookSpeakingRubric } from './rubricMigration.ts';
import {
  buildClassDiagnosticReport,
  classifyRatioToHeatBand,
  filterAnomalies,
  sortSessionHeatmap,
} from './reportDiagnostics.ts';

const EPOSTA_RUBRIC: Rubric = INITIAL_RUBRICS.find(
  (r) => r.id === 'rub-tde-eposta'
)!;

const DUAL_BOOK_RUBRIC: Rubric = INITIAL_RUBRICS.find((r) =>
  isDualBookSpeakingRubric(r)
)!;

function makeStudents(): Student[] {
  return [
    { id: 's1', studentNumber: '101', fullName: 'Defne Kaya', classId: 'c1' },
    { id: 's2', studentNumber: '102', fullName: 'Kerem Yılmaz', classId: 'c1' },
    { id: 's3', studentNumber: '103', fullName: 'Elif Demir', classId: 'c1' },
    { id: 's4', studentNumber: '104', fullName: 'Arda Çelik', classId: 'c1' },
    { id: 's5', studentNumber: '105', fullName: 'Zeynep Şahin', classId: 'c1' },
  ];
}

function makeEval(
  studentId: string,
  levelScores: Record<string, number>,
  options?: {
    note?: string;
    groupLevelScores?: Record<string, number>;
    activeScoreSource?: 'individual' | 'group';
  }
) {
  return {
    studentId,
    criterionScores: levelScores,
    groupCriterionScores: options?.groupLevelScores,
    activeScoreSource: options?.activeScoreSource ?? 'individual',
    note: options?.note ?? '',
    tags: [],
    updatedAt: '2026-10-25T10:00:00.000Z',
  };
}

test('classifyRatioToHeatBand maps score ratios to semantic heat bands accurately', () => {
  assert.equal(classifyRatioToHeatBand(null), 'empty');
  assert.equal(classifyRatioToHeatBand(0), 'critical');
  assert.equal(classifyRatioToHeatBand(0.25), 'critical');
  assert.equal(classifyRatioToHeatBand(0.45), 'critical');
  assert.equal(classifyRatioToHeatBand(0.5), 'weak');
  assert.equal(classifyRatioToHeatBand(0.65), 'weak');
  assert.equal(classifyRatioToHeatBand(0.75), 'proficient');
  assert.equal(classifyRatioToHeatBand(0.85), 'strong');
  assert.equal(classifyRatioToHeatBand(1), 'strong');
});

test('buildClassDiagnosticReport handles empty classroom or no evaluated sessions gracefully', () => {
  const emptyReport = buildClassDiagnosticReport([], [], {});
  assert.equal(emptyReport.hasData, false);
  assert.equal(emptyReport.focusHeatmap, null);
  assert.deepEqual(emptyReport.anomalies, []);
  assert.deepEqual(emptyReport.topHotspots, []);
});

test('buildClassDiagnosticReport identifies #1 class failure hotspot and clusters crimson cells top-left in severity sort', () => {
  const students = makeStudents();
  const rubricMap = { [EPOSTA_RUBRIC.id]: EPOSTA_RUBRIC };

  // Everyone crashes on crit-ep-6 (Yazım ve noktalama) except s5
  // s2 crashes on almost everything; s3 is strong everywhere except crit-ep-6
  const session: EvaluationSession = {
    id: 'ses-1',
    title: '1. E-posta Çalışması',
    classId: 'c1',
    rubricId: EPOSTA_RUBRIC.id,
    date: '2026-10-10',
    status: 'completed',
    mode: 'individual',
    groups: [],
    generalSessionNote: '',
    evaluations: {
      s1: makeEval('s1', {
        'crit-ep-1': 4,
        'crit-ep-2': 3,
        'crit-ep-3': 3,
        'crit-ep-4': 3,
        'crit-ep-5': 3,
        'crit-ep-6': 1,
      }),
      s2: makeEval('s2', {
        'crit-ep-1': 1,
        'crit-ep-2': 1,
        'crit-ep-3': 2,
        'crit-ep-4': 1,
        'crit-ep-5': 2,
        'crit-ep-6': 0,
      }),
      s3: makeEval('s3', {
        'crit-ep-1': 4,
        'crit-ep-2': 4,
        'crit-ep-3': 4,
        'crit-ep-4': 4,
        'crit-ep-5': 4,
        'crit-ep-6': 1,
      }),
      s4: makeEval('s4', {
        'crit-ep-1': 3,
        'crit-ep-2': 3,
        'crit-ep-3': 2,
        'crit-ep-4': 3,
        'crit-ep-5': 3,
        'crit-ep-6': 1,
      }),
      s5: makeEval('s5', {
        'crit-ep-1': 4,
        'crit-ep-2': 4,
        'crit-ep-3': 4,
        'crit-ep-4': 4,
        'crit-ep-5': 4,
        'crit-ep-6': 4,
      }),
    },
  };

  const report = buildClassDiagnosticReport(students, [session], rubricMap);
  assert.equal(report.hasData, true);
  assert.equal(report.canDetectLongitudinalDrop, false);
  assert.equal(report.topHotspots[0].criterionId, 'crit-ep-6');
  assert.equal(report.topHotspots[0].criticalCount, 4);
  assert.equal(report.topHotspots[0].struggleRatePct, 80);

  const sortedBySeverity = sortSessionHeatmap(report.focusHeatmap!, 'severity');
  assert.equal(sortedBySeverity.criteria[0].criterionId, 'crit-ep-6');
  assert.equal(sortedBySeverity.rows[0].studentId, 's2'); // worst student floats to top

  const sortedByRoster = sortSessionHeatmap(report.focusHeatmap!, 'roster');
  assert.equal(sortedByRoster.rows[0].studentId, 's1'); // roster #101 first

  // s3 has 100% on 5 criteria and 25% on crit-ep-6 -> criterion_blindspot detected
  const s3Anomaly = report.anomalies.find((a) => a.studentId === 's3');
  assert.ok(s3Anomaly, 'Expected criterion_blindspot for s3');
  assert.equal(s3Anomaly.kind, 'criterion_blindspot');

  // s2 crashed on all criteria -> chronic_stall detected
  const s2Anomaly = report.anomalies.find((a) => a.studentId === 's2');
  assert.ok(s2Anomaly, 'Expected chronic_stall for s2');
  assert.equal(s2Anomaly.kind, 'chronic_stall');
});

test('detects silent_drop (still passing yet slipping) and sharp_drop across 3 sessions while ignoring rising students', () => {
  const students = makeStudents();
  const rubricMap = { [EPOSTA_RUBRIC.id]: EPOSTA_RUBRIC };

  const allSame = (lvl: number) => ({
    'crit-ep-1': lvl,
    'crit-ep-2': lvl,
    'crit-ep-3': lvl,
    'crit-ep-4': lvl,
    'crit-ep-5': lvl,
    'crit-ep-6': lvl,
  });

  // Session 1: s1=100, s2=75, s3=50, s4=75, s5=100
  const ses1: EvaluationSession = {
    id: 'ses-1',
    title: 'Oturum 1',
    classId: 'c1',
    rubricId: EPOSTA_RUBRIC.id,
    date: '2026-09-20',
    status: 'completed',
    mode: 'individual',
    groups: [],
    generalSessionNote: '',
    evaluations: {
      s1: makeEval('s1', allSame(4)), // 100
      s2: makeEval('s2', allSame(3)), // 75
      s3: makeEval('s3', allSame(2)), // 50
      s4: makeEval('s4', allSame(3)), // 75
      s5: makeEval('s5', allSame(4)), // 100
    },
  };

  // Session 2: s1 slips 100 -> 88, s2 drops 75 -> 50, s3 rises 50 -> 75
  const ses2: EvaluationSession = {
    id: 'ses-2',
    title: 'Oturum 2',
    classId: 'c1',
    rubricId: EPOSTA_RUBRIC.id,
    date: '2026-10-05',
    status: 'completed',
    mode: 'individual',
    groups: [],
    generalSessionNote: '',
    evaluations: {
      s1: makeEval('s1', { ...allSame(4), 'crit-ep-5': 3, 'crit-ep-6': 2 }), // ~88
      s2: makeEval('s2', allSame(2)), // 50
      s3: makeEval('s3', allSame(3)), // 75
      s4: makeEval('s4', allSame(3)), // 75
      s5: makeEval('s5', allSame(4)), // 100
    },
  };

  // Session 3: s1 slips further 88 -> 77 (silent drop: still passing 77, dropped -23 over 2 steps!)
  // s2 crashes further 50 -> 38 (sharp drop!)
  // s3 rises 75 -> 100 (healthy!)
  // s4 has group masking (group=100, individual=75 -> 25pt gap)
  const ses3: EvaluationSession = {
    id: 'ses-3',
    title: 'Oturum 3',
    classId: 'c1',
    rubricId: EPOSTA_RUBRIC.id,
    date: '2026-10-20',
    status: 'completed',
    mode: 'individual',
    groups: [],
    generalSessionNote: '',
    evaluations: {
      s1: makeEval(
        's1',
        { ...allSame(3), 'crit-ep-1': 4, 'crit-ep-6': 2 },
        { note: '' }
      ), // ~77
      s2: makeEval(
        's2',
        { ...allSame(2), 'crit-ep-1': 1, 'crit-ep-2': 1, 'crit-ep-6': 1 },
        { note: 'Dikkat dağınıklığı gözlendi' }
      ), // ~37
      s3: makeEval('s3', allSame(4)), // 100
      s4: makeEval('s4', allSame(3), {
        groupLevelScores: allSame(4),
        activeScoreSource: 'individual',
      }), // ind 75 vs group 100 -> group_masking
      s5: makeEval('s5', allSame(4)), // 100
    },
  };

  const report = buildClassDiagnosticReport(
    students,
    [ses3, ses1, ses2], // intentionally unsorted input to verify chronological sorting
    rubricMap
  );

  assert.equal(report.hasData, true);
  assert.equal(report.canDetectLongitudinalDrop, true);
  assert.equal(report.trajectorySessions.length, 3);
  assert.equal(report.trajectorySessions[0].id, 'ses-1');
  assert.equal(report.trajectorySessions[2].id, 'ses-3');

  const s1Anomaly = report.anomalies.find((a) => a.studentId === 's1');
  assert.ok(s1Anomaly, 'Expected silent_drop for s1');
  assert.equal(s1Anomaly.kind, 'silent_drop');
  assert.equal(s1Anomaly.sparklinePoints.length, 3);
  assert.ok(s1Anomaly.deltaPoints! <= -15);
  assert.equal(s1Anomaly.hasObservationNote, false);

  const s2Anomaly = report.anomalies.find((a) => a.studentId === 's2');
  assert.ok(s2Anomaly, 'Expected sharp_drop for s2');
  assert.equal(s2Anomaly.kind, 'sharp_drop');
  assert.equal(s2Anomaly.hasObservationNote, true);

  const s4Anomaly = report.anomalies.find((a) => a.studentId === 's4');
  assert.ok(s4Anomaly, 'Expected group_masking for s4');
  assert.equal(s4Anomaly.kind, 'group_masking');

  // Rising student s3 and stable 100 student s5 should NOT be flagged
  assert.equal(
    report.anomalies.find((a) => a.studentId === 's3'),
    undefined
  );
  assert.equal(
    report.anomalies.find((a) => a.studentId === 's5'),
    undefined
  );

  // Filter helpers work cleanly
  const declineOnly = filterAnomalies(report.anomalies, 'decline');
  assert.equal(declineOnly.length, 2);
  const noNoteOnly = filterAnomalies(report.anomalies, 'no_note');
  assert.ok(noNoteOnly.some((a) => a.studentId === 's1'));
  assert.ok(!noNoteOnly.some((a) => a.studentId === 's2'));
});

test('supports dual book + speaking rubric accurately in session heatmap', () => {
  const students = makeStudents().slice(0, 2);
  const rubricMap = { [DUAL_BOOK_RUBRIC.id]: DUAL_BOOK_RUBRIC };

  const scoresS1: Record<string, number> = {};
  const scoresS2: Record<string, number> = {};
  for (const c of DUAL_BOOK_RUBRIC.criteria) {
    const maxLvl = Math.max(...c.levels.map((l) => l.points));
    scoresS1[c.id] = maxLvl;
    scoresS2[c.id] = c.id === DUAL_BOOK_RUBRIC.criteria[0].id ? 0 : maxLvl;
  }

  const session: EvaluationSession = {
    id: 'ses-dual',
    title: 'Kitap Sunumu',
    classId: 'c1',
    rubricId: DUAL_BOOK_RUBRIC.id,
    date: '2026-10-22',
    status: 'completed',
    mode: 'individual',
    groups: [],
    generalSessionNote: '',
    evaluations: {
      s1: makeEval('s1', scoresS1),
      s2: makeEval('s2', scoresS2),
    },
  };

  const report = buildClassDiagnosticReport(students, [session], rubricMap);
  assert.equal(report.hasData, true);
  assert.equal(report.focusHeatmap?.criteria.length, DUAL_BOOK_RUBRIC.criteria.length);
  assert.equal(report.topHotspots[0].criterionId, DUAL_BOOK_RUBRIC.criteria[0].id);
  assert.equal(report.topHotspots[0].criticalCount, 1);
});

test('Reports tab UI contains zero pie charts, zero standard bar charts, and zero average tables', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const files = [
    path.join(process.cwd(), 'src', 'components', 'ProgressAndReports.tsx'),
    path.join(process.cwd(), 'src', 'components', 'reports', 'DiagnosticVerdictBanner.tsx'),
    path.join(process.cwd(), 'src', 'components', 'reports', 'AnomalyStreamLedger.tsx'),
    path.join(process.cwd(), 'src', 'components', 'reports', 'FailureHeatmapMatrix.tsx'),
  ];

  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(src, /<table\b/i, `Banned HTML table found in ${file}`);
    assert.doesNotMatch(src, /\bPieChart\b|\bBarChart\b|\bRecharts\b/i, `Banned standard chart found in ${file}`);
    assert.doesNotMatch(src, /Ortalama<\/div>|Ortalama<\/th>|previousAverage|currentAverage/, `Banned average table metric found in ${file}`);
  }
});

