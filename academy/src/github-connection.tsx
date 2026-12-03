/** Optional GitHub App identity. OAuth never changes which credentials Git uses. */
import { useEffect, useRef, useState } from 'react';
import { Badge, Button, Card } from './components/study-primitives';

interface Identity {
  readonly login: string;
  readonly id: number;
}
interface Status {
  readonly configured: boolean;
  readonly identity: Identity | null;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decodeStatus(value: unknown): Status {
  if (!record(value) || typeof value.configured !== 'boolean') throw Error('Invalid status');
  if (value.identity === null) return { configured: value.configured, identity: null };
  if (
    !record(value.identity) ||
    typeof value.identity.login !== 'string' ||
    typeof value.identity.id !== 'number'
  ) {
    throw Error('Invalid identity');
  }
  return {
    configured: value.configured,
    identity: { login: value.identity.login, id: value.identity.id },
  };
}

async function request(path: 'start' | 'status' | 'disconnect', signal: AbortSignal) {
  const response = await fetch('/api/github/' + path, {
    method: path === 'status' ? 'GET' : 'POST',
    signal,
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'X-Academy-Client': '1' },
  });
  if (!response.ok) throw Error('Sign-in operation failed');
  const data: unknown = await response.json();
  return data;
}

function IdentityCard() {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    const load = new AbortController();
    request('status', load.signal)
      .then(decodeStatus)
      .then(setStatus)
      .catch(() => {
        if (!load.signal.aborted) setError('Could not read the GitHub sign-in status.');
      });
    return () => {
      load.abort();
      pending.current?.abort();
    };
  }, []);

  function start(action: 'start' | 'disconnect') {
    if (pending.current) return;
    const run = new AbortController();
    pending.current = run;
    setBusy(true);
    setError('');
    request(action, run.signal)
      .then((value) => {
        if (action === 'disconnect') {
          setStatus({ configured: true, identity: null });
          return;
        }
        if (!record(value) || typeof value.authorizationUrl !== 'string') {
          throw Error('Invalid authorization URL');
        }
        const target = new URL(value.authorizationUrl);
        if (
          target.origin !== 'https://github.com' ||
          target.pathname !== '/login/oauth/authorize' ||
          target.username ||
          target.password
        ) {
          throw Error('Unexpected authorization destination');
        }
        window.location.assign(target.href);
      })
      .catch(() => {
        if (!run.signal.aborted) setError('GitHub sign-in did not complete. Try again.');
      })
      .finally(() => {
        if (pending.current === run) pending.current = null;
        if (!run.signal.aborted) setBusy(false);
      });
  }
  return (
    <Card className="git-editor">
      <h3>GitHub App sign-in</h3>
      {status?.identity ? (
        <div className="row">
          <Badge>Signed in as {status.identity.login}</Badge>
          <Button onClick={() => start('disconnect')} disabled={busy}>
            Forget local sign-in
          </Button>
        </div>
      ) : status?.configured ? (
        <Button className="primary" onClick={() => start('start')} disabled={busy}>
          Sign in with GitHub
        </Button>
      ) : (
        <p className="muted">
          {status
            ? 'No GitHub App is configured for this local instance.'
            : 'Checking sign-in status…'}
        </p>
      )}
      <p className="muted">
        Identity only. Local Git still uses your existing credentials. Removing the browser session
        does not revoke app authorization on GitHub.
      </p>
      {error && (
        <p role="alert" className="bad">
          {error}
        </p>
      )}
    </Card>
  );
}

/** The deployed static site must not probe or launch local OAuth. */
export function GitHubConnection() {
  return location.protocol === 'http:' && location.hostname === '127.0.0.1' ? (
    <IdentityCard />
  ) : null;
}
