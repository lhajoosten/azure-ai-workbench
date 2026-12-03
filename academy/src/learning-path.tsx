import { BookOpen, CalendarDays, Check, ChevronDown, ClipboardCheck } from 'lucide-react';
import { useCallback, useState } from 'react';

import { Button, Progress } from './components/study-primitives';
import { percentage } from './domain';
import type { Navigate } from './model';
import {
  countRead,
  recommendedSession,
  reflectionKey,
  sessionDate,
  studySelection,
  studyWeeks,
} from './study-plan';

export interface LearningPathProps {
  readonly route: string;
  readonly start: string;
  readonly reflections: Readonly<Partial<Record<string, string>>>;
  readonly lessons: Readonly<
    Record<string, { readonly title: string; readonly service: string; readonly read: boolean }>
  >;
  readonly onSelect: (selection: ReturnType<typeof studySelection>) => void;
  readonly onGo: Navigate;
  readonly onPractice: (id: string) => void;
  readonly onDate: (value: string) => boolean;
  readonly onReflection: (key: string, value: string) => boolean;
  readonly takeFocus: boolean;
}

/** Edit only the open session. Changes reuse the Academy's existing storage path. */
function Reflection({
  initialValue,
  outcome,
  onChange,
}: {
  initialValue: string;
  outcome: string;
  onChange: (value: string) => boolean;
}) {
  const [value, setValue] = useState(initialValue);
  const [saved, setSaved] = useState<boolean | undefined>(undefined);
  return (
    <details className="learning-disclosure">
      <summary>
        <span>
          Session reflection <small>{value.trim() ? 'Note added' : 'Optional'}</small>
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <label htmlFor="learning-reflection">{outcome}</label>
      <textarea
        id="learning-reflection"
        rows={4}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setSaved(onChange(event.target.value));
        }}
        placeholder="Write what you can explain or do without hints."
      />
      <output className="muted">
        {saved === false
          ? 'Browser storage is unavailable. Export progress before closing.'
          : saved
            ? 'Saved on this device.'
            : 'Notes save as you type.'}
      </output>
    </details>
  );
}

