/** Pure assignment navigation and evidence-note rules for the Workbench reader. */
export interface StudyAssignment {
  readonly id: string;
  readonly title: string;
}

export const EVIDENCE_LIMIT = 12_000;
export const EVIDENCE_TEMPLATE =
  'Prediction:\n\nCommands or setup:\n\nObservation:\n\nExplanation:\n';

/** Match every query term against the combined assignment ID and title. */
export function filterAssignments<T extends StudyAssignment>(
  assignments: readonly T[],
  query: string,
): readonly T[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return terms.length
    ? assignments.filter(({ id, title }) => {
        const searchable = (id + ' ' + title).toLowerCase();
        return terms.every((term) => searchable.includes(term));
      })
    : assignments;
}

/** Find neighbors in the full track, independent of the current search. */
export function assignmentNeighbors<T extends StudyAssignment>(
  assignments: readonly T[],
  id: string,
): { previous?: T; next?: T } {
  const index = assignments.findIndex((assignment) => assignment.id === id);
  return index < 0 ? {} : { previous: assignments[index - 1], next: assignments[index + 1] };
}

/** Build the same fragment route used by the Workbench navigation. */
export function assignmentUrl(href: string, id: string): string {
  const url = new URL(href);
  url.search = '';
  url.hash = 'workbench/' + id;
  return url.href;
}

/** Append the starter to an evidence note without changing the existing text. */
export function insertEvidenceTemplate(note: string): string | null {
  if (note.includes(EVIDENCE_TEMPLATE.trimEnd())) return null;
  const combined = note ? note + '\n\n' + EVIDENCE_TEMPLATE : EVIDENCE_TEMPLATE;
  return combined.length <= EVIDENCE_LIMIT ? combined : null;
}
