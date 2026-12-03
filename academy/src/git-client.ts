/** Same-origin, loopback-only transport for the optional practice checkout. */
export interface GitStatus {
  readonly enabled: boolean;
  readonly branch: string | null;
  readonly head: string | null;
  readonly files: readonly string[];
  readonly canWrite: boolean;
  readonly indexClean: boolean;
}
export interface EditorFile {
  readonly path: string;
  readonly content: string;
  readonly revision: string;
}
export interface ReviewDiff {
  readonly path: string;
  readonly revision: string;
  readonly diff: string;
}
export interface GitMutation {
  readonly head: string;
  readonly branch: string;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function object(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw Error('invalid_response');
  return value;
}
function string(v: unknown) {
  if (typeof v !== 'string') throw Error('invalid_response');
  return v;
}
function nullable(v: unknown) {
  return v === null ? null : string(v);
}
function bool(v: unknown) {
  if (typeof v !== 'boolean') throw Error('invalid_response');
  return v;
}
export function localGitSurface(host: string) {
  return host === '127.0.0.1' || host === 'localhost' || host === '[::1]';
}
async function request(
  path: string,
  signal: AbortSignal,
  method = 'GET',
  body?: unknown,
): Promise<Record<string, unknown>> {
  if (!localGitSurface(location.hostname)) throw Error('local_only');
  const r = await fetch('/api/git/' + path, {
    method,
    signal,
    redirect: 'error',
    cache: 'no-store',
    credentials: 'same-origin',
    headers: {
      'X-Academy-Client': '1',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = object(await r.json());
  if (!r.ok) throw Error(typeof data.error === 'string' ? data.error : 'git_unavailable');
  return data;
}
export async function inspect(signal: AbortSignal): Promise<GitStatus> {
  const v = await request('status', signal);
  if (!Array.isArray(v.files)) throw Error('invalid_response');
  return {
    enabled: bool(v.enabled),
    branch: nullable(v.branch),
    head: nullable(v.head),
    files: v.files.map((x: unknown) => string(x)),
    canWrite: bool(v.canWrite),
    indexClean: bool(v.indexClean),
  };
}
function readEditorFile(v: Record<string, unknown>): EditorFile {
  return { path: string(v.path), content: string(v.content), revision: string(v.revision) };
}
export async function openFile(path: string, signal: AbortSignal) {
  return readEditorFile(await request('file?' + new URLSearchParams({ path }), signal));
}
export async function saveFile(file: EditorFile, signal: AbortSignal) {
  return readEditorFile(await request('file', signal, 'PUT', file));
}
export async function showDiff(path: string, signal: AbortSignal): Promise<ReviewDiff> {
  const v = await request('diff?' + new URLSearchParams({ path }), signal);
  return { path: string(v.path), revision: string(v.revision), diff: string(v.diff) };
}
function readMutation(v: Record<string, unknown>): GitMutation {
  return { head: string(v.head), branch: string(v.branch) };
}
export async function commitFile(diff: ReviewDiff, message: string, signal: AbortSignal) {
  return readMutation(
    await request('commit', signal, 'POST', { path: diff.path, revision: diff.revision, message }),
  );
}
export async function pushHead(head: string, signal: AbortSignal) {
  return readMutation(await request('push', signal, 'POST', { head }));
}
