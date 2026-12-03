import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import {
  countRead,
  recommendedSession,
  reflectionKey,
  sessionDate,
  studyRoute,
  studySelection,
  studyWeeks,
} from './study-plan.ts';

test('keeps uniquely mapped objectives and the 15-session structure', () => {
  const sessions = studyWeeks.flatMap((week) => [...week.sessions]);
  const objectives = sessions.flatMap((item) => [...item.objectives]);
  assert.equal(sessions.length, 15);
  assert.equal(new Set(objectives).size, 27);
  assert.equal(objectives.length, 27);
  const curriculum = JSON.parse(
    readFileSync(new URL('../objectives.json', import.meta.url), 'utf8'),
  ) as readonly (readonly string[])[];
  assert.deepEqual([...objectives].sort(), curriculum.map(([id]) => id).sort());
  assert.equal(countRead(['C1', 'C2'], { C1: true, C3: true }), 1);
});

test('picks the next unread session, but honours explicit session and week links', () => {
  const partial = { C1: true, C2: true };
  assert.deepEqual(recommendedSession(partial), { week: 0, session: 1 });
  assert.deepEqual(studySelection('path/2', partial), { week: 1, session: 0 });
  assert.deepEqual(studySelection('path/2/5', partial), { week: 1, session: 4 });
  assert.deepEqual(studySelection('path/2/0', partial), { week: 0, session: 1 });
});

test('final mock exam is reachable when the lesson plan is read', () => {
  const read = Object.fromEntries(
    studyWeeks.flatMap((week) =>
      week.sessions.flatMap((item) => item.objectives.map((id) => [id, true])),
    ),
  );
  assert.deepEqual(recommendedSession(read), { week: 2, session: 4 });
});

test('dates cross week and month boundaries without applying the local offset', () => {
  assert.equal(sessionDate('2026-10-24', { week: 1, session: 2 }), 'Mon 2 Nov');
  assert.equal(sessionDate('2026-02-30', { week: 0, session: 0 }), undefined);
  assert.equal(sessionDate('', { week: 0, session: 0 }), undefined);
});

test('preserves the original reflection keys and shareable session routes', () => {
  const selected = { week: 2, session: 4 };
  assert.equal(reflectionKey(selected), '2-4');
  assert.deepEqual(studySelection(studyRoute(selected), {}), selected);
});
