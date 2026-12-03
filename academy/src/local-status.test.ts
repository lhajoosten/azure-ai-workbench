import assert from 'node:assert/strict';
import test from 'node:test';
import { safeDiagnostic } from './local-diagnostic.ts';

test('copies only the safe shape', () => {
  const safe = safeDiagnostic({
    schemaVersion: 1,
    backend: 'ai200-fox',
    readiness: 'ready',
    sqlite: { readable: true, integrity: 'ok', path: '/private' },
    capabilities: { git: true, githubSignIn: false },
    token: 'ignored',
  });
  assert.deepEqual(safe, {
    schemaVersion: 1,
    backend: 'ai200-fox',
    readiness: 'ready',
    sqlite: { readable: true, integrity: 'ok' },
    capabilities: { git: true, githubSignIn: false },
  });
});
