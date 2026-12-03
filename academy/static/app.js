'use strict';
const A = window.ACADEMY;
const $ = (s) => document.querySelector(s);
const e = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const nav = [
  ['home', 'Overview'],
  ['path', 'Learning Path'],
  ['knowledge', 'Knowledge Base'],
  ['workbench', 'Workbench'],
  ['labs', 'Practice Labs'],
  ['practice', 'Question Bank'],
  ['cards', 'Flashcards'],
  ['arch', 'Architecture'],
  ['incidents', 'Troubleshooting'],
  ['exams', 'Mock Exams'],
  ['errors', 'Error Journal'],
  ['progress', 'Progress'],
];
const domains = {
  C: ['Containers', '20–25%', 1],
  D: ['AI Data & Retrieval', '25–30%', 2],
  I: ['Service Integration', '20–25%', 3],
  S: ['Security & Reliability', '20–25%', 3],
};
const objectives = Object.fromEntries(A.objectives.map((o) => [o[0], o]));
const bank = Object.fromEntries([...A.diagnostic, ...A.bank].map((q) => [q.id, q]));
// Keep the original persistence key so the English release can resume existing sessions.
const key = 'luc-ai200-study-v1';
const blank = () => ({
  version: 1,
  attempts: [],
  read: {},
  labs: {},
  drafts: {},
  checks: {},
  reflections: {},
  reviews: {},
  results: [],
  start: '',
  theme: '',
  palette: 'indigo',
  bookmarks: {},
  practiceSettings: { objective: '', difficulty: '', history: 'all' },
  session: null,
});
let storage = 'browser',
  sync = null,
  quizProps = null,
  lessonProps = null,
  workbenchProps = null,
  s = blank(),
  warning = '',
  route = 'home',
  filter = '',
  query = '',
  flash = 'C1',
  lastPractice = null,
  locked = false;
try {
  s = Object.assign(blank(), JSON.parse(localStorage.getItem(key) || '{}'));
} catch {
  warning = 'Could not read local progress.';
}

function save() {
  try {
    localStorage.setItem(key, JSON.stringify(s));
    sync?.schedule();
    return true;
  } catch {
    warning = 'Browser storage is unavailable. Export your progress before closing this tab.';
    sync?.schedule();
    return false;
  }
}

function theme() {
  document.documentElement.dataset.palette = ['indigo', 'moon', 'sage'].includes(s.palette)
    ? s.palette
    : 'indigo';
  document.documentElement.dataset.theme =
    s.theme === 'dark' || s.theme === 'light'
      ? s.theme
      : matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
}
theme();
readPracticeSettings();

function readPracticeSettings() {
  s.practiceSettings = window.AcademyPractice.restorePracticeSettings(
    s.practiceSettings,
    Object.keys(objectives),
  );
  s.bookmarks = Object.fromEntries(
    Object.entries(s.bookmarks || {}).filter(([id, value]) => bank[id] && value === true),
  );
  filter = s.practiceSettings.objective;
}

function button(label, action, v = '', cls = '') {
  return (
    '<button type="button" class="' +
    cls +
    '" data-act="' +
    action +
    '" data-val="' +
    e(v) +
    '">' +
    e(label) +
    '</button>'
  );
}

function pagetitle(k, t, d = '') {
  return (
    '<div class="eyebrow">' + e(k) + '</div><h1>' + e(t) + '</h1><p class="muted">' + e(d) + '</p>'
  );
}

function card(x) {
  return '<article class="card">' + x + '</article>';
}

function sec(t, x) {
  return '<section class="section"><h2>' + e(t) + '</h2>' + x + '</section>';
}

function grid(a) {
  return '<div class="grid">' + a.join('') + '</div>';
}

function pct(a, b) {
  return b ? Math.round((a / b) * 100) : 0;
}

function source(o) {
  return (
    '<a target="_blank" rel="noopener noreferrer" href="' +
    e(objectives[o][3]) +
    '">Microsoft Learn · ' +
    e(objectives[o][1]) +
    '</a>'
  );
}
const dueDays = [1, 3, 7, 14],
  day = 86400000;

function evidence(o) {
  return s.attempts.filter((x) => bank[x.id]?.o === o);
}

function level(o) {
  const a = evidence(o),
    successes = a.filter((x) => x.ok && x.conf === 3 && !x.hints),
    ids = new Set(successes.map((x) => x.id)),
    lesson = s.read[o],
    lab = A.labs.some((l) => l.objectives?.includes(o) && s.labs[l.id] === 'verified');
  if (
    ids.size >= 3 &&
    lab &&
    Math.max(...successes.map((x) => x.at)) - Math.min(...successes.map((x) => x.at)) >= 7 * day
  )
    return 4;
  if (ids.size >= 2 && lab) return 3;
  if (a.some((x) => x.ok) || lab) return 2;
  if (lesson || a.length) return 1;
  return 0;
}
const levels = ['Not started', 'Introduced', 'Developing', 'Proficient', 'Mastered'];

function recommendation() {
  if (!s.results.some((r) => r.type === 'diagnostic'))
    return s.session?.type === 'diagnostic'
      ? ['Resume diagnostic', 'session']
      : ['Start the diagnostic', 'diag'];
  const review = A.objectives.find((o) => s.reviews[o[0]]?.due <= Date.now());
  if (review) return ['Review ' + review[1], 'lesson/' + review[0]];
  const sorted = A.objectives.slice().sort((a, b) => {
    function rank(o) {
      const x = evidence(o[0]).slice(-5);
      return (
        level(o[0]) * 10 + (x.length ? x.filter((y) => y.ok && y.conf > 1).length / x.length : 0.3)
      );
    }
    return rank(a) - rank(b);
  });
  return ['Practice ' + sorted[0][1], 'lesson/' + sorted[0][0]];
}

function dashboard() {
  return '<div id="react-dashboard"></div>';
}

