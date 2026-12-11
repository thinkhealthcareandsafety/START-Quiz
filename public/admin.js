
const $ = (id) => document.getElementById(id);
const storage = {
  get(name) { try { return sessionStorage.getItem(name); } catch { return null; } },
  set(name, value) { try { sessionStorage.setItem(name, value); } catch {} },
  remove(name) { try { sessionStorage.removeItem(name); } catch {} },
};
let key = storage.get('k') || '', data = [], timer, polling = false;
const POLL_MS = 5000;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const cells = (r, i) => [String(i + 1).padStart(2, '0'), r.name, `${r.score} / 20`, ...r.rounds.map((v) => `${v} / 5`), mmss(r.seconds), r.passed ? 'Passed' : 'Review'];
const idOf = (r) => r.name.toLowerCase();
const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text != null) n.textContent = text; return n; };

/* ---------- Big-screen leaderboard ----------
   Design notes:
   - Only the top 10 are shown on the big screen. Nobody's low score or "Review" result is put on display.
   - Everyone who finishes gets a moment in "Just finished", without their score.
   - Movement is the message: rows glide to their new place, climbers get an up chip, a new leader gets a celebration. */
const STAGE_SIZE = 10;
let prevRanks = new Map();     // id -> rank on the last render
let prevScores = new Map();    // id -> score on the last render
let prevLeader = null, firstRender = true;
const highlights = new Map();  // id -> { kind, label, until }

function rememberPositions() {
  const map = new Map();
  document.querySelectorAll('#stage .stage-board [data-key]').forEach((node) => map.set(node.dataset.key, node.getBoundingClientRect()));
  return map;
}

