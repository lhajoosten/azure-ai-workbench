import { BookOpen, ClipboardCheck } from 'lucide-react';

import { Button, Progress } from './components/study-primitives';
import { percentage } from './domain';
import type { DashboardProps, Navigate } from './model';

/** Describe the actual next activity, rather than a generic welcome for every learner. */
function NextActivity({
  diagnostic,
  diagnosticN,
  inProgress,
  recommendation,
  onGo,
}: Pick<DashboardProps, 'diagnostic' | 'diagnosticN' | 'inProgress' | 'recommendation' | 'onGo'>) {
  const [label, route] = recommendation;
  const isDiagnostic = !diagnostic;
  const heading = isDiagnostic ? 'Diagnostic assessment' : label;
  const action = isDiagnostic ? label : 'Open lesson';
  const explanation = isDiagnostic
    ? inProgress
      ? 'Resume your saved attempt. Feedback appears after you submit.'
      : 'Take the baseline assessment to find which Azure topics need your time.'
    : 'Revisit the concept, then test it in a different scenario.';
  const Icon = isDiagnostic ? ClipboardCheck : BookOpen;

  return (
    <section className="overview-next" aria-labelledby="next-activity-title">
      <div className="overview-label">
        <Icon size={15} aria-hidden="true" />
        {isDiagnostic ? 'Assessment' : 'Lesson'} / Up next
      </div>
      <h2 id="next-activity-title">{heading}</h2>
      <p>{explanation}</p>
      <div className="overview-next-actions">
        <Button className="primary overview-action" onClick={() => onGo(route)}>
          {action}
        </Button>
        {isDiagnostic && <span className="overview-caption">{diagnosticN} questions</span>}
      </div>
    </section>
  );
}

/** Keep progress measures separate: a read lesson is not evidence of mastery. */
function StudyStatus({
  done,
  total,
  diagnostic,
  inProgress,
  due,
  onGo,
}: Pick<DashboardProps, 'done' | 'total' | 'diagnostic' | 'inProgress' | 'due' | 'onGo'>) {
  return (
    <section className="overview-status" aria-labelledby="study-status-title">
      <div className="overview-section-header">
        <h2 id="study-status-title">Study status</h2>
        <TextAction label="Details" route="progress" onGo={onGo} />
      </div>
      <div className="overview-count">
        <strong>{done}</strong>
        <span> / {total} lessons read</span>
      </div>
      <Progress value={percentage(done, total)} label="Lessons read" />
      <dl className="overview-facts">
        <div>
          <dt>Diagnostic</dt>
          <dd>
            {diagnostic
              ? diagnostic.correct + ' / ' + diagnostic.total + ' correct'
              : inProgress
                ? 'In progress'
                : 'Not started'}
          </dd>
        </div>
        <div>
          <dt>Review due</dt>
          <dd>
            {due === 0 ? (
              'None'
            ) : (
              <Button className="overview-link" onClick={() => onGo('cards')}>
                {due} {due === 1 ? 'concept' : 'concepts'}{' '}
              </Button>
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}

function TextAction({ label, route, onGo }: { label: string; route: string; onGo: Navigate }) {
  return (
    <Button className="overview-link" onClick={() => onGo(route)}>
      {label}
    </Button>
  );
}

/** Scannable study console, using the existing router and persisted progress. */
export function Dashboard(props: DashboardProps) {
  const { domains, onGo, planned, weeks } = props;

  return (
    <div className="overview">
      <div className="overview-heading">
        <div className="overview-label">
          Certification workspace <span aria-hidden="true">/</span> AI-200
        </div>
        <h1>Study overview</h1>
        <p>Prepare for the Microsoft Azure AI Cloud Developer exam.</p>
      </div>

      <div className="overview-lead">
        <NextActivity {...props} />
        <StudyStatus {...props} />
      </div>

      <section className="overview-section" aria-labelledby="study-plan-title">
        <div className="overview-section-header">
          <div>
            <h2 id="study-plan-title">Learning path</h2>
            <p className="overview-caption">
              {weeks.length} weeks · {weeks.reduce((sum, week) => sum + week.sessions, 0)} study
              sessions
            </p>
          </div>
          <TextAction
            label={planned ? 'Open plan' : 'Set study dates'}
            route={planned ? 'path' : 'path/plan'}
            onGo={onGo}
          />
        </div>
        <ol className="overview-weeks">
          {weeks.map(({ number, title, sessions }) => (
            <li key={number}>
              <Button className="overview-week" onClick={() => onGo('path/' + number)}>
                <span className="overview-week-index">Week {number}</span>
                <strong>{title}</strong>
                <span className="overview-week-meta">{sessions} sessions</span>
              </Button>
            </li>
          ))}
        </ol>
      </section>

      <section className="overview-section" aria-labelledby="exam-domains-title">
        <div className="overview-section-header">
          <div>
            <h2 id="exam-domains-title">Exam domains</h2>
            <p className="overview-caption">Initial evidence is not an exam score.</p>
          </div>
          <TextAction label="All objectives" route="knowledge" onGo={onGo} />
        </div>
        <table className="overview-domain-table">
          <thead>
            <tr>
              <th scope="col">Domain</th>
              <th scope="col">Exam weight</th>
              <th scope="col">Initial evidence</th>
            </tr>
          </thead>
          <tbody>
            {domains.map(({ id, title, weight, proven, total }) => (
              <tr key={id}>
                <th scope="row">{title}</th>
                <td>{weight}</td>
                <td>
                  <span>
                    {proven} / {total} objectives
                  </span>
                  <Progress
                    value={percentage(proven, total)}
                    label={title + ' objectives with initial evidence'}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {props.storage === 'browser' && (
        <p className="overview-caption overview-storage">Progress is saved in this browser.</p>
      )}
    </div>
  );
}