// Use the same weeks in the overview and the detailed curriculum.
const studyWeeks = [
  { title: 'Cloud Infrastructure', days: ['C1 C2', 'C3', 'C4 C5', 'C6', 'C7'] },
  { title: 'AI Data & Retrieval', days: ['D1 D2', 'D3 D4', 'D5 D6 D10', 'D7 D8 D9', 'D11 D12'] },
  { title: 'Integration & Reliability', days: ['I1 I2', 'I3 I4', 'S1 S2', 'S3 S4', 'review'] },
];

function path() {
  return (
    pagetitle(
      'DECEMBER · 15 SESSIONS',
      'Learning Path',
      'Each study day: 10 minutes of review, 15–30 minutes per lesson, one lab step or scenario, three practice questions and a short reflection. Adjust the sequence to your evidence, not the calendar.',
    ) +
    '<div class="card row"><label>Start date (personal study plan) <input id="start" type="date" value="' +
    e(s.start) +
    '"></label><span class="muted">This does not create a calendar event.</span></div>' +
    studyWeeks
      .map(
        ({ title, days }, w) =>
          '<section class="section" aria-labelledby="study-week-' +
          (w + 1) +
          '">' +
          '<h2 id="study-week-' +
          (w + 1) +
          '" tabindex="-1">Week ' +
          (w + 1) +
          ' · ' +
          e(title) +
          '</h2>' +
          '<div class="card timeline">' +
          days
            .map((line, i) => {
              const d = s.start
                ? new Date(Date.parse(s.start + 'T12:00:00') + (7 * w + i) * day)
                : null;
              return (
                '<div><strong>Day ' +
                (i + 1) +
                (d
                  ? ' · ' + e(d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))
                  : '') +
                '</strong><div class="row">' +
                (line === 'review'
                  ? button('Mock exam and focused review', 'go', 'exams')
                  : line
                      .split(' ')
                      .map((o) => button(objectives[o][2], 'go', 'lesson/' + o))
                      .join('')) +
                '</div><label>Reflection <input data-ref="' +
                w +
                '-' +
                i +
                '" placeholder="What did I demonstrate independently?" value="' +
                e(s.reflections[w + '-' + i] || '') +
                '"></label></div>'
              );
            })
            .join('') +
          '</div></section>',
      )
      .join('')
  );
}

function matrix() {
  return (
    pagetitle(
      'OFFICIAL BLUEPRINT',
      'Knowledge Base',
      'The matrix maps all 27 objectives in the current study guide. Descriptions are paraphrased.',
    ) +
    '<div class="row"><a href="https://learn.microsoft.com/en-us/training/courses/ai-200t00">AI-200T00-A</a><a href="https://learn.microsoft.com/en-us/credentials/certifications/exams/ai-200">Exam details, Sandbox and Practice Assessment</a></div>' +
    sec(
      'Traceability matrix',
      '<div class="card table"><table><thead><tr><th>Objective</th><th>Lesson</th><th>Exercise</th><th>Assessment</th></tr></thead><tbody>' +
        A.objectives
          .map((o) => {
            const lab = A.labs.find((l) => l.objectives?.includes(o[0])),
              qs = [...A.diagnostic, ...A.bank].filter((q) => q.o === o[0]);
            return (
              '<tr><td><strong>' +
              o[0] +
              ' · ' +
              e(o[1]) +
              '</strong><br>' +
              e(o[2]) +
              '</td><td>' +
              button(A.lessons[o[0]] ? 'Open lesson' : 'Lesson planned', 'go', 'lesson/' + o[0]) +
              '</td><td>' +
              button(
                lab ? lab.id : 'Mini challenge',
                'go',
                lab ? 'lab/' + lab.id : 'lesson/' + o[0],
              ) +
              '</td><td>' +
              qs.length +
              ' questions ' +
              button('Practice', 'practice', o[0]) +
              '</td></tr>'
            );
          })
          .join('') +
        '</tbody></table></div>',
    )
  );
}

function relatedWorkbench(id) {
  return A.workbench.find((x) => x.goals.includes(id));
}

function jumpPractice(id) {
  setPracticeSettings({ objective: id, difficulty: '', history: 'all' });
  query = '';
  go('practice');
  newQuestion();
}

function lesson(id) {
  const o = objectives[id];
  if (!o) return matrix();
  const l = A.lessons[id];
  if (!l) return pagetitle(o[0], o[2], 'This lesson has not been added yet.') + source(id);
  const [model, technical, pitfall, practical] = l;
  const next = A.objectives[A.objectives.findIndex((x) => x[0] === id) + 1];
  lessonProps = {
    id,
    title: o[2],
    service: o[1],
    source: o[3],
    model,
    technical,
    pitfall,
    practical,
    next: next ? { id: next[0], title: next[2] } : undefined,
    read: Boolean(s.read[id]),
    workbench: relatedWorkbench(id),
    onGo: go,
    onRead: () => {
      s.read[id] = Date.now();
      save();
      render();
    },
    onPractice: () => jumpPractice(id),
  };
  return '<div id="react-lesson"></div>';
}

function workbench(id) {
  const assignments = A.workbench;
  const current = assignments.find((x) => x.id === id) || assignments[0];
  if (!current) return pagetitle('PRACTICE PROJECT', 'Workbench', 'No linked exercises yet.');
  const draftKey = 'workbench:' + current.id;
  workbenchProps = {
    assignments,
    current,
    note: s.drafts[draftKey] || '',
    lessonTitles: Object.fromEntries(A.objectives.map((o) => [o[0], o[2]])),
    onPractice: jumpPractice,
    onGo: go,
    onNote: (value) => {
      s.drafts[draftKey] = value;
      return save();
    },
  };
  return '<div id="react-workbench"></div>';
}