// FLIP: each person glides from where they were to where they are now, even between podium and list.
function glide(before) {
  if (reduceMotion.matches) return;
  document.querySelectorAll('#stage .stage-board [data-key]').forEach((node) => {
    const old = before.get(node.dataset.key), now = node.getBoundingClientRect();
    if (!old) {
      node.animate([{ opacity: 0, transform: 'translateY(18px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
      return;
    }
    const dx = old.left - now.left, dy = old.top - now.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.34,1.3,.64,1)' });
  });
}

function countUp(node, from, to) {
  if (reduceMotion.matches || from === to || from == null) { node.textContent = to; return; }
  const start = performance.now(), dur = 900;
  const step = (t) => {
    const p = Math.min(1, (t - start) / dur), eased = 1 - Math.pow(1 - p, 3);
    node.textContent = Math.round(from + (to - from) * eased);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function chipFor(id) {
  const h = highlights.get(id);
  if (!h || h.until < Date.now()) { highlights.delete(id); return null; }
  return el('span', `move-chip move-${h.kind}`, h.label);
}

function podiumCard(r, place) {
  const id = idOf(r);
  const card = el('article', `podium-slot place-${place}`);
  card.dataset.key = id;
  card.setAttribute('aria-label', `Place ${place}: ${r.name}, ${r.score} out of 20`);
  const medal = el('span', 'podium-medal', String(place));
  medal.setAttribute('aria-hidden', 'true');
  const name = el('h3', 'podium-name', r.name);
  const score = el('p', 'podium-score');
  const value = el('strong');
  countUp(value, prevScores.get(id), r.score);
  score.append(value, el('span', '', '/20'));
  const meta = el('p', 'podium-meta', `${mmss(r.seconds)} min`);
  if (place === 1) card.append(el('span', 'podium-crown', 'TOP SCORE'));
  card.append(medal, name, score, meta);
  const chip = chipFor(id);
  if (chip) card.append(chip);
  return card;
}

function rankRow(r, place) {
  const id = idOf(r);
  const li = el('li', 'rank-row');
  li.dataset.key = id;
  li.setAttribute('aria-label', `Place ${place}: ${r.name}, ${r.score} out of 20`);
  const track = el('span', 'rank-track');
  const fill = el('span', 'rank-fill');
  fill.style.setProperty('--w', `${(r.score / 20) * 100}%`);
  track.append(fill);
  const score = el('span', 'rank-score');
  const value = el('strong');
  countUp(value, prevScores.get(id), r.score);
  score.append(value, el('small', '', '/20'));
  li.append(el('span', 'rank-num', String(place)), el('span', 'rank-name', r.name), track, score);
  const chip = chipFor(id);
  if (chip) li.append(chip);
  return li;
}

function renderStage(rows) {
  const top = rows.slice(0, STAGE_SIZE);
  const now = Date.now();

  // Work out who moved, who is new and who leads before drawing.
  const ranks = new Map(top.map((r, i) => [idOf(r), i + 1]));
  if (!firstRender) {
    ranks.forEach((rank, id) => {
      const was = prevRanks.get(id);
      if (was == null) highlights.set(id, { kind: 'new', label: 'New', until: now + 8000 });
      else if (was > rank) highlights.set(id, { kind: 'up', label: `▲ ${was - rank}`, until: now + 8000 });
    });
  }
  const leader = top[0] ? idOf(top[0]) : null;

  const before = rememberPositions();
  const podium = $('podium'), list = $('ranks');
  $('stage-empty').hidden = top.length > 0;
  podium.hidden = top.length === 0;
  podium.replaceChildren(...top.slice(0, 3).map((r, i) => podiumCard(r, i + 1)));
  podium.dataset.count = String(Math.min(3, top.length));
  list.replaceChildren(...top.slice(3).map((r, i) => rankRow(r, i + 4)));
  list.hidden = top.length <= 3;

  const rest = rows.length - top.length, foot = $('stage-foot');
  foot.hidden = rows.length === 0;
  foot.textContent = rest > 0
    ? `+${rest} more finished, and every result goes to your facilitator. Same score? Faster time ranks higher.`
    : 'Same score? Faster time ranks higher.';
  glide(before);
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll('.rank-fill').forEach((f) => f.classList.add('is-filled'))));

  if (!firstRender && leader && leader !== prevLeader) celebrate(top[0], top[0].score === 20 ? 'Perfect score' : 'New leader');
  else if (!firstRender) {
    const perfect = top.find((r) => r.score === 20 && prevScores.get(idOf(r)) == null);
    if (perfect) celebrate(perfect, 'Perfect score');
  }

  prevRanks = ranks;
  prevScores = new Map(rows.map((r) => [idOf(r), r.score]));
  prevLeader = leader;
  firstRender = false;
}

function renderRoom(rows) {
  const n = rows.length;
  $('finished-count').textContent = `${n} finished`;
  const avg = n ? rows.reduce((a, r) => a + r.score, 0) / n : 0;
  $('room-avg').textContent = n ? avg.toFixed(1) : '–';
  $('room-pass').textContent = n ? `${rows.filter((r) => r.passed).length} of ${n}` : '–';
  $('room-top').textContent = n ? `${rows[0].score}/20` : '–';
  const circumference = 2 * Math.PI * 52;
  const ring = $('ring-fill');
  ring.style.strokeDasharray = `${circumference}`;
  ring.style.strokeDashoffset = `${circumference * (1 - avg / 20)}`;

  // Latest finishers, newest first, names only: everyone gets their moment, nobody's score is exposed.
  const feed = $('feed');
  const recent = rows.filter((r) => typeof r.at === 'string').sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5);
  if (!recent.length) { feed.replaceChildren(el('li', 'feed-empty', 'Waiting for the first finisher')); return; }
  const known = new Set([...feed.querySelectorAll('[data-key]')].map((li) => li.dataset.key));
  const hadItems = feed.querySelector('[data-key]') !== null;
  feed.replaceChildren(...recent.map((r) => {
    const li = el('li', 'feed-item');
    li.dataset.key = idOf(r);
    if (hadItems && !known.has(idOf(r))) li.classList.add('is-new');
    li.append(el('span', 'feed-dot'), el('span', 'feed-name', r.name), el('span', 'feed-time', ago(r.at)));
    return li;
  }));
}

function ago(iso) {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (!Number.isFinite(s)) return '';
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

/* ---------- Celebration ---------- */
let bannerTimer;
function celebrate(r, label) {
  if (!r) return;
  $('leader-kicker').textContent = label;
  $('leader-name').textContent = r.name;
  const banner = $('leader-banner');
  banner.hidden = false;
  banner.classList.remove('is-out');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { banner.classList.add('is-out'); setTimeout(() => { banner.hidden = true; }, 500); }, 4200);
  confetti();
}

function confetti() {
  if (reduceMotion.matches) return;
  const canvas = $('confetti'), ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const colors = ['#f5c369', '#ffe19a', '#6ccbff', '#2fb3ec', '#ffffff', '#34c759'];
  const parts = Array.from({ length: 180 }, (_, i) => {
    const fromLeft = i % 2 === 0;
    return {
      x: fromLeft ? -10 : w + 10, y: h * (0.55 + Math.random() * 0.25),
      vx: (fromLeft ? 1 : -1) * (6 + Math.random() * 9), vy: -(10 + Math.random() * 11),
      r: 6 + Math.random() * 8, rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
      c: colors[i % colors.length],
    };
  });
  const start = performance.now();
  const frame = (t) => {
    const elapsed = t - start;
    ctx.clearRect(0, 0, w, h);
    parts.forEach((p) => {
      p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.globalAlpha = Math.max(0, 1 - elapsed / 3600);
      ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
      ctx.restore();
    });
    if (elapsed < 3600) requestAnimationFrame(frame); else ctx.clearRect(0, 0, w, h);
  };
  requestAnimationFrame(frame);
}

/* ---------- Presenting on the big screen ---------- */
let wakeLock = null, idleTimer;
async function setPresenting(on) {
  document.body.classList.toggle('presenting', on);
  $('present').setAttribute('aria-pressed', String(on));
  $('present').lastChild.textContent = on ? ' Exit' : ' Present';
  try {
    if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen?.();
    if (!on && document.fullscreenElement) await document.exitFullscreen?.();
  } catch {}
  try { if (on) wakeLock = await navigator.wakeLock?.request('screen'); else { await wakeLock?.release(); wakeLock = null; } } catch {}
  scrollTo(0, 0);
  wake();
}
// Hide the cursor and the Present button when the mouse is still, so the screen stays clean.
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  if (document.body.classList.contains('presenting')) idleTimer = setTimeout(() => document.body.classList.add('idle'), 2500);
}
$('present').onclick = () => setPresenting(!document.body.classList.contains('presenting'));
document.addEventListener('mousemove', wake, { passive: true });
document.addEventListener('keydown', (e) => {
  if ($('dash').hidden || e.target.closest('input, textarea')) return;
  if (e.key === 'p' || e.key === 'P' || e.key === 'f' || e.key === 'F') setPresenting(!document.body.classList.contains('presenting'));
});
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('presenting')) setPresenting(false); });
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && document.body.classList.contains('presenting') && !wakeLock) { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {} }
});

