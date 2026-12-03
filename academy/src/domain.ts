import type { PaletteId, ColorMode, Question } from './model.ts';

/** Round the displayed score while keeping counts as the source of truth. */
export function percentage(correct: number, total: number): number {
  return total > 0 ? Math.round((100 * correct) / total) : 0;
}

/** Give untrusted control values a narrow type before accepting a preference. */
export function isPalette(id: string): id is PaletteId {
  return id === 'indigo' || id === 'moon' || id === 'sage';
}
export function isColorMode(id: string): id is ColorMode {
  return id === 'light' || id === 'dark' || id === 'system';
}

/** Return a new selection; structured questions reserve positions until filled. */
export function putChoice(
  choices: readonly (number | undefined)[],
  index: number,
  pick: number | undefined,
): (number | undefined)[] {
  const update = [...choices];
  update[index] = pick;
  return update;
}

/** Filter the submission at the domain boundary, not by inspecting the DOM.
 * Structured cards require a complete permutation; ordinary choices do not.
 */
export function validateAnswer(
  q: Question,
  picks: readonly (number | undefined)[],
): number[] | null {
  const n = picks.length;
  if (
    !n ||
    (q.format && n !== q.options.length) ||
    (!q.format && q.correct.length === 1 && n !== 1)
  )
    return null;
  const values: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = picks[i];
    if (
      p === undefined ||
      !Number.isInteger(p) ||
      p < 0 ||
      p >= q.options.length ||
      values.includes(p)
    )
      return null;
    values.push(p);
  }
  return values;
}

/** Compare a set for multi-select and a sequence for ordering and matching. */
export function scoreAnswer(q: Question, picks: readonly number[]): boolean {
  return (
    q.correct.length === picks.length &&
    q.correct.every((x, i) => (q.format ? picks[i] === x : picks.includes(x)))
  );
}