function labs() {
  return (
    pagetitle(
      'AZURE-AI-WORKBENCH',
      'Practice Labs',
      'Build a document platform in stages. Start locally or simulate the experiments; the Academy does not provision resources.',
    ) +
    '<div class="card">' +
    button('API', 'flow', 'API') +
    ' ' +
    button('Queue', 'flow', 'Queue') +
    ' ' +
    button('Worker', 'flow', 'Worker') +
    ' ' +
    button('Retrieval', 'flow', 'Retrieval') +
    ' ' +
    button('Observability', 'flow', 'Observability') +
    '<p id="flowText" class="muted">Select a component to see its contract.</p></div>' +
    sec(
      'Cumulative assignments',
      grid(
        A.labs.map((l) =>
          card(
            '<span class="pill">' +
              e(l.id) +
              ' · ' +
              e(l.minutes) +
              ' min</span><h3>' +
              e(l.title) +
              '</h3><p>' +
              e(l.context) +
              '</p>' +
              button('Open lab', 'go', 'lab/' + l.id),
          ),
        ),
      ),
    ) +
    '<p><a href="https://github.com/lhajoosten/azure-ai-workbench">Open the practice repository</a></p>'
  );
}

function lab(id) {
  const l = A.labs.find((x) => x.id === id);
  if (!l) return labs();
  const list = (x) =>
    Array.isArray(x)
      ? '<ul>' + x.map((a) => '<li>' + e(a) + '</li>').join('') + '</ul>'
      : '<p>' + e(x) + '</p>';
  return (
    pagetitle(id + ' · ' + l.minutes + ' MIN', l.title, l.context) +
    card(
      [
        ['Learning objectives', l.objectives?.map((x) => objectives[x]?.[2] || x)],
        ['Task, constraints and deliverables', l.task],
        ['Acceptance criteria', l.acceptance],
        ['Validation', l.validation],
        ['Reflection', l.reflection],
        ['Cost risk', l.cost],
        ['Cleanup', l.cleanup],
      ]
        .map(([k, v]) => '<h2>' + e(k) + '</h2>' + list(v))
        .join('') +
        hints(l.hints) +
        '<p>' +
        (l.objectives || [])
          .filter((x) => objectives[x])
          .map((x) => source(x))
          .join(' · ') +
        '</p><label>Your evidence (no secrets)<textarea data-draft="' +
        e(id) +
        '">' +
        e(s.drafts[id] || '') +
        '</textarea></label><div class="row">' +
        button('Save my evidence', 'labstate', id, 'primary') +
        '<span class="muted">' +
        (s.labs[id] ? 'Self-reported; Azure was not automatically verified' : 'No evidence yet') +
        '</span></div>',
    )
  );
}

function hints(a) {
  return (Array.isArray(a) ? a : [])
    .map(
      (v, i) =>
        '<details><summary>Hint ' +
        (i + 1) +
        ' · ' +
        ['Conceptual', 'Directional', 'Diagnostic', 'Guided resolution'][i % 4] +
        '</summary><p>' +
        e(v) +
        '</p></details>',
    )
    .join('');
}

function shuffle(a) {
  return a
    .map((v) => [Math.random(), v])
    .sort((a, b) => a[0] - b[0])
    .map((x) => x[1]);
}

function start(type, ids, mins = 0, label = '') {
  if (s.session) {
    route = 'session';
    render();
    return;
  }
  if (!ids.length) return;
  s.session = {
    type,
    ids,
    i: 0,
    answers: {},
    marks: {},
    orders: {},
    started: Date.now(),
    end: mins ? Date.now() + mins * 60000 : null,
    unseen: ids.every((id) => !s.attempts.some((a) => a.id === id) && !s.session?.ids.includes(id)),
    label,
  };
  ids.forEach((id) => (s.session.orders[id] = shuffle(bank[id].options.map((_, i) => i))));
  save();
  go('session');
}

function form(q, order, answer = {}, practice = false) {
  quizProps = { q, order, answer, practice, onSubmit: submit };
  return '<div id="react-quiz"></div>';
}

function isCorrect(q, v) {
  return window.academyUI.scoreAnswer(q, v);
}

function record(q, v, c, hint, kind, elapsedMs) {
  const ok = isCorrect(q, v),
    now = Date.now(),
    prev = s.reviews[q.o],
    stage =
      ok && c > 1 && !hint
        ? Math.min(prev?.due <= now ? prev.stage + 1 : (prev?.stage ?? 0), 3)
        : 0;
  s.attempts.push({
    id: q.id,
    v,
    conf: c,
    hints: hint,
    ok,
    kind,
    at: now,
    ...(elapsedMs == null ? {} : { elapsedMs }),
  });
  s.reviews[q.o] = { stage, due: now + dueDays[stage] * day };
  return ok;
}

function startDiag() {
  return (
    pagetitle(
      'BASELINE',
      'Diagnostic assessment',
      A.diagnostic.length +
        ' original questions. Take them in blocks of eight if you prefer. Answers and explanations stay hidden until you submit. Your results guide your next activity.',
    ) +
    card(
      '<p>There is no time limit. Rate your confidence honestly: a correct guess is not the same as an answer you can explain.</p>' +
        button(
          s.session ? 'Resume active assessment' : 'Start diagnostic',
          s.session ? 'go' : 'diag',
          'session',
          'primary',
        ),
    )
  );
}

