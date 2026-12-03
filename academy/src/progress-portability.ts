import { isColorMode, isPalette, validateAnswer } from './domain.ts';
import type { ColorMode, PaletteId, Question } from './model.ts';

/** Files larger than two MiB are not read or parsed by the portability flow. */
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
const format = 'ai200-academy-progress';
const version = 2;
const maxPracticeElapsedMs = 7 * 86_400_000;
const errorText = 'This is not a compatible Academy progress backup.';
const sizeText = 'The progress backup exceeds the 2 MiB limit.';
const unsafeKeys = new Set(['__proto__', 'constructor', 'prototype']);
const encoder = new TextEncoder();
const objectiveId = /^(?:C[1-7]|D(?:[1-9]|1[0-2])|I[1-4]|S[1-4])$/;

type QuestionCatalog = Readonly<Record<string, Question>>;
type AssessmentType = 'diagnostic' | 'learning' | 'exam';
type AttemptKind = AssessmentType | 'practice';
type Confidence = 1 | 2 | 3;
type ObjectRecord = Record<string, unknown>;

interface Answer {
  v: number[];
  conf: Confidence;
}

interface ResultRow extends Answer {
  id: string;
  ok: boolean;
}

interface Attempt extends ResultRow {
  hints: number;
  kind: AttemptKind;
  at: number;
  elapsedMs?: number;
}

interface Result {
  type: AssessmentType;
  label: string;
  unseen: boolean;
  rows: ResultRow[];
  correct: number;
  total: number;
  at: number;
}

interface Session {
  type: AssessmentType;
  ids: string[];
  i: number;
  answers: Record<string, Answer>;
  marks: Record<string, boolean>;
  orders: Record<string, number[]>;
  started: number;
  end: number | null;
  unseen: boolean;
  label: string;
}

interface Review {
  stage: number;
  due: number;
}

interface PracticeSettings {
  objective: string;
  difficulty: string;
  history: 'all' | 'unseen' | 'seen' | 'incorrect' | 'bookmarked';
}

/** Runtime-compatible v1 state, kept separate from the versioned export envelope. */
export interface PortableProgressState {
  version: 1;
  attempts: Attempt[];
  results: Result[];
  read: Record<string, number>;
  labs: Record<string, 'verified'>;
  drafts: Record<string, string>;
  checks: Record<string, boolean>;
  reflections: Record<string, string>;
  reviews: Record<string, Review>;
  start: string;
  theme: ColorMode | '';
  palette: PaletteId;
  session: Session | null;
  bookmarks?: Record<string, true>;
  practiceSettings?: PracticeSettings;
}

/** Read-only facts the caller can show before asking to replace existing progress. */
export interface ProgressBackupSummary {
  attempts: number;
  lessons: number;
  labs: number;
  drafts: number;
  reviews: number;
  results: number;
  hasSession: boolean;
  lastActivity: number | null;
}

function fail(): never {
  throw Error(errorText);
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : fail();
}

function object(value: unknown): ObjectRecord {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  )
    return fail();
  return Object.fromEntries(Object.entries(value));
}

function keys(value: ObjectRecord, required: readonly string[], optional: readonly string[] = []) {
  if (
    required.some((key) => !Object.hasOwn(value, key)) ||
    Object.keys(value).some((key) => !required.includes(key) && !optional.includes(key))
  )
    return fail();
}

function bool(value: unknown): boolean {
  return typeof value === 'boolean' ? value : fail();
}

function integer(value: unknown, min: number, max: number): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
    ? value
    : fail();
}

function stamp(value: unknown): number {
  return integer(value, 0, 8_640_000_000_000_000);
}

function string(value: unknown): string {
  return typeof value === 'string' ? value : fail();
}

function short(value: unknown, max = 160): string {
  const result = string(value);
  return result.length <= max ? result : fail();
}

function assertSafeTree(value: unknown, depth = 0): void {
  if (depth > 12) return fail();
  if (Array.isArray(value)) {
    for (const item of value) assertSafeTree(item, depth + 1);
  } else if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (unsafeKeys.has(key)) return fail();
      assertSafeTree(item, depth + 1);
    }
  }
}

function dict<T>(
  value: unknown,
  parse: (value: unknown, key: string) => T,
  validKey = (key: string) => key.length > 0 && key.length <= 160,
): Record<string, T> {
  const entries = Object.entries(object(value));
  return Object.fromEntries(
    entries.map(([key, item]) => [validKey(key) ? key : fail(), parse(item, key)]),
  );
}

function question(id: unknown, questions: QuestionCatalog): Question {
  const key = string(id);
  const known = Object.hasOwn(questions, key) ? questions[key] : undefined;
  return known?.id === key ? known : fail();
}

function assessmentType(value: unknown): AssessmentType {
  return value === 'diagnostic' || value === 'learning' || value === 'exam' ? value : fail();
}

