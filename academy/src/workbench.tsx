/** A read-only view or versioned exercise briefs; the learner owns all repo changes. */
import { useState } from 'react';
import { GitEditor } from './git-editor';
import { GitHubConnection } from './github-connection';
import { BookOpen, ClipboardCheck, ExternalLink, FlaskConical } from 'lucide-react';
import type { Navigate } from './model.ts';
import { Badge, Button, Card, Separator, StudyAccordion } from './components/study-primitives';

/** Deliberately limited to study material, never repository data or credentials. */
export interface Assignment {
  readonly id: string;
  readonly title: string;
  readonly start: string;
  readonly predict: string;
  readonly steps: readonly string[];
  readonly done: string;
  readonly transfer: string;
  readonly link: string;
  readonly goals: readonly string[];
}
export interface WorkbenchProps {
  readonly assignments: readonly Assignment[];
  readonly current: Assignment;
  readonly note: string;
  readonly lessonTitles: Readonly<Record<string, string>>;
  readonly onPractice: (objective: string) => void;
  readonly onNote: (value: string) => boolean;
  readonly onGo: Navigate;
}

/** Compose a track navigation and one proof-oriented exercise at a time. */
export function Workbench({
  assignments,
  current,
  note,
  lessonTitles,
  onPractice,
  onNote,
  onGo,
}: WorkbenchProps) {
  return (
    <div className="reader workbench">
      <div className="reader-header">
        <div className="eyebrow">Practice project · azure-ai-workbench</div>
        <h1>Workbench</h1>
        <p className="reader-deck">
          Build the document platform yourself. Read the brief, write down your prediction, and
          record what you observed.
        </p>
      </div>
      <div className="workbench-layout">
        <Card className="workbench-index">
          <h2>Assignments</h2>
          <p className="muted">Local warm-up · six exercises</p>
          <nav className="workbench-links" aria-label="Local exercises">
            {assignments.map((a) => (
              <Button
                className={a.id === current.id ? 'active' : ''}
                aria-current={a.id === current.id ? 'page' : undefined}
                onClick={() => onGo('workbench/' + a.id)}
                key={a.id}
              >
                <span className="route-step">{a.id}</span>
                <span>{a.title}</span>
              </Button>
            ))}
          </nav>
          <Separator />
          <Button onClick={() => onGo('labs')} className="text-button">
            Browse Azure labs
          </Button>
        </Card>
        <article className="reader-paper workbench-paper">
          <div className="row spread">
            <Badge>{current.id}</Badge>
            <Button asChild className="reference-link">
              <a href={current.link} target="_blank" rel="noopener noreferrer">
                Source on GitHub <ExternalLink size={15} />
              </a>
            </Button>
          </div>
          <h2>{current.title}</h2>
          <p>{current.start}</p>
          <div className="reader-callout">
            <FlaskConical size={20} />
            <div>
              <h3>Predict first</h3>
              <p>{current.predict}</p>
            </div>
          </div>
          <h3>Steps</h3>
          <ol className="workbench-steps">
            {current.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <h3>Acceptance criteria</h3>
          <p>{current.done}</p>
          <StudyAccordion
            items={[
              { id: 'transfer', title: 'Transfer question', body: <p>{current.transfer}</p> },
            ]}
          />
          <Separator />
          <section className="workbench-study-links">
            <h3>Practice the related concept</h3>
            {current.goals.map((id) => (
              <div className="row study-link" key={id}>
                <Badge>{id}</Badge>
                <Button className="text-button" onClick={() => onGo('lesson/' + id)}>
                  {lessonTitles[id] || id}
                </Button>
                <Button onClick={() => onPractice(id)}>Practice questions</Button>
              </div>
            ))}
          </section>
          <Separator />
          <WorkbenchNotes key={current.id} initial={note} onNote={onNote} />
          <GitHubConnection />
          <GitEditor />
          {current.id === 'W0-01' && (
            <p>
              <a
                href="https://github.com/lhajoosten/azure-ai-workbench/issues/2"
                target="_blank"
                rel="noopener noreferrer"
              >
                Open the checklist on GitHub
              </a>
            </p>
          )}
        </article>
      </div>
    </div>
  );
}

/** A note is private learning evidence, not a result emitted by the exercise. */
function WorkbenchNotes({
  initial,
  onNote,
}: {
  initial: string;
  onNote: (value: string) => boolean;
}) {
  const [value, setValue] = useState(initial);
  const [status, setStatus] = useState('');
  return (
    <form
      className="workbench-proof"
      onSubmit={(event) => {
        event.preventDefault();
        setStatus(
          onNote(value)
            ? 'Study note saved.'
            : 'Could not save. Keep this page open and try again.',
        );
      }}
    >
      <h3>
        <ClipboardCheck size={18} /> Your evidence
      </h3>
      <label htmlFor="evidence">Prediction, commands and observation</label>
      <textarea
        id="evidence"
        value={value}
        maxLength={12000}
        onChange={(event) => {
          setValue(event.target.value);
          setStatus('');
        }}
        placeholder="What did you expect? What happened? How do you explain it?"
      />
      <p className="muted">
        <BookOpen size={15} /> Private study note, not a GitHub comment. Do not enter secrets.
      </p>
      <div className="row">
        <Button className="primary" type="submit">
          Save study note
        </Button>
        <output>{status}</output>
      </div>
    </form>
  );
}
