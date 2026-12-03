import { deepEqual, equal, throws } from 'node:assert/strict';
import { test } from 'node:test';
import type { Question } from './model.ts';
import {
  createProgressBackup,
  inspectProgressBackup,
  MAX_BACKUP_BYTES,
} from './progress-portability.ts';

const now = new Date('2026-12-03T22:30:00Z');
const questions: Record<string, Question> = {
  one: { id: 'one', options: ['A', 'B', 'C'], correct: [1] },
  many: { id: 'many', options: ['A', 'B', 'C'], correct: [0, 2] },
  order: { id: 'order', options: ['A', 'B', 'C'], correct: [2, 0, 1], format: 'ordering' },
  match: { id: 'match', options: ['A', 'B'], correct: [1, 0], format: 'matching' },
};

function fixture() {
  return {
    version: 1,
    attempts: [
      { id: 'one', v: [1], conf: 3, hints: 0, ok: true, kind: 'practice', at: 9, elapsedMs: 1200 },
      { id: 'many', v: [0], conf: 1, hints: 2, ok: false, kind: 'practice', at: 9 },
      { id: 'order', v: [], conf: 1, hints: 0, ok: false, kind: 'exam', at: 22 },
    ],
    results: [
      {
        type: 'exam',
        label: 'Proefexamen 3',
        unseen: false,
        rows: [
          { id: 'many', v: [0, 2], conf: 2, ok: true },
          { id: 'order', v: [], conf: 1, ok: false },
        ],
        correct: 1,
        total: 2,
        at: 33,
      },
    ],
    read: { C1: 5, S3: 27 },
    labs: { lab1: 'verified' },
    drafts: { 'workbench:EX-01': 'Working note', 'err-one': 'Check role scope' },
    checks: { checklist1: true },
    reflections: { '1-1': 'Reflectie' },
    reviews: { C1: { stage: 1, due: 9999 } },
    start: '2026-12-07',
    theme: 'dark',
    palette: 'sage',
    session: {
      type: 'learning',
      ids: ['one', 'order', 'match'],
      i: 2,
      answers: { one: { v: [1], conf: 3 }, order: { v: [2, 0, 1], conf: 2 } },
      marks: { one: true, order: false },
      orders: { one: [2, 1, 0], order: [0, 2, 1], match: [1, 0] },
      started: 42,
      end: null,
      unseen: true,
      label: 'Practice',
    },
    bookmarks: { many: true },
    practiceSettings: { objective: 'D', difficulty: 'Applied', history: 'bookmarked' },
  };
}

function check(state: object) {
  return inspectProgressBackup(JSON.stringify(state), questions);
}

test('round-trips the versioned format while preserving choices, bookmarks, preferences and notes', () => {
  const state = fixture();
  const encoded = createProgressBackup(state, now);
  const envelope = JSON.parse(encoded);
  equal(envelope.format, 'ai200-academy-progress');
  equal(envelope.version, 2);
  equal(envelope.exportedAt, now.toISOString());
  const imported = inspectProgressBackup(encoded, questions);
  equal(imported.format, 'current');
  deepEqual(imported.state, state);
  deepEqual(imported.summary, {
    attempts: 3,
    lessons: 2,
    labs: 1,
    drafts: 2,
    reviews: 1,
    results: 1,
    hasSession: true,
    lastActivity: 42,
  });
});

test('migrates a sparse legacy export without changing its original evidence', () => {
  const { attempts, results, session } = fixture();
  const legacy = { version: 1, attempts, results, session };
  const migrated = check(legacy);
  equal(migrated.format, 'legacy');
  deepEqual(migrated.state.attempts, attempts);
  deepEqual(migrated.state.results, results);
  deepEqual(migrated.state.session, session);
  deepEqual(migrated.state.reflections, {});
  equal(migrated.state.palette, 'indigo');
  equal(migrated.state.theme, '');
  deepEqual(
    inspectProgressBackup(createProgressBackup(migrated.state, now), questions).state,
    migrated.state,
  );
});

test('handles empty progress without inferring an activity timestamp from metadata', () => {
  const imported = check({
    version: 1,
    attempts: [],
    results: [],
    reviews: { C1: { stage: 0, due: 9999 } },
  });
  equal(imported.summary.lastActivity, null);
  equal(imported.summary.hasSession, false);
  equal(imported.summary.reviews, 1);
});

test('rejects invalid current envelope, unknown versions and malformed JSON', () => {
  for (const raw of [
    'not JSON',
    'null',
    '[]',
    JSON.stringify({ ...fixture(), version: 2 }),
    JSON.stringify({
      format: 'ai200-academy-progress',
      version: 3,
      exportedAt: now.toISOString(),
      state: fixture(),
    }),
    JSON.stringify({
      format: 'some-other-app',
      version: 1,
      exportedAt: now.toISOString(),
      state: fixture(),
    }),
    JSON.stringify({
      format: 'ai200-academy-progress',
      version: 2,
      exportedAt: '2026-02-31',
      state: fixture(),
    }),
    JSON.stringify({
      format: 'ai200-academy-progress',
      version: 2,
      exportedAt: now.toISOString(),
      state: { version: 1, attempts: [], results: [] },
    }),
  ]) {
    throws(() => inspectProgressBackup(raw, questions), /not a compatible Academy progress backup/);
  }
});

