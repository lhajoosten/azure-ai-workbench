/** Put the lesson’s mental model and practical action ahead of optional reference depth. */
import { BookOpen, Clock3, ExternalLink, FlaskConical, ShieldAlert } from 'lucide-react';
import type { LessonProps } from './model.ts';
import { Badge, Button, Card, Separator, StudyAccordion } from './components/study-primitives';
export function LessonReader(p:LessonProps){
  return <div className="reader">
    <div className="reader-header">
      <button type="button" className="text-button back-link" onClick={()=>p.onGo('knowledge')}>Alle lessen</button>
      <div className="row reader-meta"><Badge>{p.id}</Badge><span>{p.service}</span><span className="row"><Clock3 size={15}/>15–30 min</span>{p.read&&<Badge>Gelezen</Badge>}</div>
      <h1>{p.title}</h1>
      <p className="reader-deck">Begrijp het mechanisme, toets je keuze en leg uit op welk signaal je vertrouwt.</p>
    </div>
    <div className="reader-layout">
      <article className="reader-paper">
        <section><span className="reader-kicker">01 · Begrijpen</span><h2>Het mental model</h2><p className="lead">{p.model}</p></section>
        <Separator/>
        <section><span className="reader-kicker">02 · Toepassen</span><h2>Hoe het werkt</h2><p>{p.technical}</p></section>
        <div className="reader-callout"><ShieldAlert size={20}/><div><h3>Valkuil</h3><p>{p.pitfall}</p></div></div>
        <section className="reader-exercise"><span className="reader-kicker">03 · Aantonen</span><h2><FlaskConical size={20}/> Jouw minichallenge</h2><p>{p.practical}</p></section>
        <StudyAccordion items={[{id:'reflect',title:'Reflectievragen',body:<ul><li>Welk signaal zou je voorspelling ondersteunen?</li><li>Welk alternatief sluit je uit, en op basis waarvan?</li><li>Welke meting zou je beslissing kunnen weerleggen?</li></ul>}]}/>
        <div className="reader-actions"><Button className="primary" onClick={p.onPractice}>Start kennischeck</Button><Button onClick={p.onRead} disabled={p.read}>{p.read?'Gelezen opgeslagen':'Markeer als gelezen'}</Button></div>
      </article>
      <Card className="reader-reference"><span className="stat-icon"><BookOpen size={19}/></span><h2>Bij de hand</h2><p className="muted">Officiële gids en een logische vervolgstap.</p><Button asChild className="reference-link"><a href={p.source} target="_blank" rel="noopener noreferrer">Microsoft Learn <ExternalLink size={15}/></a></Button>{p.next&&<><Separator/><span className="reader-kicker">Volgende les</span><Button className="reference-link" onClick={()=>p.next&&p.onGo('lesson/'+p.next.id)}>{p.next.title}</Button></>}{p.workbench&&<><Separator/><span className="reader-kicker">Praktijkkoppeling</span><Button className="reference-link" onClick={()=>p.workbench&&p.onGo('workbench/'+p.workbench.id)}>{p.workbench.id} · Workbench</Button></>}</Card>
    </div>
  </div>;
}