function session() {
  const t = s.session;
  if (!t) return startDiag();
  const q = bank[t.ids[t.i]],
    answered = Object.keys(t.answers).length,
    total = t.ids.length;
  const kind =
    t.type === 'diagnostic'
      ? 'Diagnostic'
      : t.type === 'learning'
        ? 'Learning Mode'
        : 'Exam Simulation';
  const subtitle =
    t.type === 'learning'
      ? 'You get feedback after each submitted answer.'
      : 'Feedback and answers stay hidden until you submit.';
  const buttons = t.ids
    .map(
      (id, i) =>
        '<button type="button" class="' +
        (t.answers[id] ? 'answered ' : '') +
        (t.marks[id] ? 'marked ' : '') +
        (i === t.i ? 'active' : '') +
        '" data-act="jump" data-val="' +
        i +
        '" aria-label="Question ' +
        (i + 1) +
        (t.answers[id] ? ', answered' : '') +
        (t.marks[id] ? ', flagged' : '') +
        '" ' +
        (i === t.i ? 'aria-current="step"' : '') +
        '>' +
        (i + 1) +
        '</button>',
    )
    .join('');
  const panel =
    '<main class="assessment-card card" aria-label="Current question"><div class="row spread"><span class="pill">Question ' +
    (t.i + 1) +
    ' of ' +
    total +
    '</span>' +
    button(t.marks[q.id] ? 'Remove flag' : 'Flag question', 'mark', q.id, 'quiet') +
    '</div><h2 class="question">' +
    e(q.stem) +
    '</h2>' +
    form(q, t.orders[q.id], t.answers[q.id]) +
    (t.type === 'learning' && t.answers[q.id]
      ? feedback(q, t.answers[q.id].v) +
        (t.i < total - 1 ? button('Next question', 'jump', t.i + 1) : '')
      : '') +
    (t.type === 'learning'
      ? hints([
          'Which Azure boundary matters here: identity, data, connectivity or compute?',
          'Find the exact service guarantee in the documentation.',
        ]) + source(q.o)
      : '') +
    '</main>';
  const rail =
    '<section class="assessment-rail card" aria-label="Assessment navigation"><h2>Assessment status</h2><p>' +
    answered +
    ' saved of ' +
    total +
    '</p><progress max="' +
    total +
    '" value="' +
    answered +
    '" aria-label="Saved answers"></progress>' +
    (t.end ? '<p role="status" id="clock"></p>' : '') +
    '<details class="question-map" ' +
    (matchMedia('(min-width: 930px)').matches ? 'open' : '') +
    '><summary>Jump to a question</summary><div class="numgrid">' +
    buttons +
    '</div></details><div class="row section">' +
    button('Pause', 'go', 'home') +
    button('Submit assessment', 'finish') +
    '</div></section>';
  return (
    '<div class="assessment"><div class="eyebrow">' +
    e(kind) +
    '</div><h1>' +
    e(assessmentTitle(t, 'Diagnostic assessment')) +
    '</h1><p class="muted">' +
    e(subtitle) +
    '</p><div class="assessment-layout">' +
    panel.replace('<main', '<section').replace('</main>', '</section>') +
    rail +
    '</div></div>'
  );
}

function finish(force = false) {
  const t = s.session;
  if (!t) return;
  const unanswered = t.ids.length - Object.keys(t.answers).length;
  if (!force && unanswered && !confirm(unanswered + ' questions are unanswered. Submit anyway?'))
    return;
  const rows = t.ids.map((id) => {
    const a = t.answers[id] || { v: [], conf: 1 };
    return { id, v: a.v, conf: a.conf, ok: record(bank[id], a.v, a.conf, 0, t.type) };
  });
  const r = {
    type: t.type,
    label: t.label,
    unseen: t.unseen,
    rows,
    correct: rows.filter((x) => x.ok).length,
    total: rows.length,
    at: Date.now(),
  };
  s.results.push(r);
  s.session = null;
  save();
  go('result/' + (s.results.length - 1));
}

function feedback(q, v) {
  const ok = isCorrect(q, v);
  return (
    '<div class="feedback"><strong class="' +
    (ok ? 'ok' : 'bad') +
    '">' +
    (ok ? 'Correct' : 'Not correct') +
    '</strong><p>Correct answer: ' +
    q.correct
      .map((i, j) => (q.pairs ? e(q.pairs[j]) + ': ' : '') + e(q.options[i]))
      .join(q.format === 'ordering' ? ' → ' : ' · ') +
    '</p><p>' +
    e(q.explain) +
    '</p>' +
    source(q.o) +
    '</div>'
  );
}

function assessmentTitle(a, fallback) {
  return typeof a.label === 'string' && a.label
    ? a.label.replace(/^Proefexamen (?=[0-9]+$)/, 'Mock exam ')
    : fallback;
}

function result(idx) {
  const r = s.results[idx];
  if (!r) return progress();
  const breakdown = Object.entries(domains).map(([id, d]) => {
    const part = r.rows.filter((x) => bank[x.id]?.o[0] === id),
      n = part.filter((x) => x.ok).length;
    return [d[0], n, part.length, pct(n, part.length)];
  });
  const weak = breakdown.slice().sort((a, b) => a[3] - b[3])[0];
  return (
    pagetitle(
      'RESULT · NOT A MICROSOFT SCALED SCORE',
      assessmentTitle(r, 'Diagnostic'),
      r.correct + ' / ' + r.total + ' correct · ' + pct(r.correct, r.total) + '%',
    ) +
    grid(
      breakdown.map((d) =>
        card('<h3>' + e(d[0]) + '</h3><div class="big">' + d[1] + ' / ' + d[2] + '</div>'),
      ),
    ) +
    sec(
      'Improvement plan',
      card(
        '<p>Start with ' +
          e(weak[0]) +
          '. Then revisit any correct guesses in a different scenario. In the next lab, demonstrate how you verify your service choice.</p>' +
          button('Error Journal', 'go', 'errors'),
      ),
    ) +
    sec(
      'Answers',
      r.rows
        .map(
          (x, i) =>
            '<details class="card"><summary>' +
            String(i + 1) +
            '. ' +
            e(bank[x.id]?.stem) +
            '</summary>' +
            feedback(bank[x.id], x.v) +
            '</details>',
        )
        .join(''),
    )
  );
}

function practiceOption(value, label, active) {
  return (
    '<option value="' +
    e(value) +
    '"' +
    (value === active ? ' selected' : '') +
    '>' +
    e(label) +
    '</option>'
  );
}

function eligiblePractice() {
  return window.AcademyPractice.selectPractice(
    A.bank,
    s.attempts,
    s.bookmarks,
    s.practiceSettings,
    query,
    (id) => objectives[id]?.[1] || '',
  );
}

function setPracticeSettings(next) {
  s.practiceSettings = window.AcademyPractice.restorePracticeSettings(
    next,
    Object.keys(objectives),
  );
  filter = s.practiceSettings.objective;
  save();
}

