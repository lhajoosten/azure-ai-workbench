import assert from 'node:assert/strict';
import test from 'node:test';
import { practiceElapsed, restorePracticeSettings, selectPractice } from './practice-workflow.ts';

const bank = [
  { id: 'Q1', o: 'C1', stem: 'Image tag', difficulty: 'Foundation' },
  { id: 'Q2', o: 'C2', stem: 'Registry build', difficulty: 'Advanced' },
  { id: 'Q3', o: 'D1', stem: 'Cosmos partition', difficulty: 'Advanced' },
];
const attempts = [
  { id: 'Q1', at: 2, ok: true },
  { id: 'Q1', at: 1, ok: false },
  { id: 'Q2', at: 3, ok: false },
];
const prefs = { objective: 'C', difficulty: '', history: 'all' } as const;

test('combines domain, difficulty and service search', () => {
  const result = selectPractice(
    bank,
    attempts,
    {},
    { ...prefs, difficulty: 'Advanced' },
    'CONTAINERS',
    () => 'Containers',
  );
  assert.deepEqual(
    result.map((q) => q.id),
    ['Q2'],
  );
});

test('uses last attempt and combines review mode with bookmarks', () => {
  assert.deepEqual(
    selectPractice(bank, attempts, {}, { ...prefs, history: 'incorrect' }, '', () => '').map(
      (q) => q.id,
    ),
    ['Q2'],
  );
  assert.deepEqual(
    selectPractice(
      bank,
      attempts,
      { Q1: true },
      { ...prefs, history: 'bookmarked' },
      '',
      () => '',
    ).map((q) => q.id),
    ['Q1'],
  );
  assert.deepEqual(
    selectPractice(
      bank,
      attempts,
      {},
      { ...prefs, objective: '', history: 'unseen' },
      '',
      () => '',
    ).map((q) => q.id),
    ['Q3'],
  );
});

test('restores known filters and drops invalid selections', () => {
  assert.deepEqual(
    restorePracticeSettings({ objective: 'C1', difficulty: 'Expert', history: 'seen' }, ['C1']),
    { objective: 'C1', difficulty: 'Expert', history: 'seen' },
  );
  assert.deepEqual(
    restorePracticeSettings({ objective: 'x', difficulty: 'x', history: 'x' }, ['C1']),
    { objective: '', difficulty: '', history: 'all' },
  );
});

test('elapsed time cannot go negative or become unbounded', () => {
  assert.equal(practiceElapsed(1000, 1700), 700);
  assert.equal(practiceElapsed(2000, 1700), 0);
  assert.equal(practiceElapsed(0, Infinity), 0);
  assert.equal(practiceElapsed(0, 9 * 86400000), 7 * 86400000);
});
