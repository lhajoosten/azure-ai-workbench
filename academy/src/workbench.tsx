/** A read-only view or versioned exercise briefs; the learner owns all repo changes. */
import { useRef, useState, type Ref } from 'react';
import { GitEditor } from './git-editor';
import { GitHubConnection } from './github-connection';
import { BookOpen, ClipboardCheck, ExternalLink, FlaskConical, List, X } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import type { Navigate } from './model.ts';
import { Button, StudyAccordion } from './components/study-primitives';
import {
  assignmentNeighbors,
  assignmentUrl,
  EVIDENCE_LIMIT,
  filterAssignments,
  insertEvidenceTemplate,
} from './workbench-study.ts';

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

/** Search the whole track without taking space away from the brief. */
function AssignmentPicker({
  assignments,
  current,
  onGo,
}: Pick<WorkbenchProps, 'assignments' | 'current' | 'onGo'>) {
  const [query, setQuery] = useState('');
  const visible = filterAssignments(assignments, query);

  return (
    <Dialog.Root
      onOpenChange={(open) => {
        if (!open) setQuery('');
      }}
    >
      <Dialog.Trigger asChild>
        <Button className="workbench-tool">
          <List size={16} aria-hidden="true" /> Change assignment
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="study-overlay" />
        <Dialog.Content className="workbench-picker">
          <div className="sheet-heading">
            <Dialog.Title>Assignments</Dialog.Title>
            <Dialog.Close asChild>
              <Button className="icon-btn" aria-label="Close assignments">
                <X size={18} aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="muted">
            Choose an exercise from the local project track.
          </Dialog.Description>
          <label htmlFor="assignment-search">Search assignments</label>
          <div className="workbench-search">
            <input
              id="assignment-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="ID or title"
            />
            {query && <Button onClick={() => setQuery('')}>Clear</Button>}
          </div>
          {visible.length === 0 && (
            <output className="muted">No assignments match your search.</output>
          )}
          <div className="workbench-links" aria-label="Local exercises">
            {visible.map((assignment) => (
              <Dialog.Close asChild key={assignment.id}>
                <Button
                  className={assignment.id === current.id ? 'active' : ''}
                  aria-current={assignment.id === current.id ? 'page' : undefined}
                  onClick={() => onGo('workbench/' + assignment.id)}
                >
                  <span className="workbench-code">{assignment.id}</span>
                  <span>{assignment.title}</span>
                </Button>
              </Dialog.Close>
            ))}
          </div>
          <Dialog.Close asChild>
            <Button onClick={() => onGo('labs')} className="overview-link">
              Browse Azure labs
            </Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Put the exercise first. Evidence and optional resources follow its acceptance criteria. */
export function Workbench({
  assignments,
  current,
  note,
  lessonTitles,
  onPractice,
  onNote,
  onGo,
}: WorkbenchProps) {
  const { previous, next } = assignmentNeighbors(assignments, current.id);
  const position = assignments.findIndex((assignment) => assignment.id === current.id) + 1;
  const evidence = useRef<HTMLTextAreaElement>(null);

  return (
    <div className="reader workbench">
      <div className="workbench-header">
        <div>
          <div className="overview-label">Practice project</div>
          <h1>Workbench</h1>
          <p>Build the document platform one assignment at a time.</p>
        </div>
        <AssignmentPicker assignments={assignments} current={current} onGo={onGo} />
      </div>
      <article className="reader-paper workbench-paper">
        <div className="workbench-heading">
          <div className="overview-label">
            {current.id} <span aria-hidden="true">/</span> Assignment {position} of{' '}
            {assignments.length}
          </div>
          <h2>{current.title}</h2>
          <p>{current.start}</p>
          <Button className="primary workbench-tool" onClick={() => evidence.current?.focus()}>
            <ClipboardCheck size={16} aria-hidden="true" />{' '}
            {note.trim() ? 'Open evidence note' : 'Record evidence'}
          </Button>
        </div>
        <div className="workbench-brief">
          <div className="reader-callout">
            <FlaskConical size={20} aria-hidden="true" />
            <div>
              <h3>Predict first</h3>
              <p>{current.predict}</p>
            </div>
          </div>
          <section aria-labelledby="workbench-steps-title">
            <h3 id="workbench-steps-title">What to do</h3>
            <ol className="workbench-steps">
              {current.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </section>
          <section aria-labelledby="workbench-done-title" className="workbench-acceptance">
            <h3 id="workbench-done-title">What success looks like</h3>
            <p>{current.done}</p>
          </section>
        </div>
        <WorkbenchNotes key={current.id} initial={note} onNote={onNote} fieldRef={evidence} />
        <StudyAccordion
          items={[
            { id: 'transfer', title: 'Transfer question', body: <p>{current.transfer}</p> },
            {
              id: 'related',
              title: 'Related lessons and practice',
              body: (
                <ul className="workbench-related">
                  {current.goals.map((id) => (
                    <li key={id}>
                      <Button className="overview-link" onClick={() => onGo('lesson/' + id)}>
                        {lessonTitles[id] || id}
                      </Button>
                      <Button
                        className="overview-link"
                        aria-label={'Practice questions for ' + (lessonTitles[id] || id)}
                        onClick={() => onPractice(id)}
                      >
                        Practise
                      </Button>
                    </li>
                  ))}
                </ul>
              ),
            },
            {
              id: 'source',
              title: 'Source and sharing',
              body: (
                <>
                  <a
                    className="reference-link"
                    href={current.link}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Source on GitHub <ExternalLink size={15} aria-hidden="true" />
                  </a>
                  <ExerciseLink key={current.id} id={current.id} />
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
                </>
              ),
            },
          ]}
        />
        <GitHubConnection />
        <GitEditor />
        <nav className="workbench-order" aria-label="Assignment reading order">
          <Button
            type="button"
            disabled={!previous}
            onClick={() => previous && onGo('workbench/' + previous.id)}
          >
            Previous assignment
          </Button>
          <Button
            type="button"
            disabled={!next}
            onClick={() => next && onGo('workbench/' + next.id)}
          >
            Next assignment
          </Button>
        </nav>
      </article>
    </div>
  );
}

/** Copy the current reading route, with manual copy available when blocked. */
function ExerciseLink({ id }: { id: string }) {
  const [status, setStatus] = useState('');
  const [manualLink, setManualLink] = useState('');
  return (
    <div>
      <div className="row">
        <Button
          type="button"
          onClick={async () => {
            const url = assignmentUrl(window.location.href, id);
            try {
              await navigator.clipboard.writeText(url);
              setManualLink('');
              setStatus('Exercise link copied.');
            } catch {
              setManualLink(url);
              setStatus('Clipboard unavailable. Copy the exercise link below.');
            }
          }}
        >
          Copy exercise link
        </Button>
        <output>{status}</output>
      </div>
      {manualLink && (
        <label>
          Exercise link
          <input readOnly value={manualLink} onFocus={(event) => event.target.select()} />
        </label>
      )}
    </div>
  );
}

/** A note is private learning evidence, not a result emitted by the exercise. */
function WorkbenchNotes({
  initial,
  onNote,
  fieldRef,
}: {
  initial: string;
  fieldRef: Ref<HTMLTextAreaElement>;
  onNote: (value: string) => boolean;
}) {
  const [value, setValue] = useState(initial);
  const [savedValue, setSavedValue] = useState(initial);
  const [status, setStatus] = useState('');
  const dirty = savedValue !== value;
  const templated = insertEvidenceTemplate(value);
  return (
    <form
      className="workbench-proof"
      onSubmit={(event) => {
        event.preventDefault();
        if (onNote(value)) {
          setSavedValue(value);
          setStatus('Study note saved.');
        } else {
          setStatus('Could not save. Keep this page open and try again.');
        }
      }}
    >
      <h3>
        <ClipboardCheck size={18} /> Your evidence
      </h3>
      <label htmlFor="evidence">Prediction, commands and observation</label>
      <textarea
        id="evidence"
        ref={fieldRef}
        value={value}
        maxLength={EVIDENCE_LIMIT}
        aria-describedby="evidence-length evidence-state"
        onChange={(event) => {
          setValue(event.target.value);
          setStatus('');
        }}
        placeholder="What did you expect? What happened? How do you explain it?"
      />
      <p className="muted" id="evidence-length">
        {value.length.toLocaleString('en')} / {EVIDENCE_LIMIT.toLocaleString('en')} characters
      </p>
      <output id="evidence-state">
        {dirty ? 'Unsaved changes. Save before leaving this assignment.' : 'No unsaved changes.'}
      </output>
      <p className="muted">
        <BookOpen size={15} /> Private study note, not a GitHub comment. Do not enter secrets.
      </p>
      <div className="row">
        <Button
          type="button"
          disabled={templated === null}
          onClick={() => {
            if (templated !== null) {
              setValue(templated);
              setStatus('Evidence template added. Save to keep it.');
            }
          }}
        >
          Insert evidence template
        </Button>
        <Button className="primary" type="submit">
          Save study note
        </Button>
        <output>{status}</output>
      </div>
    </form>
  );
}
