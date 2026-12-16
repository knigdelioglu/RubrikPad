import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Rubric, StudentEvaluation } from '../types.ts';
import {
  OUTPUT_ID_BOOK,
  OUTPUT_ID_CONTENT,
  OUTPUT_ID_PRIMARY,
  OUTPUT_ID_SPEAKING,
  applyScoreSheetEdit,
  clearGroupScoreSheetOnMemberEvaluation,
  deriveGroupDualCacheFields,
  deriveIndividualDualCacheFields,
  describeScoringProfile,
  evaluateGroupScoreSheet,
  evaluateProgressBreakdownCriteria,
  evaluateRubric,
  evaluateRubricSheet,
  evaluateSecondaryOutputContribution,
  extractScoreSheet,
  extractStudentScoreSheets,
  getOutputReportCriteria,
  getOutputReportLegendNotes,
  isCompositeScoringRubric,
  isValidScoreValue,
  resolveRubricScoringProfile,
  seedIndividualSheetFromGroup,
  serializeScoreSheet,
  validateRubricScoringProfile,
  writeGroupScoreSheetToMemberEvaluation,
  writeIndividualScoreSheetToEvaluation,
  writeScoreSheetToGroup,
} from './index.ts';
import type { RubricScoringProfile } from './types.ts';
import { LITERARY_BOOK_PRESENTATION_RUBRIC } from '../data/bookPresentationRubric.ts';

function makeStandard3LevelRubric(): Rubric {
  return {
    id: 'rub-std-3',
    title: '3 Düzeyli MEB Ölçeği',
    subject: 'Türkçe',
    description: 'Test',
    maxLevelPoints: 2,
    scoringMode: 'standard_100',
    createdAt: '2026-01-01T00:00:00.000Z',
    criteria: [
      {
        id: 'c1',
        title: 'Ölçüt 1',
        category: 'Genel',
        weight: 25,
        maxPoints: 25,
        levels: [
          { level: 0, label: 'Hayır', points: 0, description: '' },
          { level: 1, label: 'Kısmen', points: 1, description: '' },
          { level: 2, label: 'Evet', points: 2, description: '' },
        ],
      },
      {
        id: 'c2',
        title: 'Ölçüt 2',
        category: 'Genel',
        weight: 25,
        maxPoints: 25,
        levels: [
          { level: 0, label: 'Hayır', points: 0, description: '' },
          { level: 1, label: 'Kısmen', points: 1, description: '' },
          { level: 2, label: 'Evet', points: 2, description: '' },
        ],
      },
      {
        id: 'c3',
        title: 'Ölçüt 3',
        category: 'Genel',
        weight: 50,
        maxPoints: 50,
        levels: [
          { level: 0, label: 'Hayır', points: 0, description: '' },
          { level: 1, label: 'Kısmen', points: 1, description: '' },
          { level: 2, label: 'Evet', points: 2, description: '' },
        ],
      },
    ],
  };
}