function updatePracticeClock() {
  const target = $('#practice-elapsed');
  if (!target || !lastPractice) return;
  const millis =
    lastPractice.elapsedMs ??
    window.AcademyPractice.practiceElapsed(lastPractice.startedAt, Date.now());
  const seconds = Math.floor(millis / 1000);
  target.textContent =
    'Elapsed ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function practice() {
  const all = eligiblePractice();
  const q = lastPractice && bank[lastPractice.id];
  return (
    pagetitle(
      'PRACTICE BY CONCEPT',
      'Question Bank',
      A.bank.length + ' questions outside the diagnostic · feedback on submission.',
    ) +
    '<div class="card row"><label>Domain or objective <select id="filter"><option value="">All</option>' +
    Object.entries(domains)
      .map(
        ([v, d]) =>
          '<option value="' +
          v +
          '" ' +
          (filter === v ? 'selected' : '') +
          '>' +
          e(d[0]) +
          '</option>',
      )
      .join('') +
    A.objectives
      .map(
        (o) =>
          '<option value="' +
          o[0] +
          '" ' +
          (filter === o[0] ? 'selected' : '') +
          '>' +
          e(o[0] + ' ' + o[2]) +
          '</option>',
      )
      .join('') +
    '</select></label>' +
    '<label>Difficulty <select id="practice-difficulty">' +
    ['']
      .concat(window.AcademyPractice.difficulties)
      .map((level) => practiceOption(level, level || 'All levels', s.practiceSettings.difficulty))
      .join('') +
    '</select></label><label>Review filter <select id="practice-history">' +
    [
      ['all', 'All questions'],
      ['unseen', 'Unseen'],
      ['seen', 'Attempted'],
      ['incorrect', 'Last answer incorrect'],
      ['bookmarked', 'Bookmarked'],
    ]
      .map(([value, label]) => practiceOption(value, label, s.practiceSettings.history))
      .join('') +
    '</select></label><label>Search <input id="query" value="' +
    e(query) +
    '"></label>' +
    button('Next question', 'newq') +
    ' <span class="muted">' +
    all.length +
    ' match</span></div>' +
    sec(
      'Practice question',
      q
        ? card(
            '<span class="pill">' +
              e(q.o + ' · ' + q.difficulty) +
              '</span> ' +
              button(
                s.bookmarks[q.id] ? 'Remove bookmark' : 'Bookmark question',
                'bookmark',
                q.id,
              ) +
              ' <span id="practice-elapsed" class="muted"></span><p class="question">' +
              e(q.stem) +
              '</p>' +
              (lastPractice.answer
                ? feedback(q, lastPractice.answer) +
                  (relatedWorkbench(q.o)
                    ? '<p>' +
                      button(
                        'Practice this in Workbench',
                        'go',
                        'workbench/' + relatedWorkbench(q.o).id,
                      ) +
                      '</p>'
                    : '')
                : form(q, lastPractice.order, {}, true) +
                  hints([
                    'Identify the constraint your answer must satisfy.',
                    'Compare service behavior, configuration and failure modes before choosing.',
                  ])),
          )
        : card(
            '<p>' +
              (all.length
                ? 'Select a topic or load a question.'
                : 'No questions match these filters.') +
              '</p>',
          ),
    )
  );
}

function newQuestion() {
  const all = eligiblePractice();
  const seen = new Set(s.attempts.map((x) => x.id));
  const fresh = all.filter((q) => !seen.has(q.id));
  const pick =
    shuffle(fresh.length ? fresh : all.filter((q) => q.id !== lastPractice?.id))[0] || all[0];
  lastPractice = pick
    ? {
        id: pick.id,
        order: shuffle(pick.options.map((_, i) => i)),
        hints: 0,
        startedAt: Date.now(),
      }
    : null;
  render();
}

function cards() {
  const o = objectives[flash],
    l = A.lessons[flash];
  return (
    pagetitle(
      'ACTIVE RECALL',
      'Flashcards',
      'Explain the concept before flipping the card. Then test your understanding in a new scenario.',
    ) +
    card(
      '<label>Concept <select id="flash">' +
        A.objectives
          .map(
            (y) =>
              '<option value="' +
              y[0] +
              '" ' +
              (flash === y[0] ? 'selected' : '') +
              '>' +
              e(y[0] + ' ' + y[2]) +
              '</option>',
          )
          .join('') +
        '</select></label><h2 class="section">' +
        e(o[2]) +
        '</h2><p>What would you choose and how would you verify it?</p><details><summary>Flip card</summary><p>' +
        e(l?.[0] || 'No card text yet.') +
        '</p></details><div class="row section">' +
        button('Practice in a different scenario', 'practice', flash) +
        button('Next card', 'nextFlash') +
        '</div>',
    )
  );
}

function code(x) {
  return (
    '<pre><code>' +
    e(x).replace(
      /(WARN|ERROR|INFO|HTTP|status|reason|latency)/g,
      '<span class="codekey">$1</span>',
    ) +
    '</code></pre>'
  );
}

function challenges(mode) {
  const a = mode === 'arch' ? A.architecture : A.incidents;
  return (
    pagetitle(
      'SIMULATED · NO AZURE RESOURCES',
      mode === 'arch' ? 'Architecture Challenges' : 'Troubleshooting Academy',
      mode === 'arch'
        ? 'Make your reasoning explicit: compare at least one plausible alternative.'
        : 'Work from symptoms through hypotheses, evidence, root cause, verification and prevention.',
    ) +
    grid(
      a.map((x) =>
        card(
          '<span class="pill">' +
            e(x.objective) +
            '</span><h3>' +
            e(x.title) +
            '</h3><p>' +
            e(x.context) +
            '</p>' +
            button('Open scenario', 'go', 'challenge/' + x.id),
        ),
      ),
    )
  );
}