function choices(raw: unknown, q: Question, allowUnanswered: boolean): number[] {
  const values = list(raw);
  if (!values.length && allowUnanswered) return [];
  const indexed = values.map((value) => integer(value, 0, q.options.length - 1));
  return validateAnswer(q, indexed) ?? fail();
}

function answer(value: ObjectRecord, q: Question, allowUnanswered: boolean): Answer {
  const conf = value.conf;
  return {
    v: choices(value.v, q, allowUnanswered),
    conf: conf === 1 || conf === 2 || conf === 3 ? conf : fail(),
  };
}

function resultRow(value: unknown, questions: QuestionCatalog): ResultRow {
  const row = object(value);
  keys(row, ['id', 'v', 'conf', 'ok']);
  const q = question(row.id, questions);
  const { v, conf } = answer(row, q, true);
  const ok = bool(row.ok);
  if (ok && v.length === 0) return fail();
  // Retain the historically reported outcome rather than rescoring an edited question.
  return { id: q.id, v, conf, ok };
}

function attempt(value: unknown, questions: QuestionCatalog): Attempt {
  const row = object(value);
  keys(row, ['id', 'v', 'conf', 'hints', 'ok', 'kind', 'at'], ['elapsedMs']);
  const kind = row.kind === 'practice' ? row.kind : assessmentType(row.kind);
  const q = question(row.id, questions);
  const parsed = answer(row, q, kind !== 'practice');
  const ok = bool(row.ok);
  if (ok && parsed.v.length === 0) return fail();
  return {
    id: q.id,
    ...parsed,
    hints: integer(row.hints, 0, Number.MAX_SAFE_INTEGER),
    ok,
    kind,
    at: stamp(row.at),
    ...(Object.hasOwn(row, 'elapsedMs')
      ? { elapsedMs: integer(row.elapsedMs, 0, maxPracticeElapsedMs) }
      : {}),
  };
}

function assessmentResult(value: unknown, questions: QuestionCatalog): Result {
  const row = object(value);
  keys(row, ['type', 'label', 'unseen', 'rows', 'correct', 'total', 'at']);
  const rows = list(row.rows).map((item) => resultRow(item, questions));
  if (!rows.length || new Set(rows.map((item) => item.id)).size !== rows.length) return fail();
  const correct = rows.filter((item) => item.ok).length;
  if (rows.length !== row.total || correct !== row.correct) return fail();
  return {
    type: assessmentType(row.type),
    label: short(row.label, 320),
    unseen: bool(row.unseen),
    rows,
    correct,
    total: rows.length,
    at: stamp(row.at),
  };
}

function session(value: unknown, questions: QuestionCatalog): Session | null {
  if (value === null) return null;
  const row = object(value);
  keys(row, [
    'type',
    'ids',
    'i',
    'answers',
    'marks',
    'orders',
    'started',
    'end',
    'unseen',
    'label',
  ]);
  const ids = list(row.ids).map((id) => question(id, questions).id);
  const member = new Set(ids);
  if (!ids.length || member.size !== ids.length) return fail();
  const inSession = (id: string) => member.has(id);
  const answers = dict(
    row.answers,
    (item, id) => {
      const row = object(item);
      keys(row, ['v', 'conf']);
      return answer(row, question(id, questions), false);
    },
    inSession,
  );
  const marks = dict(row.marks, bool, inSession);
  const orders = dict(
    row.orders,
    (item, id) => {
      const n = question(id, questions).options.length;
      const order = list(item).map((value) => integer(value, 0, n - 1));
      return order.length === n && new Set(order).size === n ? order : fail();
    },
    inSession,
  );
  const type = assessmentType(row.type);
  const started = stamp(row.started);
  const end = row.end === null ? null : stamp(row.end);
  if (
    Object.keys(orders).length !== ids.length ||
    (type === 'exam' && (end === null || end <= started)) ||
    (type !== 'exam' && end !== null)
  )
    return fail();
  return {
    type,
    ids,
    i: integer(row.i, 0, ids.length - 1),
    answers,
    marks,
    orders,
    started,
    end,
    unseen: bool(row.unseen),
    label: short(row.label, 320),
  };
}

function review(value: unknown): Review {
  const row = object(value);
  keys(row, ['stage', 'due']);
  return { stage: integer(row.stage, 0, 3), due: stamp(row.due) };
}

function startDate(value: unknown): string {
  const result = string(value);
  if (result === '') return result;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) return fail();
  const date = new Date(result + 'T00:00:00.000Z');
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === result
    ? result
    : fail();
}

function practiceSettings(value: unknown): PracticeSettings {
  const row = object(value);
  keys(row, ['objective', 'difficulty', 'history']);
  const objective = string(row.objective);
  const difficulty = string(row.difficulty);
  const history = row.history;
  if (objective !== '' && !/^[CDIS]$/.test(objective) && !objectiveId.test(objective))
    return fail();
  if (!['', 'Foundation', 'Applied', 'Advanced', 'Expert'].includes(difficulty)) return fail();
  if (
    history !== 'all' &&
    history !== 'unseen' &&
    history !== 'seen' &&
    history !== 'incorrect' &&
    history !== 'bookmarked'
  )
    return fail();
  return { objective, difficulty, history };
}

