/** Put the lesson’s mental model and practical action ahead or optional reference depth. */
import { BookOpen, Clock3, ExternalLink, FlaskConical, ShieldAlert } from 'lucide-react';
import type { LessonProps } from './model.ts';
import { Badge, Button, Card, Separator, StudyAccordion } from './components/study-primitives';
export function LessonReader(p: LessonProps) {
  return (
    <div className="reader">
      <div className="reader-header">
        <button type="button" className="text-button back-link" onClick={() => p.onGo('knowledge')}>
          All lessons
        </button>
        <div className="row reader-meta">
          <Badge>{p.id}</Badge>
          <span>{p.service}</span>
          <span className="row">
            <Clock3 size={15} />
            15–30 min
          </span>
          {p.read && <Badge>Read</Badge>}
        </div>
        <h1>{p.title}</h1>
        <p className="reader-deck">
          Understand the mechanism, test your choice, and explain which signal you trust.
        </p>
      </div>
      <div className="reader-layout">
        <article className="reader-paper">
          <section>
            <span className="reader-kicker">01 · Understand</span>
            <h2>Mental model</h2>
            <p className="lead">{p.model}</p>
          </section>
          <Separator />
          <section>
            <span className="reader-kicker">02 · Apply</span>
            <h2>How it works</h2>
            <p>{p.technical}</p>
          </section>
          <div className="reader-callout">
            <ShieldAlert size={20} />
            <div>
              <h3>Common pitfall</h3>
              <p>{p.pitfall}</p>
            </div>
          </div>
          <section className="reader-exercise">
            <span className="reader-kicker">03 · Prove it</span>
            <h2>
              <FlaskConical size={20} /> Your mini challenge
            </h2>
            <p>{p.practical}</p>
          </section>
          <StudyAccordion
            items={[
              {
                id: 'reflect',
                title: 'Reflection prompts',
                body: (
                  <ul>
                    <li>What signal would support your prediction?</li>
                    <li>Which alternative would you rule out, and why?</li>
                    <li>Which measurement could disprove your decision?</li>
                  </ul>
                ),
              },
            ]}
          />
          <div className="reader-actions">
            <Button className="primary" onClick={p.onPractice}>
              Start knowledge check
            </Button>
            <Button onClick={p.onRead} disabled={p.read}>
              {p.read ? 'Marked as read' : 'Mark as read'}
            </Button>
          </div>
        </article>
        <Card className="reader-reference">
          <span className="stat-icon">
            <BookOpen size={19} />
          </span>
          <h2>References</h2>
          <p className="muted">Official documentation and a useful next step.</p>
          <Button asChild className="reference-link">
            <a href={p.source} target="_blank" rel="noopener noreferrer">
              Microsoft Learn <ExternalLink size={15} />
            </a>
          </Button>
          {p.next && (
            <>
              <Separator />
              <span className="reader-kicker">Next lesson</span>
              <Button
                className="reference-link"
                onClick={() => p.next && p.onGo('lesson/' + p.next.id)}
              >
                {p.next.title}
              </Button>
            </>
          )}
          {p.workbench && (
            <>
              <Separator />
              <span className="reader-kicker">Related exercise</span>
              <Button
                className="reference-link"
                onClick={() => p.workbench && p.onGo('workbench/' + p.workbench.id)}
              >
                {p.workbench.id} · Workbench
              </Button>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