function makeCustomCompositeRubric(): Rubric {
  const scoringProfile: RubricScoringProfile = {
    kind: 'composite',
    primaryOutputId: 'project_grade',
    completionOutputIds: ['project_grade', 'oral_defense'],
    outputOrder: ['project_grade', 'oral_defense'],
    outputs: {
      project_grade: {
        id: 'project_grade',
        label: 'Proje Notu',
        maxScore: 100,
        finalRounding: 'round',
        requireAllCriteria: true,
        contributions: [
          {
            criterionId: 'p1',
            criterionIndex: 0,
            maximum: 40,
            rawMaximum: 40,
            required: true,
            perCriterionRounding: 'none',
            reportCode: 'P1',
          },
          {
            criterionId: 'p2',
            criterionIndex: 1,
            maximum: 20,
            rawMaximum: 20,
            required: true,
            perCriterionRounding: 'none',
            reportCode: 'P2',
          },
          {
            criterionId: 's1',
            criterionIndex: 2,
            maximum: 40,
            rawMaximum: 50,
            required: true,
            perCriterionRounding: 'none',
            reportCode: 'S1',
          },
        ],
      },
      oral_defense: {
        id: 'oral_defense',
        label: 'Sözlü Savunma',
        maxScore: 100,
        finalRounding: 'round',
        requireAllCriteria: true,
        contributions: [
          {
            criterionId: 's1',
            criterionIndex: 2,
            maximum: 50,
            rawMaximum: 50,
            required: true,
            perCriterionRounding: 'none',
            reportCode: 'S1',
          },
          {
            criterionId: 's2',
            criterionIndex: 3,
            maximum: 50,
            rawMaximum: 50,
            required: true,
            perCriterionRounding: 'none',
            reportCode: 'S2',
          },
        ],
      },
    },
  };

  return {
    id: 'rub-custom-composite',
    title: 'Proje + Sözlü Savunma',
    subject: 'Fizik',
    description: 'Declarative custom composite rubric',
    maxLevelPoints: 4,
    createdAt: '2026-01-01T00:00:00.000Z',
    scoringProfile,
    criteria: [
      {
        id: 'p1',
        title: 'Araştırma',
        category: 'Proje',
        weight: 40,
        maxPoints: 40,
        levels: [
          { level: 0, label: '0', points: 0, description: '' },
          { level: 1, label: '1', points: 1, description: '' },
          { level: 2, label: '2', points: 2, description: '' },
          { level: 3, label: '3', points: 3, description: '' },
          { level: 4, label: '4', points: 4, description: '' },
        ],
      },
      {
        id: 'p2',
        title: 'Raporlama',
        category: 'Proje',
        weight: 20,
        maxPoints: 20,
        levels: [
          { level: 0, label: '0', points: 0, description: '' },
          { level: 1, label: '1', points: 1, description: '' },
          { level: 2, label: '2', points: 2, description: '' },
          { level: 3, label: '3', points: 3, description: '' },
          { level: 4, label: '4', points: 4, description: '' },
        ],
      },
      {
        id: 's1',
        title: 'Sunum Hakimiyeti',
        category: 'Savunma',
        weight: 50,
        maxPoints: 50,
        levels: [
          { level: 0, label: '0', points: 0, description: '' },
          { level: 1, label: '1', points: 1, description: '' },
          { level: 2, label: '2', points: 2, description: '' },
          { level: 3, label: '3', points: 3, description: '' },
          { level: 4, label: '4', points: 4, description: '' },
        ],
      },
      {
        id: 's2',
        title: 'Sorulara Yanıt',
        category: 'Savunma',
        weight: 50,
        maxPoints: 50,
        levels: [
          { level: 0, label: '0', points: 0, description: '' },
          { level: 1, label: '1', points: 1, description: '' },
          { level: 2, label: '2', points: 2, description: '' },
          { level: 3, label: '3', points: 3, description: '' },
          { level: 4, label: '4', points: 4, description: '' },
        ],
      },
    ],
  };
}

