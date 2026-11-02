import test from 'node:test';
import assert from 'node:assert/strict';
import { LITERARY_BOOK_PRESENTATION_RUBRIC, INFORMATIVE_BOOK_PRESENTATION_RUBRIC } from '../../data/bookPresentationRubric.ts';
import { SPEAKING_EXAM_RUBRIC } from '../../data/speakingExamRubric.ts';
import { calculateWeightedScore, getWeightedDualReportCriterion } from '../rubricLogic.ts';
import type { Rubric } from '../../types.ts';

for (const rubric of [LITERARY_BOOK_PRESENTATION_RUBRIC, INFORMATIVE_BOOK_PRESENTATION_RUBRIC]) {
  test(`${rubric.title}: konuşma ölçütleri bağımsız sınavla aynı puanlarda`, () => {
    assert.equal(rubric.version, 8);
    for (let i = 0; i < SPEAKING_EXAM_RUBRIC.criteria.length; i++) {
      const shared = rubric.criteria[i + 4];
      const separate = SPEAKING_EXAM_RUBRIC.criteria[i];
      assert.equal(shared.title, separate.title);
      assert.equal(shared.maxPoints, separate.maxPoints);
      assert.equal(shared.weight, separate.weight);
      assert.deepEqual(shared.levels, separate.levels);
      assert.equal(getWeightedDualReportCriterion(rubric, i + 4, 'speaking', {})?.maximum, separate.maxPoints);
    }
    assert.equal(getWeightedDualReportCriterion(rubric, 0, 'speaking', {}), null);
    assert.equal(rubric.criteria.reduce((sum, _, i) => sum + (getWeightedDualReportCriterion(rubric, i, 'speaking', {})?.maximum ?? 0), 0), 100);
    assert.equal(rubric.criteria.reduce((sum, _, i) => sum + (getWeightedDualReportCriterion(rubric, i, 'book', {})?.maximum ?? 0), 0), 100);
  });

  test(`${rubric.title}: tam, kısmen ve hassas puanlamada konuşma eşitliği`, () => {
    for (const raw of [
      [20, 20, 20, 20, 10, 10],
      [10, 10, 10, 10, 5, 5],
      [17, 16, 14, 15, 7, 8],
      [0, 20, 0, 20, 0, 10],
    ]) {
      const combined = Object.fromEntries(rubric.criteria.slice(4).map((c, i) => [c.id, raw[i]]));
      const separate = Object.fromEntries(SPEAKING_EXAM_RUBRIC.criteria.map((c, i) => [c.id, raw[i]]));
      const combinedScore = calculateWeightedScore(rubric, {}, combined).dualResult!;
      const separateScore = calculateWeightedScore(SPEAKING_EXAM_RUBRIC, {}, separate);
      assert.equal(combinedScore.finalSpeakingScoreOutOf100, separateScore.finalScoreOutOf100);
      assert.equal(combinedScore.finalBookPresentationScoreOutOf100, null);
      assert.equal(combinedScore.completedSpeakingCount, 6);
      assert.equal(combinedScore.totalSpeakingCount, 6);
    }
    const halfCombined = Object.fromEntries(rubric.criteria.slice(4).map(c => [c.id, 1]));
    const halfSeparate = Object.fromEntries(SPEAKING_EXAM_RUBRIC.criteria.map(c => [c.id, 1]));
    assert.equal(calculateWeightedScore(rubric, halfCombined).dualResult!.finalSpeakingScoreOutOf100,
      calculateWeightedScore(SPEAKING_EXAM_RUBRIC, halfSeparate).finalScoreOutOf100);
  });

  test(`${rubric.title}: ham 20 puan, konuşma 20 ve kitap 10 puan olarak açıklanır`, () => {
    const index = 4;
    const criterion = rubric.criteria[index];
    assert.equal(criterion.maxPoints, 20);
    assert.deepEqual(getWeightedDualReportCriterion(rubric, index, 'speaking', { [criterion.id]: 2 }), { maximum: 20, earned: 20 });
    assert.deepEqual(getWeightedDualReportCriterion(rubric, index, 'book', { [criterion.id]: 2 }), { maximum: 10, earned: 10 });
    assert.deepEqual(getWeightedDualReportCriterion(rubric, index, 'speaking', { [criterion.id]: 1 }), { maximum: 20, earned: 10 });
    assert.deepEqual(getWeightedDualReportCriterion(rubric, index, 'book', { [criterion.id]: 1 }), { maximum: 10, earned: 5 });
    assert.deepEqual(getWeightedDualReportCriterion(rubric, index, 'speaking', {}, { [criterion.id]: 10 }), { maximum: 20, earned: 10 });
    assert.deepEqual(getWeightedDualReportCriterion(rubric, index, 'speaking', {}), { maximum: 20, earned: null });
  });
  test(`${rubric.title}: tarihî v7 konuşma puanlaması korunur`, () => {
    const v7: Rubric = { ...rubric, version: 7 };
    const c = v7.criteria[4];
    assert.deepEqual(getWeightedDualReportCriterion(v7, 4, 'speaking', { [c.id]: 2 }), { maximum: 15, earned: 15 });
    assert.equal(getWeightedDualReportCriterion(v7, 0, 'speaking', {})?.maximum, 10);
    const pts = Object.fromEntries(v7.criteria.slice(4).map(item => [item.id, 2]));
    assert.equal(calculateWeightedScore(v7, pts).dualResult?.finalSpeakingScoreOutOf100, null);
  });
}
