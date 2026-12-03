/** Pure selection and presentation for the Question Bank; never affects scoring. */
export const difficulties = ['Foundation', 'Applied', 'Advanced', 'Expert'] as const;
export type HistoryFilter = 'all' | 'unseen' | 'seen' | 'incorrect' | 'bookmarked';
export interface PracticeSettings {
  readonly objective: string;
  readonly difficulty: string;
  readonly history: HistoryFilter;
}
export interface PracticeQuestion {
  readonly id: string;
  readonly o: string;
  readonly stem: string;
  readonly difficulty: string;
}
export interface PracticeAttempt {
  readonly id: string;
  readonly at: number;
  readonly ok: boolean;
}
const defaultSettings: PracticeSettings = { objective: '', difficulty: '', history: 'all' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Restore only recognized filters; old progress never needs a migration to open. */
export function restorePracticeSettings(
  value: unknown,
  objectives: readonly string[],
): PracticeSettings {
  if (!isRecord(value)) return defaultSettings;
  const { objective, difficulty, history } = value;
  return {
    objective:
      typeof objective === 'string' &&
      (objectives.includes(objective) || ['C', 'D', 'I', 'S'].includes(objective))
        ? objective
        : '',
    difficulty: difficulties.find((level) => level === difficulty) ?? '',
    history:
      history === 'unseen' ||
      history === 'seen' ||
      history === 'incorrect' ||
      history === 'bookmarked'
        ? history
        : 'all',
  };
}

export function selectPractice<T extends PracticeQuestion>(
  bank: readonly T[],
  attempts: readonly PracticeAttempt[],
  bookmarks: Readonly<Record<string, true>>,
  preferences: PracticeSettings,
  search: string,
  serviceFor: (objective: string) => string,
): T[] {
  const latest = new Map<string, PracticeAttempt>();
  for (const attempt of attempts) {
    const previous = latest.get(attempt.id);
    if (!previous || previous.at <= attempt.at) latest.set(attempt.id, attempt);
  }
  const normalized = search.trim().toLowerCase();
  return bank.filter((question) => {
    const { objective, difficulty, history } = preferences;
    if (objective && question.o !== objective && question.o[0] !== objective) return false;
    if (difficulty && question.difficulty !== difficulty) return false;
    const prior = latest.get(question.id);
    if (history === 'seen' && !prior) return false;
    if (history === 'unseen' && prior) return false;
    if (history === 'incorrect' && (!prior || prior.ok)) return false;
    if (history === 'bookmarked' && bookmarks[question.id] !== true) return false;
    return (
      !normalized ||
      [question.stem, question.o, serviceFor(question.o)]
        .join(' ')
        .toLowerCase()
        .includes(normalized)
    );
  });
}

/** Clamp elapsed time before persistence and handle a clock moving backwards. */
export function practiceElapsed(start: number, now: number): number {
  return Number.isFinite(start) && Number.isFinite(now)
    ? Math.max(0, Math.min(7 * 86400000, Math.round(now - start)))
    : 0;
}

const practiceWorkflow = { difficulties, restorePracticeSettings, selectPractice, practiceElapsed };
declare global {
  interface Window {
    AcademyPractice: typeof practiceWorkflow;
  }
}
if (typeof window !== 'undefined') window.AcademyPractice = practiceWorkflow;