function challenge(id) {
  const x = [...A.architecture, ...A.incidents].find((y) => y.id === id);
  if (!x) return challenges('incidents');
  return (
    pagetitle('SIMULATION · ' + e(id), x.title, x.context) +
    card(
      code(x.evidence) +
        hints(x.hints) +
        '<label>Your analysis and testable decision<textarea data-draft="' +
        e(id) +
        '">' +
        e(s.drafts[id] || '') +
        '</textarea></label>' +
        button('Save analysis and open rubric', 'rubric', id, 'primary') +
        (s.checks[id]
          ? '<div class="feedback"><h3>Assessment rubric</h3><ul>' +
            x.criteria.map((v) => '<li>' + e(v) + '</li>').join('') +
            '</ul><p>Self-assessment. Share your reasoning with your study coach for feedback.</p>' +
            source(x.objective) +
            '</div>'
          : ''),
    )
  );
}

function exams() {
  return (
    pagetitle(
      '120 MINUTES · PERSONAL SIMULATIONS',
      'Mock Exams',
      'No official questions, score or fixed Microsoft question count. Choose Learning Mode or Exam Simulation.',
    ) +
    (s.session ? card(button('Resume active session', 'go', 'session', 'primary')) : '') +
    grid(
      A.exams.map((x, i) =>
        card(
          '<h3>Mock exam ' +
            (i + 1) +
            '</h3><p>' +
            x.length +
            ' questions · weighted by domain · no reuse across mock exams</p><div class="row">' +
            button('Learning Mode', 'exam', i + ':learning') +
            button('Exam Simulation', 'exam', i + ':exam', 'primary') +
            '</div>',
        ),
      ),
    ) +
    (A.exams.length < 5 ? '<p class="muted">Not all five mock exams are available yet.</p>' : '')
  );
}

function errors() {
  const a = s.attempts
    .filter((x) => !x.ok || x.conf === 1)
    .slice()
    .reverse();
  return (
    pagetitle(
      'ADAPTIVE REVIEW',
      'Error Journal',
      'Review mistakes and correct guesses. Try a new scenario instead of memorizing the answer.',
    ) +
    (a.length
      ? a
          .map((x) => {
            const q = bank[x.id];
            if (!q) return '';
            const due = s.reviews[q.o]?.due;
            return (
              '<details class="card"><summary>' +
              e(
                q.o +
                  ' · ' +
                  (x.ok ? 'Correct guess' : q.misconception || 'Knowledge gap') +
                  ' · ' +
                  q.stem,
              ) +
              '</summary><p>Your choice: ' +
              (x.v.map((i) => e(q.options[i])).join(' · ') || 'Unanswered') +
              '</p>' +
              feedback(q, x.v) +
              '<p class="muted">Next review: ' +
              (due ? e(new Date(due).toLocaleDateString('en-GB')) : 'not scheduled') +
              '</p><label>Where did your reasoning go wrong?<textarea data-draft="err-' +
              e(q.id) +
              '">' +
              e(s.drafts['err-' + q.id] || '') +
              '</textarea></label>' +
              button('Practice this concept', 'practice', q.o) +
              '</details>'
            );
          })
          .join('')
      : card('<p>No mistakes or guesses recorded yet.</p>'))
  );
}

function progress() {
  const os = A.objectives,
    covered = os.filter((o) => evidence(o[0]).length).length;
  const mocks = s.results.filter((r) => r.type === 'exam' && r.unseen).slice(-3),
    recent = mocks.slice(-2);
  const averages = Object.entries(domains).map(([id, d]) => {
    let rows = recent.flatMap((x) => x.rows).filter((x) => bank[x.id]?.o[0] === id);
    return {
      n: d[0],
      value: rows.length ? pct(rows.filter((x) => x.ok).length, rows.length) : null,
    };
  });
  const proficiency = os.filter((o) => level(o[0]) >= 3).length;
  const readiness =
    recent.length >= 2 &&
    recent.every((x) => pct(x.correct, x.total) >= 85) &&
    averages.every((x) => x.value >= 80) &&
    covered === os.length &&
    proficiency >= 22
      ? 'Most internal readiness targets met'
      : recent.length < 2
        ? 'Not enough assessment evidence'
        : 'More focused practice needed';
  return (
    pagetitle(
      'EVIDENCE OVER CHECKMARKS',
      'Progress & Readiness',
      'Reading a lesson introduces a topic. Mastery requires repeated correct application and lab evidence.',
    ) +
    grid([
      card(
        '<h2>' +
          e(readiness) +
          '</h2><p>' +
          covered +
          ' / ' +
          os.length +
          ' objectives assessed. ' +
          proficiency +
          ' at proficient level or above.</p>',
      ),
      card(
        '<h2>Mock exams</h2>' +
          averages
            .map(
              (x) =>
                '<div>' + e(x.n) + ': ' + (x.value == null ? 'unknown' : x.value + '%') + '</div>',
            )
            .join('') +
          '<p class="muted">Only first-exposure simulations count here. Targets: 80% per domain and 85% on two different mock exams. These are preparation goals, not a pass probability.</p>',
      ),
      card(
        '<h2>Transfer progress</h2><p>The hosted version saves progress per browser. Export and import to move between devices. The local backend can store progress in SQLite; no cloud sync.</p>' +
          button('Export progress', 'export') +
          ' <label>Import <input type="file" id="import" accept=".json,application/json"></label>',
      ),
    ]) +
    sec(
      'Knowledge heatmap',
      grid(
        os.map((o) => {
          const a = evidence(o[0]);
          return card(
            '<span class="pill">' +
              e(levels[level(o[0])]) +
              '</span><h3>' +
              e(o[0] + ' · ' + o[1]) +
              '</h3><div class="muted">' +
              e(o[2]) +
              '</div><p>' +
              a.length +
              ' attempts · ' +
              a.filter((x) => x.ok).length +
              ' correct</p>' +
              button('Open lesson', 'go', 'lesson/' + o[0]),
          );
        }),
      ),
    ) +
    sec(
      'Assessment history',
      s.results.length
        ? s.results
            .map((r, i) =>
              card(
                e(assessmentTitle(r, 'Diagnostic')) +
                  ' · ' +
                  pct(r.correct, r.total) +
                  '% ' +
                  button('View result', 'go', 'result/' + i),
              ),
            )
            .join('')
        : card('No completed assessments yet.'),
    ) +
    '<div class="section" id="react-local-status"></div>'
  );
}

