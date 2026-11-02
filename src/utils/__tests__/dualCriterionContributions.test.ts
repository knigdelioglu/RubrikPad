import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LITERARY_BOOK_PRESENTATION_RUBRIC,
  INFORMATIVE_BOOK_PRESENTATION_RUBRIC,
} from '../../data/bookPresentationRubric.ts';
import { getWeightedDualReportCriterion } from '../rubricLogic.ts';

for (const rubric of [LITERARY_BOOK_PRESENTATION_RUBRIC, INFORMATIVE_BOOK_PRESENTATION_RUBRIC]) {
  test(`${rubric.title}: ham puan ile rapor katkıları ayrışır`, () => {
    const index = 4;
    const criterion = rubric.criteria[index];
    assert.equal(criterion.maxPoints, 20); // Teacher selects on a 0-20 raw scale
    assert.deepEqual(
      getWeightedDualReportCriterion(rubric, index, 'speaking', { [criterion.id]: 2 }),
      { maximum: 15, earned: 15 }
    );
    assert.deepEqual(
      getWeightedDualReportCriterion(rubric, index, 'book', { [criterion.id]: 2 }),
      { maximum: 10, earned: 10 }
    );
    assert.deepEqual(
      getWeightedDualReportCriterion(rubric, index, 'speaking', { [criterion.id]: 1 }),
      { maximum: 15, earned: 8 }
    );
    assert.deepEqual(
      getWeightedDualReportCriterion(rubric, index, 'book', { [criterion.id]: 1 }),
      { maximum: 10, earned: 5 }
    );
    assert.deepEqual(
      getWeightedDualReportCriterion(rubric, index, 'speaking', {}, { [criterion.id]: 10 }),
      { maximum: 15, earned: 8 }
    );
    assert.deepEqual(
      getWeightedDualReportCriterion(rubric, index, 'speaking', {}),
      { maximum: 15, earned: null }
    );
    const maximumTotal = (report: 'book' | 'speaking') =>
      rubric.criteria.reduce((sum, _, idx) =>
        sum + (getWeightedDualReportCriterion(rubric, idx, report, {})?.maximum ?? 0), 0);
    assert.equal(maximumTotal('speaking'), 100);
    assert.equal(maximumTotal('book'), 100);
  });
}
