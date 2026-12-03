/** Domain and API contracts used by React. Rendering does not own saved answers. */
export type DomainId = 'C' | 'D' | 'I' | 'S';
export type PaletteId = 'indigo' | 'moon' | 'sage';
export type ColorMode = 'light' | 'dark' | 'system';
export type StorageStatus = 'browser' | 'backend' | 'checking' | 'offline' | 'conflict';
export type NavKey =
  | 'home'
  | 'path'
  | 'knowledge'
  | 'workbench'
  | 'labs'
  | 'practice'
  | 'cards'
  | 'arch'
  | 'incidents'
  | 'exams'
  | 'errors'
  | 'progress';
export type Navigation = ReadonlyArray<readonly [NavKey, string]>;
export type Navigate = (route: string) => void;

export interface Question {
  readonly id: string;
  readonly options: readonly string[];
  readonly correct: readonly number[];
  readonly format?: 'ordering' | 'matching';
  readonly pairs?: readonly string[];
}
export interface SavedAnswer {
  readonly v?: readonly number[];
  readonly conf?: number;
}
export interface Score {
  readonly correct: number;
  readonly total: number;
}
export interface DomainSummary {
  readonly id: DomainId;
  readonly title: string;
  readonly weight: string;
  readonly proven: number;
  readonly total: number;
}
export interface ShellProps {
  readonly nav: Navigation;
  readonly active: string;
  readonly palette: PaletteId;
  readonly mode: ColorMode;
  readonly storage: StorageStatus;
  readonly storageLabel: string;
  readonly onGo: Navigate;
  readonly onPalette: (id: PaletteId) => void;
  readonly onMode: (mode: ColorMode) => void;
}
export interface DashboardProps {
  readonly done: number;
  readonly total: number;
  readonly diagnostic?: Score;
  readonly diagnosticN: number;
  readonly inProgress: boolean;
  readonly due: number;
  readonly planned: boolean;
  readonly weeks: readonly { number: number; title: string; sessions: number }[];
  readonly recommendation: readonly [string, string];
  readonly domains: readonly DomainSummary[];
  readonly onGo: Navigate;
  readonly storage: StorageStatus;
}
export interface QuizProps {
  readonly q: Question;
  readonly order: readonly number[];
  readonly answer?: SavedAnswer;
  readonly practice: boolean;
  readonly onSubmit: (choices: number[], confidence: number) => void;
}

export interface LessonProps {
  readonly id: string;
  readonly title: string;
  readonly service: string;
  readonly model: string;
  readonly technical: string;
  readonly pitfall: string;
  readonly practical: string;
  readonly source: string;
  readonly next?: { id: string; title: string };
  readonly read: boolean;
  readonly workbench?: { id: string; title: string };
  readonly onGo: Navigate;
  readonly onRead: () => void;
  readonly onPractice: () => void;
}