/** Turn the fixed curriculum into a focused view without changing what is studied. */
export function LearningPath(props: LearningPathProps) {
  const [start, setStart] = useState(props.start);
  const [dateSaved, setDateSaved] = useState<boolean | undefined>(undefined);
  const focusHeading = useCallback(
    (heading: HTMLHeadingElement | null) => {
      if (heading && props.takeFocus) heading.focus({ preventScroll: true });
    },
    [props.takeFocus],
  );
  const openDates = props.route === 'path/plan';
  const focusDate = useCallback(
    (field: HTMLInputElement | null) => {
      if (openDates) field?.focus();
    },
    [openDates],
  );
  const evidence = Object.fromEntries(
    Object.entries(props.lessons).map(([id, lesson]) => [id, lesson.read]),
  );
  const [selection, setSelection] = useState(() => studySelection(props.route, evidence));
  const plan = studyWeeks[selection.week] ?? studyWeeks[0];
  const session = plan.sessions[selection.session] ?? plan.sessions[0];
  const key = reflectionKey(selection);
  const objectives = plan.sessions.flatMap((item) => [...item.objectives]);
  const read = countRead(objectives, evidence);
  const nextLesson = session.objectives.find((id) => !evidence[id]);
  const firstLessonId = session.objectives[0];
  const firstLesson = firstLessonId ? props.lessons[firstLessonId] : undefined;
  const review = session.objectives.length === 0;
  const date = sessionDate(start, selection);
  const choose = (next: typeof selection) => {
    setSelection(next);
    props.onSelect(next);
  };
  return (
    <div className="learning-path">
      <div className="learning-path-header">
        <div>
          <div className="overview-label">3 weeks / 15 study sessions</div>
          <h1 tabIndex={-1} ref={focusHeading}>
            Learning Path
          </h1>
          <p>
            Pick a session. Learn the concept, practise it, and record what you can do on your own.
          </p>
        </div>
      </div>
      <fieldset className="learning-weeks">
        <legend className="learning-visually-hidden">Study week</legend>
        {studyWeeks.map((week, index) => (
          <Button
            key={week.title}
            aria-pressed={index === selection.week}
            onClick={() => {
              if (index !== selection.week) choose(recommendedSession(evidence, index));
            }}
          >
            <small>Week {index + 1}</small>
            <strong>{week.title}</strong>
          </Button>
        ))}
      </fieldset>
      <div className="learning-week-heading">
        <div>
          <h2>{plan.title}</h2>
          <p>{plan.description}</p>
        </div>
        <div className="learning-week-progress">
          <span>
            {read} of {objectives.length} lessons read
          </span>
          <Progress
            value={percentage(read, objectives.length)}
            label={plan.title + ' lessons read'}
          />
        </div>
      </div>
      <div className="learning-layout">
        <section className="learning-session-list" aria-labelledby="learning-sessions-title">
          <h3 id="learning-sessions-title">Sessions</h3>
          <ol>
            {plan.sessions.map((item, index) => {
              const complete =
                item.objectives.length > 0 &&
                countRead(item.objectives, evidence) === item.objectives.length;
              return (
                <li key={item.title}>
                  <Button
                    aria-pressed={index === selection.session}
                    aria-label={
                      'Day ' +
                      (index + 1) +
                      ': ' +
                      item.title +
                      (complete ? ', all lessons read' : '')
                    }
                    onClick={() => choose({ week: selection.week, session: index })}
                  >
                    <span className="learning-day-number">Day {index + 1}</span>
                    <strong>{item.title}</strong>
                    {complete && <Check size={14} aria-hidden="true" />}
                  </Button>
                </li>
              );
            })}
          </ol>
        </section>

        <section className="learning-session" aria-labelledby="learning-current-title">
          <div className="overview-label">
            Week {selection.week + 1} / Day {selection.session + 1}
            {date ? ' · ' + date : ''}
          </div>
          <h3 id="learning-current-title">{session.title}</h3>
          <p className="learning-outcome">{session.outcome}</p>
          <div className="learning-primary">
            {nextLesson ? (
              <Button className="primary" onClick={() => props.onGo('lesson/' + nextLesson)}>
                <BookOpen size={16} aria-hidden="true" /> Open next lesson
              </Button>
            ) : review ? (
              <Button className="primary" onClick={() => props.onGo('exams')}>
                <ClipboardCheck size={16} aria-hidden="true" /> Choose a mock exam
              </Button>
            ) : firstLessonId && firstLesson ? (
              <Button className="primary" onClick={() => props.onPractice(firstLessonId)}>
                Practise {firstLesson.service}
              </Button>
            ) : null}
            {!review && (
              <span className="muted">
                {session.objectives.length} {session.objectives.length === 1 ? 'lesson' : 'lessons'}{' '}
                · 15–30 min each
              </span>
            )}
          </div>
          {!review && (
            <ol className="learning-lessons" aria-label="Lessons in this session">
              {session.objectives.map((id) => {
                const lesson = props.lessons[id];
                if (!lesson) return null;
                return (
                  <li key={id}>
                    <Button className="learning-lesson" onClick={() => props.onGo('lesson/' + id)}>
                      <span className="learning-lesson-meta">{lesson.service}</span>
                      <strong>{lesson.title}</strong>
                      {lesson.read && (
                        <span className="learning-read">
                          <Check size={14} aria-hidden="true" /> Read
                        </span>
                      )}
                    </Button>
                    <Button
                      className="overview-link"
                      aria-label={'Practise ' + lesson.title}
                      onClick={() => props.onPractice(id)}
                    >
                      Practise
                    </Button>
                  </li>
                );
              })}
            </ol>
          )}
          <Reflection
            key={key}
            initialValue={props.reflections[key] ?? ''}
            outcome={session.outcome}
            onChange={(value) => props.onReflection(key, value)}
          />
        </section>
      </div>
      <details className="learning-disclosure learning-schedule" open={openDates}>
        <summary>
          <span>
            <CalendarDays size={16} aria-hidden="true" /> Study dates{' '}
            <small>{start ? 'Start date set' : 'Not set'}</small>
          </span>
          <ChevronDown size={16} aria-hidden="true" />
        </summary>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const field = event.currentTarget.elements.namedItem('start');
            if (!(field instanceof HTMLInputElement)) return;
            setStart(field.value);
            setDateSaved(props.onDate(field.value));
          }}
        >
          <label htmlFor="learning-start">Plan start date</label>
          <div className="row">
            <input
              id="learning-start"
              name="start"
              type="date"
              defaultValue={start}
              ref={focusDate}
            />
            <Button type="submit">Save date</Button>
          </div>
          <output className="muted">
            {dateSaved === false
              ? 'Browser storage is unavailable. Export progress before closing.'
              : dateSaved
                ? 'Study dates updated. No calendar events were created.'
                : 'Dates are for planning only. No calendar events are created.'}
          </output>
        </form>
      </details>
    </div>
  );
}