function go(r) {
  route = r;
  if (location.hash.slice(1) !== r) history.replaceState(null, '', '#' + r);
  render();
  window.scrollTo(0, 0);
  focusRoute();
}

function focusRoute() {
  const [page, detail] = route.split('/');
  const week = page === 'path' && /^[1-3]$/.test(detail) ? $('#study-week-' + detail) : null;
  (week || $('#view')).focus();
}

function render() {
  const [r, k] = route.split('/');
  const f = {
    home: dashboard,
    path,
    knowledge: matrix,
    lesson: () => lesson(k),
    workbench: () => workbench(k),
    labs,
    lab: () => lab(k),
    diag: startDiag,
    session,
    result: () => result(k),
    practice,
    cards,
    arch: () => challenges('arch'),
    incidents: () => challenges('incidents'),
    challenge: () => challenge(k),
    exams,
    errors,
    progress,
  };
  const ui = window.academyUI;
  ui.clear('react-quiz');
  ui.clear('react-dashboard');
  ui.clear('react-lesson');
  ui.clear('react-workbench');
  ui.clear('react-local-status');
  quizProps = null;
  lessonProps = null;
  workbenchProps = null;
  $('#crumb').textContent =
    'Academy / ' +
    (nav.find((x) => x[0] === r)?.[1] ||
      { diag: 'Diagnostic', session: 'Assessment', lesson: 'Lesson', lab: 'Lab', result: 'Result' }[
        r
      ] ||
      'Overview');
  ui.nav({ nav, active: r, onGo: go });
  renderShell();
  $('#view').innerHTML =
    (warning ? '<p class="bad" role="status">' + e(warning) + '</p>' : '') +
    storageBanner() +
    (f[r] || dashboard)();
  if (quizProps) ui.quiz(quizProps);
  if (lessonProps) ui.lesson(lessonProps);
  if (workbenchProps) ui.workbench(workbenchProps);
  if ($('#react-local-status')) ui.localStatus();
  renderDashboard();
  tick();
}

function submit(v, c) {
  if (route === 'session') {
    const t = s.session;
    if (t.end && Date.now() >= t.end) {
      finish(true);
      return;
    }
    t.answers[t.ids[t.i]] = { v, conf: c };
    if (t.type !== 'learning' && t.i < t.ids.length - 1) t.i++;
  } else if (lastPractice && !lastPractice.answer) {
    lastPractice.elapsedMs = window.AcademyPractice.practiceElapsed(
      lastPractice.startedAt,
      Date.now(),
    );
    record(bank[lastPractice.id], v, c, lastPractice.hints, 'practice', lastPractice.elapsedMs);
    lastPractice.answer = v;
  }
  save();
  render();
  const focus = $('#view .question');
  if (focus) {
    focus.setAttribute('tabindex', '-1');
    focus.focus();
  }
}

function tick() {
  updatePracticeClock();
  const clock = $('#clock'),
    end = s.session?.end;
  if (!clock || !end) return;
  const sec = Math.max(0, Math.ceil((end - Date.now()) / 1000));
  clock.textContent =
    'Time remaining: ' + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  if (sec === 0 && !locked) {
    locked = true;
    finish(true);
    locked = false;
  }
}

setInterval(tick, 1000);

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-act]');
  if (!b) return;
  const act = b.dataset.act,
    v = b.dataset.val;
  if (act === 'go') go(v);
  if (act === 'diag')
    start(
      'diagnostic',
      A.diagnostic.map((x) => x.id),
    );
  if (act === 'jump' && s.session) {
    s.session.i = Number(v);
    save();
    render();
  }
  if (act === 'mark' && s.session) {
    s.session.marks[v] = !s.session.marks[v];
    save();
    render();
  }
  if (act === 'finish') finish();
  if (act === 'practice') {
    setPracticeSettings({ objective: v, difficulty: '', history: 'all' });
    query = '';
    go('practice');
    newQuestion();
  }
  if (act === 'newq') newQuestion();
  if (act === 'bookmark' && bank[v]) {
    if (s.bookmarks[v]) delete s.bookmarks[v];
    else s.bookmarks[v] = true;
    save();
    if (s.practiceSettings.history === 'bookmarked' && !s.bookmarks[v]) newQuestion();
    else {
      b.textContent = s.bookmarks[v] ? 'Remove bookmark' : 'Bookmark question';
      b.setAttribute('aria-pressed', String(Boolean(s.bookmarks[v])));
    }
  }
  if (act === 'nextFlash') {
    flash =
      A.objectives[(A.objectives.findIndex((x) => x[0] === flash) + 1) % A.objectives.length][0];
    render();
  }
  if (act === 'read') {
    s.read[v] = Date.now();
    save();
    b.textContent = 'Marked as read';
  }
  if (act === 'labstate' || act === 'rubric') {
    if ((s.drafts[v] || '').trim().length < 15) {
      alert('Record a short summary of your evidence or reasoning first.');
      return;
    }
    if (act === 'labstate') s.labs[v] = 'verified';
    else s.checks[v] = true;
    save();
    render();
  }
  if (act === 'flow') {
    const f = {
      API: 'Intake and status: validate input and return a stable document ID.',
      Queue: 'Transport: handle redelivery and dead-lettering explicitly.',
      Worker: 'Processing: write chunks and status idempotently.',
      Retrieval: 'Retrieval: filter by tenant and rank by vector distance.',
      Observability:
        'Correlate requests, events, processing and queries without logging document content.',
    };
    $('#flowText').textContent = f[v];
    b.parentElement
      .querySelectorAll('button')
      .forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }
  if (act === 'exam') {
    const [i, m] = v.split(':');
    start(m, A.exams[i], m === 'exam' ? 120 : 0, 'Mock exam ' + (Number(i) + 1));
  }
  if (act === 'export') {
    const link = document.createElement('a');
    link.download = 'ai200-progress.json';
    link.href = URL.createObjectURL(
      new Blob([window.AcademyPortability.createProgressBackup(s)], { type: 'application/json' }),
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
});

