import React from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type {
  DashboardProps,
  LessonProps,
  Navigate,
  Navigation,
  QuizProps,
  ShellProps,
} from './model.ts';
import { Button, NavigationSheet } from './components/study-primitives';
import { Dashboard } from './dashboard';
import { LearningPath, type LearningPathProps } from './learning-path';
import { studyRoute, studyWeeks } from './study-plan';
import { Workbench, type WorkbenchProps } from './workbench';
import { LocalStatus } from './local-status';
import { LessonReader } from './lesson-reader';
import { isColorMode, isPalette, putChoice, scoreAnswer, validateAnswer } from './domain.ts';
import {
  Activity,
  BookOpen,
  Boxes,
  ChevronDown,
  CircleHelp,
  ClipboardCheck,
  FlaskConical,
  Gauge,
  GitBranch,
  Layers,
  LayoutDashboard,
  Menu,
  Timer,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from './components/dropdown-menu';
const navIcons = {
  home: LayoutDashboard,
  path: GitBranch,
  knowledge: BookOpen,
  labs: FlaskConical,
  practice: CircleHelp,
  workbench: FlaskConical,
  cards: Layers,
  arch: Boxes,
  incidents: Activity,
  exams: Timer,
  errors: ClipboardCheck,
  progress: Gauge,
};
const palettes = [
  ['indigo', 'Indigo Hour', 'Purple, peach and fine diagonal lines'],
  ['moon', 'Moon Haze', 'Graphite, chalk white and film grain'],
  ['sage', 'Sage Horizon', 'Ink blue, sage green and a dot grid'],
] as const;
type RootId =
  | 'nav'
  | 'top-ui'
  | 'react-dashboard'
  | 'react-learning-path'
  | 'react-quiz'
  | 'react-lesson'
  | 'react-workbench'
  | 'react-local-status';
const roots = new Map<RootId, Root>();
/** Mount independent React islands while the existing lesson router remains stable. */
function mount(id: RootId, node: React.ReactNode) {
  const el = document.getElementById(id);
  if (!el) return;
  let r = roots.get(id);
  if (!r) {
    r = createRoot(el);
    roots.set(id, r);
  }
  r.render(node);
}
function clear(id: RootId) {
  const r = roots.get(id);
  if (r) {
    r.unmount();
    roots.delete(id);
  }
}
const navigationGroups = [
  { title: 'Study', routes: ['home', 'path', 'knowledge', 'progress'] },
  { title: 'Practice', routes: ['practice', 'cards', 'exams', 'errors'] },
  { title: 'Apply', routes: ['workbench', 'labs', 'arch', 'incidents'] },
] as const satisfies readonly { title: string; routes: readonly (keyof typeof navIcons)[] }[];

/** Share the same navigation order and active state between the rail and mobile sheet. */
function NavButtons({ nav, active, onGo }: { nav: Navigation; active: string; onGo: Navigate }) {
  return navigationGroups.map(({ title, routes }) => (
    <section className="nav-group" key={title} aria-label={title}>
      <div className="nav-group-title" aria-hidden="true">
        {title}
      </div>
      {routes.map((key) => {
        const label = nav.find(([route]) => route === key)?.[1];
        if (!label) return null;
        const Icon = navIcons[key];
        return (
          <button
            key={key}
            type="button"
            className={'nav-link' + (active === key ? ' active' : '')}
            aria-current={active === key ? 'page' : undefined}
            onClick={() => onGo(key)}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </section>
  ));
}
function Shell(p: ShellProps) {
  const [navigationOpen, setNavigationOpen] = React.useState(false);
  const current = palettes.find((x) => x[0] === p.palette) || palettes[0];
  return (
    <>
      <NavigationSheet
        trigger={
          <Button className="mobile-nav icon-btn" aria-label="Navigation">
            <Menu size={19} />
          </Button>
        }
        open={navigationOpen}
        onOpenChange={setNavigationOpen}
      >
        <div className="sheet-links">
          <NavButtons
            nav={p.nav}
            active={p.active}
            onGo={(route) => {
              setNavigationOpen(false);
              p.onGo(route);
            }}
          />
        </div>
      </NavigationSheet>
      <div className="top-controls">
        <span className={'storage-status ' + (p.storage === 'backend' ? 'connected' : '')}>
          <span className="store-dot" />
          {p.storageLabel}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="theme-trigger" type="button" aria-label={'Theme: ' + current[1]}>
              <span className={'swatch ' + current[0]} />
              <span className="theme-name">{current[1]}</span>
              <ChevronDown size={16} aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Color theme</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={p.palette}
              onValueChange={(id) => {
                if (isPalette(id)) p.onPalette(id);
              }}
            >
              {palettes.map(([id, label, desc]) => (
                <DropdownMenuRadioItem key={id} value={id}>
                  <span className={'swatch ' + id} />
                  <span>
                    <strong>{label}</strong>
                    <small>{desc}</small>
                  </span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Appearance</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={p.mode}
              onValueChange={(id) => {
                if (isColorMode(id)) p.onMode(id);
              }}
            >
              {(
                [
                  ['system', 'System'],
                  ['light', 'Light'],
                  ['dark', 'Dark'],
                ] as const
              ).map(([id, label]) => (
                <DropdownMenuRadioItem key={id} value={id}>
                  {label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </>
  );
}
/** Own only the current answer draft; the app commits it after validation. */
function Quiz({ q, order, answer = {}, practice, onSubmit }: QuizProps) {
  const multi = q.correct.length > 1;
  const [picked, setPicked] = React.useState<readonly (number | undefined)[]>(answer.v || []);
  const [conf, setConf] = React.useState(answer.conf || 2);
  const [error, setError] = React.useState('');
  function submit(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const valid = validateAnswer(q, picked);
    if (!valid) {
      setError(q.format ? 'Use each option once.' : 'Select an answer first.');
      return;
    }
    onSubmit(valid, conf);
  }
  return (
    <form id="answer" onSubmit={submit} className="quiz-form">
      <fieldset>
        <legend>
          {q.format
            ? q.pairs
              ? 'Match each concept to its role.'
              : 'Put the steps in order.'
            : multi
              ? 'Select all correct options.'
              : 'Choose one answer.'}
        </legend>
        {q.format
          ? (q.pairs || q.options.map((_, i) => 'Position ' + (i + 1))).map((label, j) => (
              <label className="opt step" key={j}>
                <strong>{label}</strong>
                <select
                  required
                  value={picked[j] ?? ''}
                  onChange={(ev) => {
                    setError('');
                    const v = ev.target.value;
                    setPicked((prev) => putChoice(prev, j, v === '' ? undefined : Number(v)));
                  }}
                >
                  <option value="">Choose an option</option>
                  {order.map((i) => (
                    <option key={i} value={i}>
                      {q.options[i]}
                    </option>
                  ))}
                </select>
              </label>
            ))
          : order.map((i, j) => (
              <label className="opt quiz-opt" key={i}>
                <input
                  name="answer"
                  type={multi ? 'checkbox' : 'radio'}
                  checked={picked.includes(i)}
                  onChange={(ev) => {
                    setError('');
                    setPicked((prev) =>
                      multi
                        ? ev.target.checked
                          ? [...prev, i]
                          : prev.filter((v) => v !== i)
                        : [i],
                    );
                  }}
                />
                <span className="opt-index" aria-hidden="true">
                  {String.fromCharCode(65 + j)}
                </span>
                <span>{q.options[i]}</span>
              </label>
            ))}
      </fieldset>
      {error && (
        <p role="alert" className="bad">
          {error}
        </p>
      )}
      <div className="quiz-actions">
        <label>
          Confidence{' '}
          <select value={conf} onChange={(ev) => setConf(Number(ev.target.value))}>
            <option value="1">Guessed</option>
            <option value="2">Fairly confident</option>
            <option value="3">Can explain my answer</option>
          </select>
        </label>
        <button className="primary" type="submit">
          {practice ? 'Check answer' : 'Save and continue'}
        </button>
      </div>
    </form>
  );
}
/** Small bridge keeps the course router independent from React and unchanged storage IDs. */
const academyUI = {
  nav: (p: { nav: Navigation; active: string; onGo: Navigate }) =>
    mount('nav', <NavButtons {...p} />),
  shell: (p: ShellProps) => mount('top-ui', <Shell {...p} />),
  dashboard: (p: DashboardProps) => mount('react-dashboard', <Dashboard {...p} />),
  learningPath: (p: Omit<LearningPathProps, 'onSelect'> & { onSelectRoute: Navigate }) =>
    mount(
      'react-learning-path',
      <LearningPath {...p} onSelect={(next) => p.onSelectRoute(studyRoute(next))} />,
    ),
  studyWeeks,
  workbench: (p: WorkbenchProps) => mount('react-workbench', <Workbench {...p} />),
  lesson: (p: LessonProps) => mount('react-lesson', <LessonReader {...p} />),
  quiz: (p: QuizProps) => mount('react-quiz', <Quiz key={p.q.id} {...p} />),
  localStatus: () => mount('react-local-status', <LocalStatus />),
  clear,
  scoreAnswer,
};

declare global {
  interface Window {
    academyUI: typeof academyUI;
  }
}
window.academyUI = academyUI;