function progress(
  value: unknown,
  questions: QuestionCatalog,
  legacy: boolean,
): PortableProgressState {
  const row = object(value);
  const baseline = [
    'read',
    'labs',
    'drafts',
    'checks',
    'reflections',
    'reviews',
    'start',
    'theme',
    'palette',
    'session',
  ] as const;
  const core = ['version', 'attempts', 'results'];
  const extensions = ['bookmarks', 'practiceSettings'];
  keys(
    row,
    legacy ? core : [...core, ...baseline],
    legacy ? [...baseline, ...extensions] : extensions,
  );
  if (row.version !== 1) return fail();
  const or = (key: (typeof baseline)[number], fallback: unknown) =>
    Object.hasOwn(row, key) ? row[key] : fallback;
  const theme = string(or('theme', ''));
  const palette = string(or('palette', 'indigo'));
  return {
    version: 1,
    attempts: list(row.attempts).map((item) => attempt(item, questions)),
    results: list(row.results).map((item) => assessmentResult(item, questions)),
    read: dict(or('read', {}), stamp, (id) => objectiveId.test(id)),
    labs: dict(or('labs', {}), (status) => (status === 'verified' ? status : fail())),
    drafts: dict(or('drafts', {}), string),
    checks: dict(or('checks', {}), bool),
    reflections: dict(or('reflections', {}), string),
    reviews: dict(or('reviews', {}), review, (id) => objectiveId.test(id)),
    start: startDate(or('start', '')),
    theme: theme === '' || isColorMode(theme) ? theme : fail(),
    palette: isPalette(palette) ? palette : fail(),
    session: session(or('session', null), questions),
    ...(Object.hasOwn(row, 'bookmarks')
      ? {
          bookmarks: dict(
            row.bookmarks,
            (marked) => (marked === true ? marked : fail()),
            (id) => question(id, questions).id === id,
          ),
        }
      : {}),
    ...(Object.hasOwn(row, 'practiceSettings')
      ? { practiceSettings: practiceSettings(row.practiceSettings) }
      : {}),
  };
}

/** Summarize evidence timestamps, excluding future review deadlines and schedule preferences. */
export function summarizeProgress(state: PortableProgressState): ProgressBackupSummary {
  let lastActivity: number | null = null;
  function observe(at: number) {
    if (lastActivity === null || at > lastActivity) lastActivity = at;
  }
  for (const row of state.attempts) observe(row.at);
  for (const row of state.results) observe(row.at);
  for (const at of Object.values(state.read)) observe(at);
  if (state.session) observe(state.session.started);
  return {
    attempts: state.attempts.length,
    lessons: Object.keys(state.read).length,
    labs: Object.keys(state.labs).length,
    drafts: Object.keys(state.drafts).length,
    reviews: Object.keys(state.reviews).length,
    results: state.results.length,
    hasSession: state.session !== null,
    lastActivity,
  };
}

function guardLength(text: string): void {
  if (text.length > MAX_BACKUP_BYTES || encoder.encode(text).byteLength > MAX_BACKUP_BYTES)
    throw Error(sizeText);
}

/** Build the current, portable envelope without accessing storage or mutating state. */
export function createProgressBackup(state: unknown, now = new Date()): string {
  const text = JSON.stringify({ format, version, exportedAt: now.toISOString(), state });
  guardLength(text);
  return text;
}

/** Inspect an untrusted export without side effects. Let the caller confirm before replacement. */
export function inspectProgressBackup(text: string, questions: QuestionCatalog) {
  guardLength(text);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail();
  }
  assertSafeTree(raw);
  const input = object(raw);
  if (input.format === format) {
    keys(input, ['format', 'version', 'exportedAt', 'state']);
    if (input.version !== version) return fail();
    const exportedAt = string(input.exportedAt);
    const date = new Date(exportedAt);
    if (Number.isNaN(date.valueOf()) || date.toISOString() !== exportedAt) return fail();
    const state = progress(input.state, questions, false);
    return { state, summary: summarizeProgress(state), format: 'current' as const };
  }
  const state = progress(input, questions, true);
  return { state, summary: summarizeProgress(state), format: 'legacy' as const };
}

declare global {
  interface Window {
    AcademyPortability: {
      MAX_BACKUP_BYTES: typeof MAX_BACKUP_BYTES;
      createProgressBackup: typeof createProgressBackup;
      inspectProgressBackup: typeof inspectProgressBackup;
      summarizeProgress: typeof summarizeProgress;
    };
  }
}

if (typeof window !== 'undefined') {
  window.AcademyPortability = {
    MAX_BACKUP_BYTES,
    createProgressBackup,
    inspectProgressBackup,
    summarizeProgress,
  };
}