/* ---------- Data ---------- */
async function load() {
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 12000);
  let res;
  try { res = await fetch('/api/results', { headers: { 'x-admin-key': key }, signal: controller.signal }); }
  catch (error) {
    if (error.name === 'AbortError') throw new Error('The dashboard is taking longer to respond. Retrying shortly.');
    throw new Error('Connection lost. Check your network; the dashboard will retry.');
  } finally { clearTimeout(timeout); }
  const j = await res.json().catch(() => ({ error: 'Server error' }));
  if (!res.ok) {
    const error = new Error(j.error || 'Could not load results.');
    error.status = res.status;
    throw error;
  }
  if (!Array.isArray(j) || j.some((r) => !r || typeof r.name !== 'string' || !Number.isInteger(r.score) || r.score < 0 || r.score > 20 || !Array.isArray(r.rounds) || r.rounds.length !== 4 || !r.rounds.every((v) => Number.isInteger(v) && v >= 0 && v <= 5) || !Number.isFinite(r.seconds) || typeof r.passed !== 'boolean')) throw new Error('The results response was incomplete. Retrying shortly.');
  data = j;
  const rows = j.map((r, i) => {
    const tr = document.createElement('tr');
    cells(r, i).forEach((v, c) => {
      const td = tr.insertCell();
      td.textContent = v;
      if (c === 1) td.className = 'participant-name';
      if (c === 2) td.className = 'participant-score';
      if (c === 8) td.className = r.passed ? 'pass' : 'fail';
    });
    return tr;
  });
  if (!rows.length) {
    const tr = document.createElement('tr'), td = tr.insertCell();
    td.colSpan = 9; td.textContent = 'No submissions yet. Results will appear here.'; td.className = 'mute';
    rows.push(tr);
  }
  $('rows').replaceChildren(...rows);
  const n = j.length;
  renderStage(j);
  renderRoom(j);
  $('sN').textContent = n;
  $('sA').textContent = n ? (j.reduce((a, r) => a + r.score, 0) / n).toFixed(1) : '–';
  $('sP').textContent = n ? j.filter((r) => r.passed).length : '–';
  $('sT').textContent = n ? `${j[0].score}/20` : '–';
  $('upd').textContent = 'Updates every 5 seconds · ' + new Date().toLocaleTimeString();
}
async function open_() {
  await load();
  storage.set('k', key);
  $('restore').hidden = true;
  $('login').closest('.admin-login-wrap').hidden = true; $('dash').hidden = false;
  document.body.classList.add('dash-open');
  scrollTo(0, 0);
  clearTimeout(timer);
  if (!polling) { polling = true; timer = setTimeout(poll, POLL_MS); }
}

