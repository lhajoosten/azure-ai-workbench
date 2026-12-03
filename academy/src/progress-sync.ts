import type { StorageStatus } from './model.ts';
export type ProgressState = Record<string, unknown>;
interface SyncDependencies {
  getState: () => ProgressState;
  acceptState: (state: ProgressState) => void;
  onStatus: (mode: StorageStatus) => void;
}
interface ProgressSnapshot {
  revision: number;
  state: ProgressState | null;
}
/** Reject malformed responses before they can replace the local study record. */
export function decodeSnapshot(value: unknown): ProgressSnapshot {
  if (typeof value !== 'object' || value === null || !('revision' in value) || !('state' in value))
    throw Error('invalid_snapshot');
  const { revision, state } = value;
  if (
    typeof revision !== 'number' ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !(state === null || isRecord(state))
  )
    throw Error('invalid_snapshot');
  return { revision, state };
}
function isRecord(x: unknown): x is ProgressState {
  return x !== null && typeof x === 'object' && !Array.isArray(x);
}
// The private hosted Site intentionally never contacts a local API.
/** Replicate only to an explicitly local same-origin service.
 * Conflicts pause writes until the learner decides which copy should win.
 */
function createAcademySync({ getState, acceptState, onStatus }: SyncDependencies) {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  let mode: StorageStatus = local ? 'checking' : 'browser';
  let revision = 0,
    baseline = '',
    timer = 0,
    inFlight = false;
  let knownRemote: ProgressState | null = null;
  const text = (x: ProgressState) => JSON.stringify(x);
  const substantive = (x: ProgressState) =>
    Boolean(
      x.session ||
      x.start ||
      [x.attempts, x.results].some((v) => Array.isArray(v) && v.length > 0) ||
      [x.read, x.drafts, x.labs, x.reflections, x.checks, x.reviews].some(
        (v) => isRecord(v) && Object.keys(v).length > 0,
      ),
    );
  const canonical = (x: ProgressState | null) => (x == null ? '' : text(x));
  const notify = (next: StorageStatus) => {
    mode = next;
    onStatus(mode);
  };
  const opts = {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: { 'X-Academy-Client': '1' },
  } as const;
  async function serverGet() {
    const res = await fetch('/api/progress', opts);
    if (!res.ok) throw Error('load');
    return decodeSnapshot(await res.json());
  }
  async function init() {
    if (!local) return;
    try {
      const cached = await fetch('/api/health', { cache: 'no-store', credentials: 'same-origin' });
      if (
        !cached.ok ||
        !cached.headers.get('content-type')?.includes('application/json') ||
        (await cached.json()).backend !== 'ai200-fox'
      ) {
        notify('browser');
        return;
      }
      const r = await serverGet();
      revision = r.revision;
      knownRemote = r.state;
      const current = getState();
      if (r.state && substantive(current) && canonical(r.state) !== canonical(current)) {
        notify('conflict');
        return;
      }
      if (r.state) {
        acceptState(r.state);
        baseline = canonical(getState());
      }
      notify('backend');
      schedule();
    } catch {
      notify('offline');
    }
  }
  async function flush() {
    if (mode !== 'backend' || inFlight) return;
    const state = getState(),
      write = text(state);
    if (write === baseline) return;
    inFlight = true;
    try {
      const res = await fetch('/api/progress', {
        ...opts,
        method: 'PUT',
        headers: { ...opts.headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision, state }),
      });
      if (res.status === 409) {
        const r = decodeSnapshot(await res.json());
        revision = r.revision;
        knownRemote = r.state;
        notify('conflict');
        return;
      }
      if (!res.ok) throw Error('write');
      const r = decodeSnapshot(await res.json());
      revision = r.revision;
      baseline = write;
      knownRemote = r.state;
    } catch {
      notify('offline');
    } finally {
      inFlight = false;
      if (mode === 'backend' && baseline !== text(getState())) schedule();
    }
  }
  function schedule() {
    if (mode !== 'backend') return;
    clearTimeout(timer);
    timer = window.setTimeout(flush, 150);
  }
  function resolve(pick: 'remote' | 'local') {
    if (mode !== 'conflict') return;
    if (pick === 'remote' && knownRemote) {
      acceptState(knownRemote);
      baseline = canonical(getState());
      notify('backend');
      return;
    }
    if (pick === 'local') {
      baseline = canonical(knownRemote);
      notify('backend');
      schedule();
    }
  }
  return { init, schedule, resolve, mode: () => mode };
}

declare global {
  interface Window {
    createAcademySync: typeof createAcademySync;
  }
}
if (typeof window !== 'undefined') window.createAcademySync = createAcademySync;