test('limits UTF-8 bytes before parsing, including multibyte content', () => {
  const base = '{"version":1,"attempts":[],"results":[],"drafts":{"note":""}}';
  const exactly = base.replace('""', '"' + 'x'.repeat(MAX_BACKUP_BYTES - base.length) + '"');
  equal(exactly.length, MAX_BACKUP_BYTES);
  equal(inspectProgressBackup(exactly, questions).summary.drafts, 1);
  throws(() => inspectProgressBackup(exactly + ' ', questions), /2 MiB limit/);
  const multibyte = base.replace('""', '"' + 'é'.repeat(MAX_BACKUP_BYTES / 2) + '"');
  throws(() => inspectProgressBackup(multibyte, questions), /2 MiB limit/);
  throws(
    () => createProgressBackup({ drafts: { note: '🙂'.repeat(MAX_BACKUP_BYTES / 4) } }),
    /2 MiB limit/,
  );
});

test('validates question existence and choice cardinality or range by actual question', () => {
  const state = fixture();
  const valid = state.attempts[0]!;
  for (const invalid of [
    { ...valid, id: 'unknown' },
    { ...valid, id: 'toString' },
    { ...valid, v: ['1'] },
    { ...valid, v: [-1] },
    { ...valid, v: [3] },
    { ...valid, v: [1.1] },
    { ...valid, v: [0, 1] },
    { ...valid, v: [] },
    { ...valid, id: 'many', v: [2, 2] },
    { ...valid, id: 'match', v: [1] },
    { ...valid, id: 'order', v: [0, 2] },
    { ...valid, elapsedMs: -1 },
    { ...valid, elapsedMs: 7 * 86_400_000 + 1 },
  ]) {
    throws(() => check({ ...state, attempts: [invalid] }), /not a compatible/);
  }
});

test('rejects inconsistent results and malformed or incomplete active session structures', () => {
  const state = fixture();
  const session = state.session;
  const result = state.results[0]!;
  for (const bad of [
    { ...session, ids: ['one', 'one'] },
    { ...session, ids: [] },
    { ...session, i: 3 },
    { ...session, orders: { ...session.orders, match: [1, 1] } },
    { ...session, orders: { one: [2, 1, 0] } },
    { ...session, orders: { ...session.orders, many: [0, 1, 2] } },
    { ...session, answers: { many: { v: [1], conf: 2 } } },
    { ...session, answers: { one: { v: [1], conf: 'strong' } } },
    { ...session, answers: { one: { v: [], conf: 1 } } },
    { ...session, marks: { match: 'true' } },
    { ...session, type: 'exam' },
    { ...session, type: 'exam', end: session.started },
    { ...session, type: 'practice' },
    { ...session, end: session.started + 400 },
  ])
    throws(() => check({ ...state, session: bad }), /not a compatible/);
  for (const bad of [
    { ...result, correct: 2 },
    { ...result, total: 1 },
    { ...result, rows: [result.rows[0], result.rows[0]], correct: 2 },
  ])
    throws(() => check({ ...state, results: [bad] }), /not a compatible/);
  equal(
    check({ ...state, session: { ...session, type: 'exam', end: session.started + 400 } }).state
      .session?.type,
    'exam',
  );
});

test('rejects invalid review stages and nested keys that could pollute prototypes', () => {
  for (const reviews of [
    { C1: { stage: -1, due: 40 } },
    { D12: { stage: 4, due: 40 } },
    { S4: { stage: 0, due: 'soon' } },
    { S5: { stage: 0, due: 40 } },
  ])
    throws(() => check({ ...fixture(), reviews }), /not a compatible/);

  for (const key of ['__proto__', 'constructor', 'prototype']) {
    const planted = '{"version":1,"attempts":[],"results":[],"drafts": {"' + key + '":"poison"}}';
    throws(() => inspectProgressBackup(planted, questions), /not a compatible/);
  }
  equal(Object.hasOwn(Object.prototype, 'poison'), false);
  const deep =
    '{"version":1,"attempts":[],"results":[],"drafts":{"a":' +
    '['.repeat(15) +
    '1' +
    ']'.repeat(15) +
    '}}';
  throws(() => inspectProgressBackup(deep, questions), /not a compatible/);
});

test('rejects malformed optional settings without changing the existing progress object', () => {
  const existing = fixture();
  const before = JSON.stringify(existing);
  for (const invalid of [
    { ...existing, bookmarks: { noSuchQuestion: true } },
    { ...existing, bookmarks: { one: false } },
    { ...existing, practiceSettings: { objective: 'D17', difficulty: '', history: 'all' } },
    { ...existing, practiceSettings: { objective: '', difficulty: 'custom', history: 'all' } },
    { ...existing, practiceSettings: { objective: '', difficulty: '', history: 'bad' } },
    { ...existing, start: '2026-02-31' },
  ])
    throws(() => check(invalid), /not a compatible/);
  equal(JSON.stringify(existing), before);
});
