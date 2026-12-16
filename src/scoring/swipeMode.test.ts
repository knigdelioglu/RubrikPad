import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_RUBRICS } from '../data/seedData.ts';
import {
  applyScoreSheetEdit,
  classifySwipeGesture,
  getSwipeDeckProgress,
  resolveActiveSwipeCriterionIndex,
  resolveSwipeDirectionMapping,
  type CriterionScoreSheet,
} from './index.ts';
import {
  __clearSwipeGradingEnabledForTests,
  loadSwipeGradingEnabled,
  sanitizeSwipeGradingEnabled,
  saveSwipeGradingEnabled,
} from '../storage/index.ts';

const fiveLevelRubric = INITIAL_RUBRICS.find(
  (r) =>
    r.maxLevelPoints === 4 &&
    r.criteria.length >= 6 &&
    r.criteria.every((c) => c.levels.length === 5)
)!;

const threeLevelRubric = INITIAL_RUBRICS.find((r) =>
  r.criteria.some((c) => c.levels.length === 3 && r.maxLevelPoints === 2)
)!;

const fourLevelListeningRubric = INITIAL_RUBRICS.find((r) =>
  r.criteria.some((c) => c.levels.length === 4)
)!;

test('Swipe mode: maps 3-level MEB, 4-level TYMM, and 5-level standard criteria onto left/up/right targets', () => {
  // 3-level MEB (0, 1, 2)
  const mebMap = resolveSwipeDirectionMapping(threeLevelRubric.criteria[0]);
  assert.equal(mebMap.left.levelPoints, 0);
  assert.equal(mebMap.up.levelPoints, 1);
  assert.equal(mebMap.right.levelPoints, 2);
  assert.equal(mebMap.right.earnedPoints, mebMap.right.maxPoints);

  // 4-level TYMM Listening (0, 10, 18, 25)
  const tymmMap = resolveSwipeDirectionMapping(
    fourLevelListeningRubric.criteria[0]
  );
  assert.equal(tymmMap.left.levelPoints, 0);
  assert.equal(tymmMap.up.levelPoints, 10);
  assert.equal(tymmMap.right.levelPoints, 25);

  // 5-level standard (0, 1, 2, 3, 4)
  const fiveMap = resolveSwipeDirectionMapping(fiveLevelRubric.criteria[0]);
  assert.equal(fiveMap.left.levelPoints, 0);
  assert.equal(fiveMap.up.levelPoints, 2);
  assert.equal(fiveMap.right.levelPoints, 4);
  assert.equal(fiveMap.right.earnedPoints, fiveMap.right.maxPoints);
  assert.equal(fiveMap.up.earnedPoints, fiveMap.right.maxPoints / 2);
  assert.equal(fiveMap.left.earnedPoints, 0);
});

test('Swipe mode: gesture classifier distinguishes left/right/up thresholds, fast flicks, and gentle cancels', () => {
  // Small drag below threshold -> no commit, but preview shows
  const gentleRight = classifySwipeGesture(32, 4, 0.1, 0);
  assert.equal(gentleRight.direction, null);
  assert.equal(gentleRight.previewDirection, 'right');
  assert.ok(gentleRight.progress > 0 && gentleRight.progress < 1);

  // Distance threshold commits right/left/up
  assert.equal(classifySwipeGesture(95, 10, 0.1, 0).direction, 'right');
  assert.equal(classifySwipeGesture(-95, -5, -0.1, 0).direction, 'left');
  assert.equal(classifySwipeGesture(12, -84, 0, -0.1).direction, 'up');

  // Fast short flick commits immediately (6-second speed-run support)
  assert.equal(classifySwipeGesture(36, 0, 0.65, 0).direction, 'right');
  assert.equal(classifySwipeGesture(-36, 0, -0.65, 0).direction, 'left');
  assert.equal(classifySwipeGesture(0, -34, 0, -0.65).direction, 'up');

  // Downward drag does not accidentally commit
  assert.equal(classifySwipeGesture(5, 120, 0, 0.9).direction, null);
});

test('Swipe mode: advances sequentially through an entire student deck and computes canonical score', () => {
  let sheet: CriterionScoreSheet = {};
  const directions = ['right', 'up', 'left'] as const;

  for (let step = 0; step < fiveLevelRubric.criteria.length; step++) {
    const activeIdx = resolveActiveSwipeCriterionIndex(
      fiveLevelRubric.criteria,
      sheet
    );
    assert.equal(activeIdx, step);

    const crit = fiveLevelRubric.criteria[activeIdx!];
    const mapping = resolveSwipeDirectionMapping(crit);
    const chosenDir = directions[step % directions.length];
    const target = mapping[chosenDir];

    sheet = applyScoreSheetEdit(sheet, {
      type: 'level',
      criterionId: crit.id,
      points: target.levelPoints,
    });
  }

  assert.equal(
    resolveActiveSwipeCriterionIndex(fiveLevelRubric.criteria, sheet),
    null
  );

  const progress = getSwipeDeckProgress(fiveLevelRubric, sheet);
  assert.equal(progress.isComplete, true);
  assert.equal(progress.completedCount, fiveLevelRubric.criteria.length);
  assert.equal(progress.segments[0].state, 'right');
  assert.equal(progress.segments[1].state, 'up');
  assert.equal(progress.segments[2].state, 'left');
  assert.ok(
    progress.displayScoreOutOf100 > 0 && progress.displayScoreOutOf100 < 100
  );
});

test('Swipe mode: clearing last criterion restores it immediately to the top of the deck', () => {
  const crit0 = fiveLevelRubric.criteria[0];
  const crit1 = fiveLevelRubric.criteria[1];
  let sheet: CriterionScoreSheet = {};

  sheet = applyScoreSheetEdit(sheet, {
    type: 'level',
    criterionId: crit0.id,
    points: 4,
  });
  sheet = applyScoreSheetEdit(sheet, {
    type: 'level',
    criterionId: crit1.id,
    points: 2,
  });

  assert.equal(
    resolveActiveSwipeCriterionIndex(fiveLevelRubric.criteria, sheet),
    2
  );

  // Undo crit1
  sheet = applyScoreSheetEdit(sheet, { type: 'clear', criterionId: crit1.id });
  assert.equal(
    resolveActiveSwipeCriterionIndex(fiveLevelRubric.criteria, sheet),
    1
  );
});

test('Swipe mode: preference persists safely in localStorage and defaults to false', () => {
  __clearSwipeGradingEnabledForTests();
  assert.equal(loadSwipeGradingEnabled(), false);

  assert.equal(saveSwipeGradingEnabled(true), true);
  assert.equal(loadSwipeGradingEnabled(), true);

  assert.equal(saveSwipeGradingEnabled(false), false);
  assert.equal(loadSwipeGradingEnabled(), false);

  assert.equal(sanitizeSwipeGradingEnabled('true'), true);
  assert.equal(sanitizeSwipeGradingEnabled(true), true);
  assert.equal(sanitizeSwipeGradingEnabled('invalid'), false);
  assert.equal(sanitizeSwipeGradingEnabled(null), false);

  __clearSwipeGradingEnabledForTests();
});
