import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assignmentNeighbors,
  assignmentUrl,
  EVIDENCE_LIMIT,
  EVIDENCE_TEMPLATE,
  filterAssignments,
  insertEvidenceTemplate,
} from './workbench-study.ts';

const assignments = [
  { id: 'W0-01', title: 'Build the document service' },
  { id: 'W0-02', title: 'Inspect image configuration' },
  { id: 'W0-03', title: 'Trace the document service' },
];

test('finds assignments by case-insensitive ID, title, and combined query', () => {
  assert.deepEqual(filterAssignments(assignments, '  '), assignments);
  assert.deepEqual(filterAssignments(assignments, 'w0-02'), [assignments[1]]);
  assert.deepEqual(filterAssignments(assignments, 'DOCUMENT'), [assignments[0], assignments[2]]);
  assert.deepEqual(filterAssignments(assignments, 'W0-03 document'), [assignments[2]]);
  assert.deepEqual(filterAssignments(assignments, 'unknown'), []);
});

test('reading order reflects the whole track and stops at both ends', () => {
  const visible = filterAssignments(assignments, 'W0-02');
  assert.equal(visible.length, 1);
  assert.deepEqual(assignmentNeighbors(assignments, visible[0].id), {
    previous: assignments[0],
    next: assignments[2],
  });
  assert.equal(assignmentNeighbors(assignments, 'W0-01').previous, undefined);
  assert.equal(assignmentNeighbors(assignments, 'W0-03').next, undefined);
  assert.deepEqual(assignmentNeighbors(assignments, 'unknown'), {});
});

test('builds a direct link even when opened at the track root', () => {
  assert.equal(
    assignmentUrl('http://127.0.0.1:8765/#workbench', 'W0-02'),
    'http://127.0.0.1:8765/#workbench/W0-02',
  );
  assert.equal(
    assignmentUrl('https://example.test/academy?mode=local#workbench/W0-01', 'W0-03'),
    'https://example.test/academy#workbench/W0-03',
  );
});

test('evidence template preserves learner notes, stays within the limit and is not appended twice', () => {
  assert.equal(insertEvidenceTemplate(''), EVIDENCE_TEMPLATE);
  const old = 'Keep this exact note.\n  ';
  const inserted = insertEvidenceTemplate(old);
  assert.equal(inserted, old + '\n\n' + EVIDENCE_TEMPLATE);
  assert.equal(insertEvidenceTemplate(inserted), null);
  const exactFit = 'x'.repeat(EVIDENCE_LIMIT - 2 - EVIDENCE_TEMPLATE.length);
  assert.equal(insertEvidenceTemplate(exactFit)?.length, EVIDENCE_LIMIT);
  assert.equal(insertEvidenceTemplate(exactFit + 'x'), null);
});
