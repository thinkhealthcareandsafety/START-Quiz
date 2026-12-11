
const ROUNDS = ['START fundamentals', 'Rapid assessment', 'Triage categories', 'Visual scenarios'];
const TAGS = { GREEN: '#34c759', YELLOW: '#ffcc00', RED: '#ff3b30', BLACK: '#1d1d1f' };
const SCENES = [['A', 'One cardiac arrest in the lobby', 1, 6, 'Ambulance in 5 min'], ['B', 'Stairwell crush during evacuation', 14, 3, 'Ambulance in 25 min'],
  ['C', 'Small cuts from a broken glass door', 3, 2, 'No ambulance needed'], ['D', 'Fire alarm, floor evacuated, nobody hurt', 0, 5, 'Fire brigade informed']];
const app = document.getElementById('app');
const STORE = 'start-quiz-v2';
const storage = {
  get(key) { try { return sessionStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { sessionStorage.setItem(key, value); return true; } catch { return false; } },
  remove(key) { try { sessionStorage.removeItem(key); } catch {} },
};
let cached; try { cached=JSON.parse(storage.get(STORE)||'null'); } catch {}
let S = (cached && typeof cached.token === 'string' && typeof cached.name === 'string' && Number.isInteger(cached.i) && cached.i>=0 && cached.i<20 && Array.isArray(cached.answers) && cached.answers.length<=20 && cached.answers.every((a)=>Number.isInteger(a)&&a>=0&&a<4) ? cached : null) || { name: '', i: 0, answers: [], started: 0, result: null };
if (S.result && (!Number.isInteger(S.result.score) || S.result.score < 0 || S.result.score > 20 || !Array.isArray(S.result.rounds) || S.result.rounds.length !== 4 || !S.result.rounds.every((v) => Number.isInteger(v) && v >= 0 && v <= 5))) S.result = null;
let quiz = [];
const save = () => storage.set(STORE, JSON.stringify(S));
const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Smooth screen changes: View Transitions where supported, plain swap otherwise or with reduced motion.
const canMorph = typeof document.startViewTransition === 'function';
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
if (canMorph) document.documentElement.classList.add('vt');
// One progress bar for the whole session, so its width can animate between questions.
const bar = document.createElement('div');
bar.className = 'progress-track'; bar.hidden = true; bar.innerHTML = '<b></b>';
bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-label', 'Assessment progress'); bar.setAttribute('aria-valuemin', '0');
document.body.prepend(bar);
const setProgress = (n) => {
  if (n == null) { bar.hidden = true; return; }
  bar.hidden = false; bar.setAttribute('aria-valuemax', quiz.length); bar.setAttribute('aria-valuenow', n);
  bar.firstChild.style.width = `${Math.round((n / quiz.length) * 100)}%`;
};
let painted = false;
const view = (html, bind, { dir = 'forward', progress = null } = {}) => {
  const update = () => { app.innerHTML = html; setProgress(progress); window.scrollTo({ top: 0, behavior: 'instant' }); if (bind) bind(); };
  const animate = painted && canMorph && !reduceMotion.matches && !document.hidden;
  painted = true;
  if (!animate) return update();
  document.documentElement.dataset.dir = dir;
  document.startViewTransition(update);
};
const brand = () => `<img class="brand-logo" src="/img/think-health-logo-light.png" alt="Think Health" width="600" height="177">`;
const siteBrand = () => `<img class="site-logo" src="/img/think-health-logo-dark.png" alt="Think Health" width="539" height="162">`;

async function post(body) {
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 15000);
  let r;
  try { r = await fetch('/api/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal }); }
  catch (error) {
    if (error.name === 'AbortError') throw new Error('The connection is taking longer than expected. Please try again; your answers are still here.');
    throw new Error('Could not reach the server. Check your connection and try again.');
  } finally { clearTimeout(timeout); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'We couldn’t save this yet. Please try again.');
  return j;
}

function validQuiz(items) {
  return Array.isArray(items) && items.length === 20 && items.every((item) => item && typeof item.q === 'string' && item.q.length > 0 && Array.isArray(item.o) && item.o.length === 4 && item.o.every((option) => typeof option === 'string') && (item.img === null || ['mci','tags.jpg','jaw.jpg','pulse.jpg','tourniquet.jpg'].includes(item.img)));
}

function loadError() {
  view(`<main class="load-error" role="alert"><span class="brand">${brand()}</span><div class="load-error-icon" aria-hidden="true">↻</div><h1>We couldn’t load the assessment.</h1><p>Check your connection, then try again. Your progress on this device is kept.</p><button class="btn" id="retry-quiz" type="button">Try again <span class="arrow" aria-hidden="true">→</span></button></main>`, () => {
    app.querySelector('#retry-quiz').onclick = boot;
  });
}

async function boot() {
  const retry = app.querySelector('#retry-quiz');
  if (retry) { retry.disabled = true; retry.textContent = 'Loading…'; }
  else view(`<main class="loading"><span class="brand">${brand()}</span><p class="mute" role="status">Loading assessment</p><span class="spinner" aria-hidden="true"></span></main>`);
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch('/api/quiz', { signal: controller.signal });
    if (!response.ok) throw new Error('Assessment unavailable');
    const items = await response.json();
    if (!validQuiz(items)) throw new Error('Assessment content is incomplete');
    quiz = items;
    if (S.result) result(); else if (S.name && S.token) question(); else welcome();
  } catch { loadError(); }
  finally { clearTimeout(timeout); }
}

function welcome(notice = '') {
  view(`<main class="landing-shell">
    <header class="landing-header"><a class="site-brand" href="/" aria-label="Think Health home">${siteBrand()}</a><span class="landing-header-note">START TRIAGE ASSESSMENT</span></header>
    <section class="welcome-hero" aria-labelledby="welcome-title">
      <div class="hero-glow" aria-hidden="true"></div>
      <picture><source media="(max-width: 780px)" srcset="/img/hero-drill-phone.webp" width="960" height="776"><img class="hero-photo" src="/img/hero-drill.webp" alt="A responder ties a red triage tag on a casualty during an office lobby drill" width="1920" height="967" fetchpriority="high"></picture>
      <div class="hero-shade" aria-hidden="true"></div>
      <div class="hero-content">
        <p class="hero-kicker">EMERGENCY RESPONSE TRAINING <i aria-hidden="true"></i> 01</p>
        <h1 class="welcome-title" id="welcome-title">START Triage.<br><span>Ready when it matters.</span></h1>
        <p class="welcome-lede">A short knowledge check on the decisions you practised in training.</p>
        <form class="hero-form" id="f" novalidate>
          <label class="field-label" for="n">Your name</label>
          <div class="hero-form-row"><input class="name-field" id="n" placeholder="First and last name" autocomplete="name" aria-label="Full name" maxlength="60" required>
            <button class="btn entry-submit" type="submit"><span>Begin assessment</span><span class="arrow" aria-hidden="true">→</span></button></div>
          <p class="err" id="e" role="alert">${esc(notice)}</p>
        </form>
        <div class="hero-facts"><span><b>20</b> questions</span><i aria-hidden="true"></i><span><b>4</b> rounds</span><i aria-hidden="true"></i><span>About 5 minutes</span></div>
        <p class="hero-facilitator">Facilitated by <strong>Mr. Sumit A Shah</strong></p>
      </div>
      <p class="hero-image-caption">Hands-on training. Clear decisions.</p>
    </section>
    <footer class="landing-footer"><span>Think Health Care and Safety</span><span>Your score is shared with the facilitator. Training assessment only; not emergency medical guidance.</span></footer>
  </main>`, () => bindWelcome(notice));
}

function bindWelcome(notice) {
  const form = app.querySelector('#f'), nameInput = app.querySelector('#n'), error = app.querySelector('#e');
  if (notice) nameInput.focus({ preventScroll: true });
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const name = nameInput.value.trim().replace(/\s+/g, ' ').replace(/(^| )(\p{L})/gu, (m, a, c) => a + c.toUpperCase());
    if (name.split(' ').length < 2) return (error.textContent = 'Enter your first and last name.');
    const b = form.querySelector('button'); b.disabled = true;
    b.innerHTML = '<span>Starting…</span><span class="spinner spinner-small" aria-hidden="true"></span>';
    try { const {token} = await post({ name, check: true }); S = { token, name, i: 0, answers: [], started: Date.now(), result: null }; save(); question(); }
    catch (x) { error.textContent = x.message; b.disabled = false; b.innerHTML = '<span>Begin assessment</span><span class="arrow" aria-hidden="true">→</span>'; }
  };
}

