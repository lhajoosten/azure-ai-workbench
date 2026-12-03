import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isColorMode,
  isPalette,
  percentage,
  putChoice,
  scoreAnswer,
  validateAnswer,
} from './domain.ts';
const multiple = { id: 'multi', options: ['a', 'b', 'c'], correct: [0, 2] };
const ordering = { ...multiple, format: 'ordering' as const, correct: [2, 1, 0] };
test('scores compare set vs sequence', () => {
  assert.equal(scoreAnswer(multiple, [2, 0]), true);
  assert.equal(scoreAnswer(ordering, [0, 1, 2]), false);
  assert.equal(scoreAnswer(ordering, [2, 1, 0]), true);
});
test('guard duplicate, out-of-range and sparse choices', () => {
  assert.equal(validateAnswer(multiple, [2, 2]), null);
  assert.equal(validateAnswer(multiple, [-1]), null);
  assert.equal(validateAnswer(ordering, putChoice([], 2, 1)), null);
  assert.deepEqual(validateAnswer(ordering, [2, 1, 0]), [2, 1, 0]);
});
test('palette and display are independent', () => {
  assert.equal(isPalette('moon'), true);
  assert.equal(isPalette('dark'), false);
  assert.equal(isColorMode('dark'), true);
  assert.equal(percentage(0, 0), 0);
  assert.equal(percentage(2, 3), 67);
});
import { decodeSnapshot } from './progress-sync.ts';
test('validates the progress persistence wire boundary', () => {
  assert.deepEqual(decodeSnapshot({ revision: 0, state: null }), { revision: 0, state: null });
  assert.throws(() => decodeSnapshot({ revision: -1, state: {} }));
  assert.throws(() => decodeSnapshot({ revision: 1, state: [] }));
});