document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.dataset.draft) {
    s.drafts[t.dataset.draft] = t.value;
    save();
  }
  if (t.dataset.ref) {
    s.reflections[t.dataset.ref] = t.value;
    save();
  }
});

document.addEventListener(
  'toggle',
  (ev) => {
    if (
      route === 'practice' &&
      lastPractice &&
      !lastPractice.answer &&
      ev.target.open &&
      ev.target.tagName === 'DETAILS'
    )
      lastPractice.hints++;
  },
  true,
);

document.addEventListener('change', async (ev) => {
  const x = ev.target;
  if (x.id === 'filter') {
    setPracticeSettings({ ...s.practiceSettings, objective: x.value });
    newQuestion();
  }
  if (x.id === 'practice-difficulty' || x.id === 'practice-history') {
    setPracticeSettings({
      ...s.practiceSettings,
      [x.id === 'practice-difficulty' ? 'difficulty' : 'history']: x.value,
    });
    newQuestion();
  }
  if (x.id === 'query') {
    query = x.value;
    newQuestion();
  }
  if (x.id === 'start') {
    s.start = x.value;
    save();
    render();
  }
  if (x.id === 'flash') {
    flash = x.value;
    render();
  }
  if (x.id === 'import' && x.files[0]) {
    const file = x.files[0];
    x.value = '';
    if (file.size > window.AcademyPortability.MAX_BACKUP_BYTES) {
      alert('This backup exceeds the import limit. Your progress has not changed.');
      return;
    }
    try {
      const incoming = window.AcademyPortability.inspectProgressBackup(await file.text(), bank);
      const n = incoming.summary;
      const activity =
        n.lastActivity === null ? 'none' : new Date(n.lastActivity).toLocaleString('en-GB');
      const message =
        'Restore this study backup?\n\n' +
        n.attempts +
        ' attempts, ' +
        n.lessons +
        ' lessons, ' +
        n.labs +
        ' labs, ' +
        n.results +
        ' assessments.\nLatest activity: ' +
        activity +
        '.\n' +
        (n.hasSession ? 'Contains an in-progress assessment.\n' : '') +
        'This replaces the current copy. Cancel to leave it untouched.';
      if (confirm(message)) {
        s = Object.assign(blank(), incoming.state);
        readPracticeSettings();
        lastPractice = null;
        save();
        theme();
        render();
      }
    } catch (error) {
      alert(error instanceof Error ? error.message : 'This is not a compatible Academy backup.');
    }
  }
});

function renderDashboard() {
  if ($('#react-dashboard'))
    window.academyUI.dashboard({
      done: Object.keys(s.read).length,
      total: A.objectives.length,
      diagnostic: s.results.find((x) => x.type === 'diagnostic'),
      diagnosticN: A.diagnostic.length,
      inProgress: s.session?.type === 'diagnostic',
      due: Object.values(s.reviews).filter((x) => x.due <= Date.now()).length,
      planned: Boolean(s.start),
      weeks: studyWeeks.map(({ title, days }, index) => ({
        number: index + 1,
        title,
        sessions: days.length,
      })),
      recommendation: recommendation(),
      domains: Object.entries(domains).map(([id, d]) => {
        const os = A.objectives.filter((o) => o[0][0] === id);
        return {
          id,
          title: d[0],
          weight: d[1],
          proven: os.filter((o) => level(o[0]) >= 2).length,
          total: os.length,
        };
      }),
      onGo: go,
      storage,
    });
}

function renderShell() {
  window.academyUI.shell({
    nav,
    active: route.split('/')[0],
    palette: ['indigo', 'moon', 'sage'].includes(s.palette) ? s.palette : 'indigo',
    mode: s.theme || 'system',
    storage,
    storageLabel: {
      backend: 'SQLite connected',
      checking: 'Checking storage',
      browser: 'Browser storage',
      offline: 'Offline backup',
      conflict: 'Storage conflict',
    }[storage],
    onGo: go,
    onPalette: (id) => {
      s.palette = id;
      theme();
      save();
      renderShell();
    },
    onMode: (id) => {
      s.theme = id === 'system' ? '' : id;
      theme();
      save();
      renderShell();
    },
  });
}

function storageBanner() {
  return (
    '<div id="storage-banner">' +
    (storage === 'conflict'
      ? '<section class="card section" role="status"><h2>Two copies of your progress</h2><p>Choose which copy to keep. Nothing is overwritten automatically.</p><div class="row">' +
        button('Use SQLite copy', 'sync-remote') +
        button('Keep browser copy', 'sync-local') +
        button('Export browser copy', 'export') +
        '</div></section>'
      : storage === 'offline'
        ? '<section class="card section" role="status"><p>The local server is unavailable. New progress stays in this browser.</p>' +
          button('Try again', 'sync-retry') +
          '</section>'
        : '') +
    '</div>'
  );
}

document.addEventListener('click', (ev) => {
  const a = ev.target.closest('button[data-act]')?.dataset.act;
  if (a === 'sync-remote' && confirm('Replace the browser copy with the SQLite copy?'))
    sync.resolve('remote');
  if (a === 'sync-local' && confirm('Replace the SQLite copy with this browser’s copy?'))
    sync.resolve('local');
  if (a === 'sync-retry') sync.init();
});

sync = createAcademySync({
  getState: () => s,
  acceptState: (x) => {
    s = Object.assign(blank(), x);
    readPracticeSettings();
    lastPractice = null;
    theme();
    save();
    render();
  },
  onStatus: (x) => {
    storage = x;
    renderShell();
    const p = $('#storage-banner');
    if (p) p.outerHTML = storageBanner();
    renderDashboard();
  },
});

route = location.hash.slice(1) || 'home';
render();
if (/^path\/[1-3]$/.test(route)) focusRoute();
sync.init();