const scenes = () => SCENES.map(([k, t, hurt, help, note]) => `<div class="scene"><strong>${k}. ${t}</strong>
  <div class="people"><span>Injured ${hurt}</span>${'<i></i>'.repeat(hurt)}</div>
  <div class="people r"><span>Responders ${help}</span>${'<i></i>'.repeat(help)}</div>
  <div class="people">${note}</div></div>`).join('');

function question(dir = 'forward') {
  const x = quiz[S.i], last = S.i === quiz.length - 1;
  if (!x) { S.i = 0; S.answers = []; welcome(); return; }
  const round = Math.floor(S.i / 5), answered = S.answers[S.i] !== undefined;
  const alt = { 'tags.jpg': 'Green, yellow, red and black triage tags', 'jaw.jpg': 'Jaw thrust airway manoeuvre', 'pulse.jpg': 'Radial pulse check', 'tourniquet.jpg': 'Tourniquet used for severe limb bleeding' };
  view(`<main class="quiz-shell">
      <header class="quiz-header"><a class="brand" href="/" aria-label="Think Health Care and Safety">${brand()}</a><span class="quiz-count">${String(S.i + 1).padStart(2, '0')} <span>/ ${String(quiz.length).padStart(2, '0')}</span></span></header>
  <section class="question-panel" aria-labelledby="question-title">
        <div class="question-overview"><p class="eyebrow round-label"><i class="round-indicator" aria-hidden="true"></i>Round ${round + 1} · ${esc(ROUNDS[round])}</p><span class="question-index">QUESTION ${String(S.i + 1).padStart(2, '0')}</span></div>
        <h1 class="question-title" id="question-title" tabindex="-1">${esc(x.q)}</h1>
        ${x.img === 'mci' ? `<div class="scene-grid" aria-label="Incident scenario information">${scenes()}</div>` : x.img ? `<figure><img src="/img/${x.img}" alt="${alt[x.img] || 'Training illustration'}" loading="lazy"></figure>` : ''}
        <div class="options" role="group" aria-label="Answer choices">${x.o.map((o, k) => `<button class="opt" type="button" data-k="${k}" aria-pressed="${S.answers[S.i] === k}">
          <span class="choice-key${TAGS[o] ? ' tag-key' : ''}" ${TAGS[o] ? `style="--tag-color:${TAGS[o]}"` : ''}>${TAGS[o] ? '' : 'ABCD'[k]}</span><span class="choice-copy">${o === 'A' || o === 'B' || o === 'C' || o === 'D' ? 'Situation ' + o : esc(o)}</span><i class="choice-check" aria-hidden="true"></i></button>`).join('')}</div>
        <p class="err quiz-error" id="e" role="alert"></p>
      </section>
    </main>
    <nav class="quiz-nav${answered ? ' is-answered' : ''}" aria-label="Assessment navigation"><div class="quiz-nav-inner"><button class="link" id="back" type="button" ${S.i ? '' : 'disabled'}>← &nbsp;Back</button><span class="nav-hint" aria-hidden="true">Pick an answer</span>
      <button class="btn" id="next" type="button" ${answered ? '' : 'disabled'}>${last ? 'Submit assessment' : 'Continue'} <span class="arrow" aria-hidden="true">→</span></button></div></nav>`, bindQuestion, { dir, progress: S.i + 1 });
}

