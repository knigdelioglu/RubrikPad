import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_RUBRICS } from '../data/seedData.ts';
import { LITERARY_BOOK_PRESENTATION_RUBRIC } from '../data/bookPresentationRubric.ts';
import { LISTENING_EXAM_RUBRIC } from '../data/listeningExamRubric.ts';
import { SPEAKING_EXAM_RUBRIC } from '../data/speakingExamRubric.ts';
import {
  applyScoreSheetEdit,
  buildDeductDraftSheet,
  evaluateDeductDraftState,
  evaluateRubricSheet,
  formatDeductionLabel,
  getCriterionDeductionInfo,
  getNextDeductStepAction,
  getRestoreFullAction,
} from './index.ts';
import type { CriterionScoreSheet } from './types.ts';
import {
  __clearScoringEntryModeForTests,
  loadScoringEntryMode,
  sanitizeScoringEntryMode,
  saveScoringEntryMode,
  SCORING_ENTRY_MODE_STORAGE_KEY,
} from '../storage/preferences.ts';

const fiveLevelRubric = INITIAL_RUBRICS[0]; // İletişim Engelleri (10,20,15,20,20,10,5)

test('100den Dus: unscored student opens as 100-point draft without mutating underlying sheet', () => {
  const actualSheet: CriterionScoreSheet = {};
  const summary = evaluateDeductDraftState(fiveLevelRubric, actualSheet);

  assert.equal(summary.displayScoreOutOf100, 100);
  assert.equal(summary.totalDeductionOutOf100, 0);
  assert.equal(summary.deductedCriteriaCount, 0);
  assert.equal(summary.isDraft, true);
  assert.equal(Object.keys(actualSheet).length, 0);
  assert.equal(
    Object.keys(summary.draftSheet).length,
    fiveLevelRubric.criteria.length
  );
  assert.equal(summary.draftCalc.isComplete, true);
  assert.equal(summary.draftCalc.finalScoreOutOf100, 100);
});

test('100den Dus: stepping down criteria deducts accurately and preserves shared sheet when switching modes', () => {
  let sheet: CriterionScoreSheet = {};
  const crit20 = fiveLevelRubric.criteria[1]; // maxPoints 20, levels 0..4
  const crit10 = fiveLevelRubric.criteria[0]; // maxPoints 10, levels 0..4

  // Unscored -> step down 1 level (4 -> 3 = 15/20 -> -5)
  const step1 = getNextDeductStepAction(crit20, sheet[crit20.id], false);
  assert.deepEqual(step1, { type: 'level', points: 3 });
  sheet = applyScoreSheetEdit(sheet, {
    type: 'level',
    criterionId: crit20.id,
    points: step1.points,
  });

  const infoAfterStep1 = getCriterionDeductionInfo(crit20, sheet[crit20.id]);
  assert.equal(infoAfterStep1.isDeducted, true);
  assert.equal(infoAfterStep1.deductionPoints, 5);
  assert.equal(infoAfterStep1.formattedDeduction, '-5');
  assert.equal(infoAfterStep1.effectiveEarnedPoints, 15);

  const summaryAfterStep1 = evaluateDeductDraftState(fiveLevelRubric, sheet);
  assert.equal(summaryAfterStep1.displayScoreOutOf100, 95);
  assert.equal(summaryAfterStep1.totalDeductionOutOf100, 5);
  assert.equal(summaryAfterStep1.deductedCriteriaCount, 1);
  assert.equal(summaryAfterStep1.isDraft, true);

  // Switching to Klasik reads exact same sheet: crit20 is 3 (15P), other 6 remain unscored
  const classicCalc = evaluateRubricSheet(fiveLevelRubric, sheet);
  assert.equal(classicCalc.completedCriteriaCount, 1);
  assert.equal(classicCalc.isComplete, false);
  const crit20Entry = sheet[crit20.id];
  assert.equal(crit20Entry?.kind, 'level');
  assert.equal(
    crit20Entry?.kind === 'level' ? crit20Entry.levelPoints : null,
    3
  );

  // Step down crit10 (4 -> 3 = 7.5/10 -> -2.5)
  const stepCrit10 = getNextDeductStepAction(crit10, sheet[crit10.id], false);
  assert.deepEqual(stepCrit10, { type: 'level', points: 3 });
  sheet = applyScoreSheetEdit(sheet, {
    type: 'level',
    criterionId: crit10.id,
    points: stepCrit10.points,
  });

  const infoCrit10 = getCriterionDeductionInfo(crit10, sheet[crit10.id]);
  assert.equal(infoCrit10.deductionPoints, 2.5);
  assert.equal(infoCrit10.formattedDeduction, '-2.5');

  const summaryTwo = evaluateDeductDraftState(fiveLevelRubric, sheet);
  assert.equal(summaryTwo.deductedCriteriaCount, 2);
  assert.equal(summaryTwo.displayScoreOutOf100, 93); // Math.round(92.5) = 93

  // Confirming commits draftSheet so all remaining criteria become full (maxLevelPoints)
  const committedSheet = buildDeductDraftSheet(fiveLevelRubric, sheet);
  const finalCalc = evaluateRubricSheet(fiveLevelRubric, committedSheet);
  assert.equal(finalCalc.isComplete, true);
  assert.equal(finalCalc.finalScoreOutOf100, 93);
  const committedCrit20 = committedSheet[crit20.id];
  const committedCrit3 = committedSheet[fiveLevelRubric.criteria[2].id];
  assert.equal(
    committedCrit20?.kind === 'level' ? committedCrit20.levelPoints : null,
    3
  );
  assert.equal(
    committedCrit3?.kind === 'level' ? committedCrit3.levelPoints : null,
    4
  );
});

