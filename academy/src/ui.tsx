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
import { Badge, Button, Card, NavigationSheet, Progress } from './components/study-primitives';
import { Workbench, type WorkbenchProps } from './workbench';
import { LocalStatus } from './local-status';
import { LessonReader } from './lesson-reader';
import {
  isColorMode,
  isPalette,
  percentage,
  putChoice,
  scoreAnswer,
  validateAnswer,
} from './domain.ts';
import {
  Activity,
  BookOpen,
  Boxes,
  ChevronDown,
  CircleHelp,
  ClipboardCheck,
  Cloud,
  Database,
  FlaskConical,
  Gauge,
  GitBranch,
  Layers,
  LayoutDashboard,
  LockKeyhole,
  Menu,
  Radio,
  ShieldCheck,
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
const domainIcons = { C: Boxes, D: Database, I: Radio, S: ShieldCheck };
const palettes = [
  ['indigo', 'Indigo Hour', 'Purple, peach and fine diagonal lines'],
  ['moon', 'Moon Haze', 'Graphite, chalk white and film grain'],
  ['sage', 'Sage Horizon', 'Ink blue, sage green and a dot grid'],
] as const;
type RootId =
  | 'nav'
  | 'top-ui'
  | 'react-dashboard'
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
function NavButtons({ nav, active, onGo }: { nav: Navigation; active: string; onGo: Navigate }) {
  return (
    <>
      {nav.map(([key, label]) => {
        const Icon = navIcons[key];
        return (
          <button
            key={key}
            type="button"
            className={'nav-link' + (active === key ? ' active' : '')}
            aria-current={active === key ? 'page' : undefined}
            onClick={() => onGo(key)}
          >
            <Icon size={17} aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </>
  );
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
/** Keep display formatting separate from persisted progress and scoring. */
function Dashboard({
  done,
  total,
  diagnostic,
  diagnosticN,
  inProgress,
  due,
  planned,
  recommendation,
  domains,
  onGo,
  storage,
}: DashboardProps) {
  const stat = [
    {
      label: 'Lesson progress',
      value: (
        <>
          {done} <small>/ {total}</small>
        </>
      ),
      description: 'Lessons marked as read',
      Icon: BookOpen,
      pct: percentage(done, total),
      route: 'knowledge',
    },
    {
      label: 'Diagnostic',
      value: diagnostic
        ? percentage(diagnostic.correct, diagnostic.total) + '%'
        : inProgress
          ? 'In progress'
          : 'Not started',
      description: diagnostic
        ? diagnostic.correct + ' correct answers'
        : diagnosticN + ' questions · feedback on submission',
      Icon: ClipboardCheck,
      route: 'diag',
    },
    {
      label: 'Review',
      value: due,
      description: due === 1 ? 'Concept to review' : 'Concepts to review',
      Icon: Layers,
      route: 'cards',
    },
    {
      label: 'Study plan',
      value: planned ? 'Scheduled' : 'Flexible',
      description: 'Three weeks · fifteen sessions',
      Icon: GitBranch,
      route: 'path',
    },
  ];
  return (
    <div className="dashboard">
      <div className="workspace-title">
        <div>
          <div className="eyebrow">AI-200 · STUDY WORKSPACE</div>
          <h1>Study overview</h1>
        </div>
        <div className="cert-tag">
          <ShieldCheck size={16} /> Microsoft AI-200
        </div>
      </div>
      <section className="hero hero-new">
        <div className="hero-copy">
          <span className="hero-kicker">
            <span className="hero-dot" /> NEXT STEP
          </span>
          <h2>
            {inProgress
              ? 'Pick up where you left off.'
              : diagnostic
                ? 'Build on your results.'
                : 'Find your starting point.'}
          </h2>
          <p>
            {inProgress
              ? 'Your answers are saved. Continue with the next question.'
              : diagnostic
                ? 'Review the recommended Azure concept and apply it in a new scenario.'
                : 'Start with the diagnostic. Your answers help you focus on what you need to learn, without repeating what you already know.'}
          </p>
          <div className="row">
            <button className="primary hero-cta" onClick={() => onGo(recommendation[1])}>
              {recommendation[0]}
            </button>
            <button type="button" className="hero-secondary" onClick={() => onGo('path')}>
              View learning path
            </button>
          </div>
        </div>
        <div aria-hidden="true" className="hero-art">
          <div className="art-ring r1" />
          <div className="art-ring r2" />
          <div className="art-orbit">
            <Cloud aria-hidden="true" size={88} strokeWidth={0.9} />
          </div>
          <div className="art-node n1">
            <Boxes size={22} strokeWidth={1.5} />
          </div>
          <div className="art-node n2">
            <Database size={22} strokeWidth={1.5} />
          </div>
          <div className="art-node n3">
            <ShieldCheck size={22} strokeWidth={1.5} />
          </div>
        </div>
      </section>
      <section className="section study-route" aria-label="How your learning path works">
        <div className="section-title">
          <h2>Your learning path</h2>
          <Badge>15 study sessions</Badge>
        </div>
        <ol className="route-grid">
          {[
            [
              diagnostic
                ? 'Review your baseline'
                : inProgress
                  ? 'Resume diagnostic'
                  : 'Check your baseline',
              '36 questions, no answers shown during the assessment.',
              'diag',
            ],
            [
              'Work through a lesson',
              'One Azure concept at a time, with a short challenge.',
              'path',
            ],
            ['Build and verify', 'Build in Workbench and verify your own evidence.', 'workbench'],
          ].map(([label, copy, route], i) => (
            <li key={route}>
              <Button className="route-tile" onClick={() => route && onGo(route)}>
                <span className="route-step">{String(i + 1).padStart(2, '0')}</span>
                <span>
                  <strong>{label}</strong>
                  <small>{copy}</small>
                </span>
              </Button>
            </li>
          ))}
        </ol>
      </section>
      <section className="section">
        <div className="section-title">
          <h2>Your progress</h2>
          <button className="text-button" onClick={() => onGo('progress')}>
            View all progress
          </button>
        </div>
        <div className="stat-grid">
          {stat.map(({ label, value, description, Icon, pct, route }) => (
            <button
              type="button"
              className="card stat-card"
              key={label}
              onClick={() => onGo(route)}
            >
              <span className="stat-icon">
                <Icon size={19} />
              </span>
              <span className="stat-label">{label}</span>
              <span className="stat-value">{value}</span>
              <span className="stat-description">{description}</span>
              {pct != null && <Progress value={pct} label="Lesson progress" />}
            </button>
          ))}
        </div>
      </section>
      <section className="section">
        <div className="section-title">
          <h2>Exam domains</h2>
          <span className="muted">Microsoft Learn blueprint</span>
        </div>
        <div className="domain-grid">
          {domains.map((d) => {
            const Icon = domainIcons[d.id];
            return (
              <Card className="domain-card" key={d.id}>
                <div className="row spread">
                  <span className="stat-icon">
                    <Icon size={20} />
                  </span>
                  <Badge>{d.weight}</Badge>
                </div>
                <h3>{d.title}</h3>
                <span className="muted">
                  {d.proven} of {d.total} objectives with initial evidence
                </span>
                <Progress value={percentage(d.proven, d.total)} label={d.title + ' coverage'} />
              </Card>
            );
          })}
        </div>
      </section>
      <div className="storage-note">
        <LockKeyhole size={15} />
        <span>
          {storage === 'backend'
            ? 'This dashboard is connected to the local Python backend.'
            : 'Progress stays in this browser.'}
        </span>
      </div>
    </div>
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
