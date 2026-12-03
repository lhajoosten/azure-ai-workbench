export interface LocalDiagnostic {
  readonly schemaVersion: 1;
  readonly backend: 'ai200-fox';
  readonly readiness: 'ready' | 'degraded';
  readonly sqlite: {
    readonly readable: boolean;
    readonly integrity: 'ok' | 'failed' | 'unavailable';
  };
  readonly capabilities: { readonly git: boolean; readonly githubSignIn: boolean };
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Copy only contract fields, even if an unexpected backend returns extra keys. */
export function safeDiagnostic(value: unknown): LocalDiagnostic {
  if (
    !record(value) ||
    value.schemaVersion !== 1 ||
    value.backend !== 'ai200-fox' ||
    (value.readiness !== 'ready' && value.readiness !== 'degraded') ||
    !record(value.sqlite) ||
    typeof value.sqlite.readable !== 'boolean' ||
    !record(value.capabilities) ||
    typeof value.capabilities.git !== 'boolean' ||
    typeof value.capabilities.githubSignIn !== 'boolean'
  ) {
    throw Error('Invalid diagnostic report');
  }
  const integrity = value.sqlite.integrity;
  if (integrity !== 'ok' && integrity !== 'failed' && integrity !== 'unavailable') {
    throw Error('Invalid integrity state');
  }
  return {
    schemaVersion: 1,
    backend: 'ai200-fox',
    readiness: value.readiness,
    sqlite: { readable: value.sqlite.readable, integrity },
    capabilities: { git: value.capabilities.git, githubSignIn: value.capabilities.githubSignIn },
  };
}