test('100den Dus: full step-down cycle wraps from minimum back to full (clear for draft, maxLevel for completed)', () => {
  const crit = SPEAKING_EXAM_RUBRIC.criteria[0]; // 3-level MEB: 0, 1, 2
  // Draft student: undefined -> 1 -> 0 -> clear
  assert.deepEqual(getNextDeductStepAction(crit, undefined, false), {
    type: 'level',
    points: 1,
  });
  assert.deepEqual(
    getNextDeductStepAction(crit, { kind: 'level', levelPoints: 1 }, false),
    { type: 'level', points: 0 }
  );
  assert.deepEqual(
    getNextDeductStepAction(crit, { kind: 'level', levelPoints: 0 }, false),
    { type: 'clear' }
  );

  // Completed student: 0 -> level 2 (keeps student complete!)
  assert.deepEqual(
    getNextDeductStepAction(crit, { kind: 'level', levelPoints: 0 }, true),
    { type: 'level', points: 2 }
  );
  assert.deepEqual(getRestoreFullAction(crit, true), {
    type: 'level',
    points: 2,
  });
  assert.deepEqual(getRestoreFullAction(crit, false), { type: 'clear' });
});

test('100den Dus: handles 4-level TYMM Listening rubric (0, 10, 18, 25) and direct precision scores', () => {
  const crit = LISTENING_EXAM_RUBRIC.criteria[0]; // max 25, levels 0,10,18,25
  const step1 = getNextDeductStepAction(crit, undefined, false);
  assert.deepEqual(step1, { type: 'level', points: 18 });
  const info1 = getCriterionDeductionInfo(crit, {
    kind: 'level',
    levelPoints: 18,
  });
  assert.equal(info1.deductionPoints, 7);
  assert.equal(info1.formattedDeduction, '-7');

  // Direct precision score: 23/25 -> -2 deduction
  const infoDirect = getCriterionDeductionInfo(crit, {
    kind: 'direct',
    points: 23,
  });
  assert.equal(infoDirect.isDeducted, true);
  assert.equal(infoDirect.deductionPoints, 2);
  assert.equal(infoDirect.formattedDeduction, '-2');

  // Step down from direct 23 -> level 18
  const stepFromDirect = getNextDeductStepAction(
    crit,
    { kind: 'direct', points: 23 },
    false
  );
  assert.deepEqual(stepFromDirect, { type: 'level', points: 18 });
});

test('100den Dus: dual book & speaking rubric starts at 100 draft while keeping completion flags accurate', () => {
  const summary = evaluateDeductDraftState(
    LITERARY_BOOK_PRESENTATION_RUBRIC,
    {}
  );
  assert.equal(summary.displayScoreOutOf100, 100);
  assert.equal(summary.isDraft, true);
  assert.ok(summary.displayDualResult);
  assert.equal(
    summary.displayDualResult.provisionalBookPresentationScoreOutOf100,
    100
  );
  assert.equal(
    summary.displayDualResult.provisionalSpeakingScoreOutOf100,
    100
  );
  assert.equal(summary.displayDualResult.isBookPresentationComplete, false);
  assert.equal(summary.displayDualResult.isSpeakingComplete, false);
  assert.equal(
    summary.displayDualResult.finalBookPresentationScoreOutOf100,
    null
  );
});

test('100den Dus: formatDeductionLabel formats integers and decimals cleanly', () => {
  assert.equal(formatDeductionLabel(0), '0');
  assert.equal(formatDeductionLabel(-3), '0');
  assert.equal(formatDeductionLabel(2), '-2');
  assert.equal(formatDeductionLabel(5), '-5');
  assert.equal(formatDeductionLabel(2.5), '-2.5');
});

test('Scoring entry mode preference persists cleanly in localStorage with safe sanitization', () => {
  const store = new Map<string, string>();
  const prevLS = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  });

  try {
    __clearScoringEntryModeForTests();
    assert.equal(loadScoringEntryMode(), 'classic');

    saveScoringEntryMode('deduct_from_100');
    assert.equal(store.get(SCORING_ENTRY_MODE_STORAGE_KEY), 'deduct_from_100');
    assert.equal(loadScoringEntryMode(), 'deduct_from_100');

    saveScoringEntryMode('classic');
    assert.equal(store.get(SCORING_ENTRY_MODE_STORAGE_KEY), 'classic');
    assert.equal(loadScoringEntryMode(), 'classic');

    assert.equal(sanitizeScoringEntryMode('deduct_from_100'), 'deduct_from_100');
    assert.equal(sanitizeScoringEntryMode('invalid'), 'classic');
    assert.equal(sanitizeScoringEntryMode(null), 'classic');
  } finally {
    __clearScoringEntryModeForTests();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: prevLS,
    });
  }
});