function bindQuestion() {
  const last = S.i === quiz.length - 1;
  const backButton = app.querySelector('#back'), nextButton = app.querySelector('#next'), error = app.querySelector('#e');
  app.querySelector('#question-title').focus({ preventScroll: true });
  app.querySelectorAll('.opt').forEach((b) => (b.onclick = () => {
    S.answers[S.i] = +b.dataset.k; save(); nextButton.disabled = false;
    app.querySelector('.quiz-nav').classList.add('is-answered');
    app.querySelectorAll('.opt').forEach((o) => o.setAttribute('aria-pressed', o === b));
  }));
  // A fast double tap must not skip a question while the screen animates, so ignore taps once we're moving.
  let moving = false;
  backButton.onclick = () => { if (moving) return; moving = true; S.i--; save(); question('back'); };
  nextButton.onclick = async () => {
    if (moving) return;
    if (!last) { moving = true; S.i++; save(); return question(); }
    nextButton.disabled = true; backButton.disabled = true; app.querySelectorAll('.opt').forEach(b=>b.disabled=true);
    nextButton.innerHTML = '<span>Submitting…</span><span class="spinner spinner-small" aria-hidden="true"></span>';
    try { S.result = await post({ name: S.name, answers: S.answers, token: S.token }); save(); result(); }
    catch (x) {
      if (x.message === 'Attempt expired. Restart the quiz.') {
        storage.remove(STORE); S = { name: '', i: 0, answers: [], started: 0, result: null }; welcome('This attempt expired. Please start again.'); return;
      }
      error.textContent = x.message; nextButton.disabled = false; backButton.disabled=false; app.querySelectorAll('.opt').forEach(b=>b.disabled=false); nextButton.innerHTML = 'Try again <span class="arrow" aria-hidden="true">→</span>';
    }
  };
}

function result() {
  const r = S.result;
  view(`<main class="result-shell"><section class="result-card" aria-labelledby="result-title">
    <a class="brand result-brand" href="/" aria-label="Think Health Care and Safety assessment home">${brand()}</a>
    <div class="result-icon" aria-hidden="true">${r.passed ? '✓' : '↗'}</div>
    <p class="eyebrow">ASSESSMENT COMPLETE · ${esc(S.name)}</p>
    <h1 id="result-title" tabindex="-1">${r.passed ? 'Well done.' : 'Keep learning.'}</h1>
    <div class="result-score"><strong>${r.score}</strong><span>of ${r.total} points</span></div>
    <div class="round-results">${r.rounds.map((v, i) => `<div class="round-result"><span>${esc(ROUNDS[i])}</span><span class="mute">${v} / 5</span></div>`).join('')}</div>
    <p class="result-note">${r.passed ? 'You met the assessment criteria. Your result has been recorded.' : 'Your result has been recorded. Review the key learning points with your trainer.'}</p>
    <button class="link" id="again" type="button">Next participant on this device</button>
    <p class="card-privacy"><span class="privacy-icon" aria-hidden="true">●</span><span>This is a training result, not a measure of readiness to provide emergency care.</span></p>
  </section></main>`, () => {
    app.querySelector('#result-title').focus({ preventScroll: true });
    app.querySelector('#again').onclick = () => { storage.remove(STORE); S = { name: '', i: 0, answers: [], started: 0, result: null }; welcome(); };
  });
}

boot();