async function poll() {
  try { await load(); document.body.classList.remove('offline'); }
  catch (error) { $('upd').textContent = error.message; document.body.classList.add('offline'); }
  finally { if (polling) timer = setTimeout(poll, POLL_MS); }
}
const loginButton = $('login').querySelector('button');
// Fixes a bug in the old code: the restore path referenced an undefined `button` and threw.
const resetLoginButton = () => {
  loginButton.disabled = false;
  loginButton.innerHTML = key ? 'Retry dashboard <span class="arrow" aria-hidden="true">→</span>' : 'Open dashboard <span class="arrow" aria-hidden="true">→</span>';
};
$('login').onsubmit = async (e) => {
  e.preventDefault();
  const enteredKey = $('pass').value;
  if (enteredKey) key = enteredKey;
  if (!key) { $('err').textContent = 'Enter the facilitator passcode to continue.'; return; }
  loginButton.disabled = true; loginButton.innerHTML = '<span>Checking access…</span><span class="spinner spinner-small" aria-hidden="true"></span>';
  try { await open_(); }
  catch (x) {
    if (x.status === 401) { storage.remove('k'); key = ''; }
    $('err').textContent = x.message;
    resetLoginButton();
  }
};
$('csv').onclick = () => {
  const safe = (v) => { v = String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
  const head = ['Rank', 'Name', 'Score', 'Basics', 'Advanced', 'Colour', 'Picture', 'Time', 'Result'];
  const text = [head, ...data.map(cells)].map((row) => row.map(safe).join(',')).join('\n');
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' }));
  a.href = url; a.download = 'triage-quiz-results.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('reset').onclick = async () => {
  if (prompt('This permanently deletes all scores. Export CSV first. Type DELETE to continue.') !== 'DELETE') return;
  try {
    const r = await fetch('/api/results', { method: 'DELETE', headers: { 'x-admin-key': key } });
    if (!r.ok) throw Error();
    prevRanks = new Map(); prevScores = new Map(); prevLeader = null; firstRender = true;
    await load();
  } catch { $('upd').textContent = 'Clear failed or could not be verified. Refresh before retrying.'; }
};
$('logout').onclick = () => { polling = false; clearTimeout(timer); storage.remove('k'); location.reload(); };
if (key) {
  $('login').hidden = true;
  $('restore').hidden = false;
  open_().catch((error) => {
    $('restore').hidden = true;
    $('login').hidden = false;
    if (error.status === 401) { storage.remove('k'); key = ''; }
    $('err').textContent = error.status === 401
      ? 'Your sign-in has expired. Enter the facilitator passcode again.'
      : 'Could not reconnect. Your saved sign-in is still here; try again.';
    resetLoginButton();
  });
}
