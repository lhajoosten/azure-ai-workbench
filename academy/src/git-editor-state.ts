/** Browser checks mirror the local Git service's file size; the service remains authoritative. */
export const FILE_BYTE_LIMIT = 128 * 1024;

const encoder = new TextEncoder();

/** Count encoded bytes, not UTF-16 code units, so multibyte drafts are budgeted correctly. */
export function draftByteBudget(value: string) {
  const size = encoder.encode(value).byteLength;
  const remaining = FILE_BYTE_LIMIT - size;
  return { size, remaining, canSave: remaining >= 0 };
}

type GitSnapshot = { readonly branch: string | null; readonly head: string | null };

/** A previously reviewed change belongs to its original branch and HEAD. */
export function contextChanged(current: GitSnapshot, next: GitSnapshot): boolean {
  return current.branch !== next.branch || current.head !== next.head;
}

const obviousCredentials =
  /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|(?:AKIA|ASIA)[A-Z0-9]{16}|eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b|\bbearer\s+[A-Za-z0-9_./~+\-=]{12,}|\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password)\s*["']?\s*[:=]\s*["'][^"'\n]{8,}["']/i;

/** Copy only raw review text, withholding output if it contains a recognizable credential.
 * A heuristic cannot establish that arbitrary source code is free of secrets.
 */
export function reviewClipboardText(diff: string): string | null {
  return diff.trim() && !obviousCredentials.test(diff) ? diff : null;
}
