import { deepEqual, equal } from 'node:assert/strict';
import { test } from 'node:test';
import {
  contextChanged,
  draftByteBudget,
  FILE_BYTE_LIMIT,
  reviewClipboardText,
} from './git-editor-state.ts';

test('UTF-8 budget handles ASCII, accents, and astral characters', () => {
  deepEqual(draftByteBudget('Aé📘'), {
    size: 7,
    remaining: FILE_BYTE_LIMIT - 7,
    canSave: true,
  });
  equal(draftByteBudget('á'.repeat(FILE_BYTE_LIMIT / 2)).canSave, true);
  deepEqual(draftByteBudget('á'.repeat(FILE_BYTE_LIMIT / 2) + 'x'), {
    size: FILE_BYTE_LIMIT + 1,
    remaining: -1,
    canSave: false,
  });
});

test('Git context detects branch switch even with unchanged HEAD', () => {
  const snapshot = { branch: 'practice/lab-1', head: 'a' };
  equal(contextChanged(snapshot, snapshot), false);
  equal(contextChanged(snapshot, { ...snapshot, head: 'b' }), true);
  equal(contextChanged(snapshot, { ...snapshot, branch: 'practice/lab-2' }), true);
  equal(contextChanged(snapshot, { head: null, branch: null }), true);
});

test('clipboard returns exact diff text but blocks common credential shapes', () => {
  const diff = '--- a/src/foo.py\n+++ b/src/foo.py\n+def ping():\n+    return 3\n';
  equal(reviewClipboardText(diff), diff);
  equal(reviewClipboardText(''), null);
  equal(reviewClipboardText('+-----BEGIN OPENSSH PRIVATE KEY-----\n'), null);
  equal(reviewClipboardText('+Authorization: Bearer ' + 'x'.repeat(24)), null);
  equal(reviewClipboardText('+access_token = "' + 'x'.repeat(24) + '"'), null);
  equal(reviewClipboardText('+' + 'ghp_' + 'x'.repeat(36)), null);
});