describe('Declarative Scoring Profile Engine & Unified CriterionScoreSheet', () => {
  it('enforces single-source-of-truth CriterionScoreSheet invariants (direct overrides level, level clears direct, 0 is valid)', () => {
    assert.equal(isValidScoreValue(0), true);
    assert.equal(isValidScoreValue(null), false);
    assert.equal(isValidScoreValue(undefined), false);
    assert.equal(isValidScoreValue(Number.NaN), false);

    // Direct entry takes precedence when both exist in legacy storage
    let sheet = extractScoreSheet(
      { c1: 2, c2: 0, c3: null },
      { c1: 18, c3: null }
    );
    assert.deepEqual(sheet, {
      c1: { kind: 'direct', points: 18 },
      c2: { kind: 'level', levelPoints: 0 },
    });

    // Editing a level cleanly removes any stale direct override
    sheet = applyScoreSheetEdit(sheet, {
      type: 'level',
      criterionId: 'c1',
      points: 1,
    });
    assert.deepEqual(sheet.c1, { kind: 'level', levelPoints: 1 });

    // Setting a direct score cleanly overrides level
    sheet = applyScoreSheetEdit(sheet, {
      type: 'direct',
      criterionId: 'c2',
      directPoints: 14,
    });
    assert.deepEqual(sheet.c2, { kind: 'direct', points: 14 });

    // Clearing removes criterion completely
    sheet = applyScoreSheetEdit(sheet, { type: 'clear', criterionId: 'c2' });
    assert.equal(sheet.c2, undefined);

    // Serializing back to legacy dual-map shape keeps exact mutual exclusion
    const serialized = serializeScoreSheet(sheet);
    assert.deepEqual(serialized.criterionScores, { c1: 1 });
    assert.deepEqual(serialized.directCriterionScores, {});

    // Adding a direct score creates directCriterionScores without writing into criterionScores
    const withDirect = serializeScoreSheet(
      applyScoreSheetEdit(sheet, {
        type: 'direct',
        criterionId: 'c3',
        directPoints: 0,
      })
    );
    assert.deepEqual(withDirect.criterionScores, { c1: 1 });
    assert.deepEqual(withDirect.directCriterionScores, { c3: 0 });
  });

  it('seeds individual score sheet cleanly from group sheet and extracts active sheets', () => {
    const rubric = makeStandard3LevelRubric();
    const evaluation: StudentEvaluation = {
      studentId: 'stu-1',
      criterionScores: {},
      directCriterionScores: { c1: 10 }, // stale individual direct override should be cleared when group has level for c1
      groupCriterionScores: { c1: 2, c2: 1 },
      groupDirectScores: { c2: 17 },
      activeScoreSource: 'group',
      note: '',
      tags: [],
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const seeded = seedIndividualSheetFromGroup(rubric, evaluation);
    assert.deepEqual(seeded.nextScores, { c1: 2, c2: 1 });
    assert.deepEqual(seeded.nextDirect, { c2: 17 });

    const sheets = extractStudentScoreSheets(evaluation);
    assert.equal(sheets.activeSource, 'group');
    assert.deepEqual(sheets.effectiveSheet, {
      c1: { kind: 'level', levelPoints: 2 },
      c2: { kind: 'direct', points: 17 },
    });
    assert.deepEqual(sheets.individualSheet, {
      c1: { kind: 'direct', points: 10 },
    });
  });

  it('evaluates custom declarative composite rubrics with zero hardcoded branch logic', () => {
    const rubric = makeCustomCompositeRubric();
    assert.equal(isCompositeScoringRubric(rubric), true);

    const profile = resolveRubricScoringProfile(rubric);
    assert.equal(profile.kind, 'composite');
    assert.deepEqual(profile.outputOrder, ['project_grade', 'oral_defense']);

    // Score p1=4 (40/40), p2=2 (10/20), s1=direct 25 (20/40 in project, 25/50 in oral), s2=4 (50/50 in oral)
    const sheet = extractScoreSheet(
      { p1: 4, p2: 2, s2: 4 },
      { s1: 25 }
    );

    const result = evaluateRubricSheet(rubric, sheet);
    assert.equal(result.isComplete, true);
    assert.equal(result.dualResult, undefined);
    // Project grade: 40 + 10 + (25/50)*40 = 70
    assert.equal(result.outputs.project_grade.finalScore, 70);
    assert.equal(result.outputs.project_grade.performanceBand, 'Yetkin');
    // Oral defense: 25 + 50 = 75
    assert.equal(result.outputs.oral_defense.finalScore, 75);
    assert.equal(result.primaryOutput.id, 'project_grade');
    assert.equal(result.finalScoreOutOf100, 70);

    // Partial evaluation: omit s2 -> primary output (project_grade) stays finalized (70), oral_defense is incomplete (null), overall isComplete=false
    const partialSheet = applyScoreSheetEdit(sheet, {
      type: 'clear',
      criterionId: 's2',
    });
    const partialResult = evaluateRubricSheet(rubric, partialSheet);
    assert.equal(partialResult.outputs.project_grade.isComplete, true);
    assert.equal(partialResult.outputs.project_grade.finalScore, 70);
    assert.equal(partialResult.outputs.oral_defense.isComplete, false);
    assert.equal(partialResult.outputs.oral_defense.finalScore, null);
    assert.equal(partialResult.isComplete, false);
    assert.equal(partialResult.finalScoreOutOf100, 70);
    assert.equal(partialResult.outputs.oral_defense.performanceBand, 'Kismi');

    // Declarative report criteria reflect exact output definitions
    const oralCols = getOutputReportCriteria(rubric, 'oral_defense');
    assert.deepEqual(
      oralCols.map((c) => `${c.reportCode}:${c.maximum}`),
      ['S1:50', 'S2:50']
    );
  });

  it('preserves exact MEB 3-level Math.ceil rounding and 0-point vs unscored distinction on standard rubrics', () => {
    const rubric = makeStandard3LevelRubric();
    const profile = resolveRubricScoringProfile(rubric);
    assert.equal(profile.kind, 'standard');
    assert.equal(profile.primaryOutputId, OUTPUT_ID_PRIMARY);

    // Kısmen (1/2) on 25-point criterion -> Math.ceil(12.5) = 13
    const result = evaluateRubric(rubric, { c1: 1, c2: 0, c3: 2 });
    assert.equal(result.isComplete, true);
    // 13 + 0 + 50 = 63
    assert.equal(result.finalScoreOutOf100, 63);
    assert.equal(result.performanceBand, 'Gelismekte');

    // All zeros is a valid completed evaluation scoring 0
    const allZero = evaluateRubric(rubric, { c1: 0, c2: 0, c3: 0 });
    assert.equal(allZero.isComplete, true);
    assert.equal(allZero.finalScoreOutOf100, 0);
    assert.equal(allZero.performanceBand, 'DestekGerekli');

    // Missing one criterion blocks finalization
    const incomplete = evaluateRubric(rubric, { c1: 2, c2: 2 });
    assert.equal(incomplete.isComplete, false);
    assert.equal(incomplete.finalScoreOutOf100, null);
    assert.equal(incomplete.provisionalScoreOutOf100, 50);
    assert.equal(incomplete.performanceBand, 'Kismi');
  });

  it('compiles v8 and legacy v7 dual book & speaking rubrics declaratively with exact output columns and cache derivation', () => {
    const v8Rubric = LITERARY_BOOK_PRESENTATION_RUBRIC;
    assert.ok(v8Rubric, 'Default v8 dual rubric should exist');

    const v8Profile = resolveRubricScoringProfile(v8Rubric);
    assert.equal(v8Profile.kind, 'composite');
    assert.equal(v8Profile.dualProjection?.mode, 'weighted_v8');
    assert.equal(v8Profile.dualProjection?.wholeCriterionScores, true);

    // v8 speaking output contains ONLY the 6 speaking criteria (K5..K10), NOT K1
    const v8SpeakingCols = getOutputReportCriteria(v8Rubric, OUTPUT_ID_SPEAKING);
    assert.deepEqual(
      v8SpeakingCols.map((c) => c.reportCode),
      ['K5', 'K6', 'K7', 'K8', 'K9', 'K10']
    );
    assert.equal(
      v8SpeakingCols.reduce((sum, c) => sum + c.maximum, 0),
      100
    );

    // v8 book output contains K1..K4 (70p) + K5..K7 (30p) = 100p
    const v8BookCols = getOutputReportCriteria(v8Rubric, OUTPUT_ID_BOOK);
    assert.deepEqual(
      v8BookCols.map((c) => c.reportCode),
      ['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7']
    );
    assert.equal(
      v8BookCols.reduce((sum, c) => sum + c.maximum, 0),
      100
    );

    // Legacy v7 snapshot: speaking output includes K1 (10p) + K5..K10 (90p) = 100p
    const v7Rubric: Rubric = { ...v8Rubric, version: 7 };
    const v7SpeakingCols = getOutputReportCriteria(v7Rubric, OUTPUT_ID_SPEAKING);
    assert.deepEqual(
      v7SpeakingCols.map((c) => `${c.reportCode}:${c.maximum}`),
      ['K1:10', 'K5:15', 'K6:20', 'K7:20', 'K8:15', 'K9:15', 'K10:5']
    );

    // Evaluate all criteria at Kısmen (1) on v8 (2-level MEB scale -> whole-criterion ceil)
    const allKismen: Record<string, number> = {};
    for (const c of v8Rubric.criteria) {
      allKismen[c.id] = 1;
    }
    const evaluated = evaluateRubric(v8Rubric, allKismen);
    assert.equal(evaluated.isComplete, true);
    assert.ok(evaluated.dualResult);
    assert.equal(
      evaluated.outputs[OUTPUT_ID_BOOK].finalScore,
      evaluated.dualResult.finalBookPresentationScoreOutOf100
    );
    assert.equal(
      evaluated.outputs[OUTPUT_ID_SPEAKING].finalScore,
      evaluated.dualResult.finalSpeakingScoreOutOf100
    );
    assert.equal(
      evaluated.outputs[OUTPUT_ID_CONTENT].finalScore,
      evaluated.dualResult.finalContentScoreOutOf70
    );

    // Cache projection helpers stay 100% derived from evaluation result
    const indCache = deriveIndividualDualCacheFields(evaluated.dualResult);
    assert.equal(
      indCache.bookPresentationScore,
      evaluated.dualResult.finalBookPresentationScoreOutOf100
    );
    assert.equal(
      indCache.speakingExamScore,
      evaluated.dualResult.finalSpeakingScoreOutOf100
    );
    assert.equal(
      indCache.contentScoreOutOf70,
      evaluated.dualResult.finalContentScoreOutOf70
    );

    const grpCache = deriveGroupDualCacheFields(evaluated.dualResult);
    assert.equal(
      grpCache.groupBookPresentationScore,
      evaluated.dualResult.finalBookPresentationScoreOutOf100
    );
    assert.equal(
      grpCache.groupSpeakingExamScore,
      evaluated.dualResult.finalSpeakingScoreOutOf100
    );
    assert.equal(
      grpCache.groupContentScoreOutOf70,
      evaluated.dualResult.finalContentScoreOutOf70
    );
  });

  it('Faz 2: canonical CriterionScoreSheet writes store zero derived score copies and win over legacy maps', () => {
    const v8Rubric = LITERARY_BOOK_PRESENTATION_RUBRIC;
    let sheet = {};
    for (let i = 0; i < v8Rubric.criteria.length; i++) {
      sheet = applyScoreSheetEdit(sheet, {
        type: 'level',
        criterionId: v8Rubric.criteria[i].id,
        points: i < 4 ? 2 : 1,
      });
    }

    // Write canonical sheet onto an evaluation that previously had stale legacy derived fields
    const legacyEval: StudentEvaluation = {
      studentId: 'stu-canonical',
      criterionScores: { [v8Rubric.criteria[0].id]: 0 },
      bookPresentationScore: 12,
      speakingExamScore: 15,
      contentScoreOutOf70: 10,
      note: 'Gözlem',
      tags: [],
      updatedAt: '2026-10-01T10:00:00Z',
    };

    const written = writeIndividualScoreSheetToEvaluation(
      legacyEval,
      'stu-canonical',
      sheet,
      { timestampIso: '2026-10-02T10:00:00Z' }
    );

    assert.equal(written.bookPresentationScore, undefined);
    assert.equal(written.speakingExamScore, undefined);
    assert.equal(written.contentScoreOutOf70, undefined);
    assert.ok(written.scoreSheet);

    // Even if legacy criterionScores were tampered, canonical scoreSheet takes priority
    const tampered: StudentEvaluation = {
      ...written,
      criterionScores: {},
      directCriterionScores: {},
    };
    const extracted = extractStudentScoreSheets(tampered);
    const liveResult = evaluateRubricSheet(v8Rubric, extracted.effectiveSheet);
    assert.equal(liveResult.dualResult?.finalContentScoreOutOf70, 70);
    assert.equal(liveResult.dualResult?.finalSpeakingScoreOutOf100, 50);
    assert.equal(liveResult.dualResult?.finalBookPresentationScoreOutOf100, 85);

    // Group canonical write + member write + clear leave zero derived score copies
    const group = writeScoreSheetToGroup(
      {
        id: 'g-1',
        name: 'Grup 1',
        studentIds: ['stu-canonical'],
        criterionScores: {},
        groupNote: 'İyi',
        groupBookPresentationScore: 99,
      },
      sheet
    );
    assert.equal(group.groupBookPresentationScore, undefined);
    assert.equal(evaluateGroupScoreSheet(v8Rubric, group).dualResult?.finalBookPresentationScoreOutOf100, 85);

    const memberWithGroup = writeGroupScoreSheetToMemberEvaluation(
      written,
      'stu-canonical',
      group,
      sheet,
      { timestampIso: '2026-10-02T10:05:00Z' }
    );
    assert.equal(memberWithGroup.groupBookPresentationScore, undefined);
    assert.ok(memberWithGroup.groupScoreSheet);

    const clearedMember = clearGroupScoreSheetOnMemberEvaluation(
      memberWithGroup,
      undefined,
      '2026-10-02T10:10:00Z'
    );
    assert.deepEqual(clearedMember.groupScoreSheet, {});
    assert.equal(clearedMember.activeScoreSource, 'individual');
  });

  it('Faz 2: declarative profile helpers replace scoringMode/version branches in UI, PDF, and validation', () => {
    const v8Rubric = LITERARY_BOOK_PRESENTATION_RUBRIC;
    const v7Rubric: Rubric = { ...v8Rubric, version: 7 };

    assert.deepEqual(validateRubricScoringProfile(v8Rubric), []);
    const invalidDual = {
      ...v8Rubric,
      criteria: v8Rubric.criteria.slice(0, 9),
    };
    assert.ok(validateRubricScoringProfile(invalidDual).length > 0);

    const v8Desc = describeScoringProfile(v8Rubric);
    assert.ok(v8Desc?.summary.includes('20, 20, 20, 20, 10, 10'));
    assert.equal(v8Desc?.badges.length, 2);

    const v7Desc = describeScoringProfile(v7Rubric);
    assert.ok(v7Desc?.summary.includes('15, 20, 20, 15, 15, 5'));

    // v8 speaking weights match criterion rawMaximum -> zero extra legend notes / secondary overrides
    assert.deepEqual(getOutputReportLegendNotes(v8Rubric, OUTPUT_ID_SPEAKING), []);
    assert.equal(
      evaluateSecondaryOutputContribution(v8Rubric, 0, {
        [v8Rubric.criteria[0].id]: { kind: 'level', levelPoints: 2 },
      }),
      null
    );

    // v7 speaking weights re-weight K1 (20P -> 10P) and K5..K10 -> declarative legend notes & secondary contribution
    const v7Notes = getOutputReportLegendNotes(v7Rubric, OUTPUT_ID_SPEAKING);
    assert.equal(v7Notes.length, 2);
    assert.ok(v7Notes[0].includes('K1 10'));
    const v7K1Secondary = evaluateSecondaryOutputContribution(v7Rubric, 0, {
      [v7Rubric.criteria[0].id]: { kind: 'level', levelPoints: 2 },
    });
    assert.equal(v7K1Secondary?.maximum, 10);
    assert.equal(v7K1Secondary?.earned, 10);

    // Progress breakdown criteria for v8 uses primary output subset (7 criteria: K1..K4 + K5..K7)
    const fullSheet = Object.fromEntries(
      v8Rubric.criteria.map((c) => [c.id, { kind: 'level' as const, levelPoints: 2 }])
    );
    const breakdown = evaluateProgressBreakdownCriteria(v8Rubric, fullSheet);
    assert.equal(breakdown.length, 7);
    assert.equal(
      breakdown.reduce((sum, item) => sum + item.selectedPoints, 0),
      100
    );
  });
});
