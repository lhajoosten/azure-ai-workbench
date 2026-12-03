/** A local troubleshooting panel. Its copyable payload cannot include study data or credentials. */
import { useState } from 'react';
import { Badge, Button, Card } from './components/study-primitives';

import { safeDiagnostic, type LocalDiagnostic } from './local-diagnostic.ts';

type PanelState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'ready'; report: LocalDiagnostic };
function LocalStatusPanel() {
  const [state, setState] = useState<PanelState>({ kind: 'idle' });
  const [copyHint, setCopyHint] = useState('');
  async function check() {
    setState({ kind: 'loading' });
    setCopyHint('');
    try {
      const response = await fetch('/api/diagnostics', {
        headers: { 'X-Academy-Client': '1' },
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) throw Error('Diagnostic request failed');
      setState({ kind: 'ready', report: safeDiagnostic(await response.json()) });
    } catch {
      setState({ kind: 'failed' });
    }
  }
  const report = state.kind === 'ready' ? state.report : null;
  const text = report ? JSON.stringify(report, null, 2) : '';
  return (
    <Card>
      <h2>Local service diagnostics</h2>
      <p className="muted">
        Check readiness without opening files, signing in, or changing progress.
      </p>
      <div className="row">
        <Button onClick={() => void check()} disabled={state.kind === 'loading'}>
          {state.kind === 'loading' ? 'Checking…' : 'Run local check'}
        </Button>
        {report && <Badge>{report.readiness === 'ready' ? 'Ready' : 'Degraded'}</Badge>}
      </div>
      {state.kind === 'failed' && (
        <p role="alert">Could not read the local status. Is the server running?</p>
      )}
      {report && (
        <div className="section">
          <dl>
            <dt>SQLite reads</dt>
            <dd>{report.sqlite.readable ? 'Available' : 'Unavailable'}</dd>
            <dt>SQLite integrity</dt>
            <dd>{report.sqlite.integrity}</dd>
            <dt>Git workbench</dt>
            <dd>{report.capabilities.git ? 'Configured' : 'Not configured'}</dd>
            <dt>GitHub App identity</dt>
            <dd>{report.capabilities.githubSignIn ? 'Configured' : 'Not configured'}</dd>
          </dl>
          <details>
            <summary>Redacted support summary</summary>
            <pre>{text}</pre>
            <Button
              onClick={() =>
                void navigator.clipboard?.writeText(text).then(
                  () => setCopyHint('Copied.'),
                  () => setCopyHint('Use the text above to copy manually.'),
                )
              }
            >
              Copy summary
            </Button>
            <output>{copyHint}</output>
          </details>
        </div>
      )}
    </Card>
  );
}

export function LocalStatus() {
  return ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) ? (
    <LocalStatusPanel />
  ) : null;
}
