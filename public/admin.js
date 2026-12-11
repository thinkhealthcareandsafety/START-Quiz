
const $ = (id) => document.getElementById(id);
const storage = {
  get(name) { try { return sessionStorage.getItem(name); } catch { return null; } },
  set(name, value) { try { sessionStorage.setItem(name, value); } catch {} },
  remove(name) { try { sessionStorage.removeItem(name); } catch {} },
};
let key = storage.get('k') || '', data = [], timer, leaderboardSnapshot = '', polling = false;
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const cells = (r, i) => [String(i + 1).padStart(2, '0'), r.name, `${r.score} / 20`, ...r.rounds.map((v) => `${v} / 5`), mmss(r.seconds), r.passed ? 'Passed' : 'Review'];

function renderLeaderboard(rows) {
  const empty = $('scoreboard-empty'), results = $('scoreboard-results'), list = $('leaderboard-list');
  empty.hidden = rows.length > 0;
  results.hidden = rows.length === 0;
  $('participant-count').textContent = `${rows.length} ${rows.length === 1 ? 'participant' : 'participants'}`;
  const topFive = rows.slice(0, 5);
  const snapshot = JSON.stringify(topFive.map(({ name, score }) => [name, score]));
  if (snapshot === leaderboardSnapshot) return;
  leaderboardSnapshot = snapshot;
  list.replaceChildren();
  if (!topFive.length) return;

  const tiers = ['Champion', 'Runner-up', 'Podium', 'Top five', 'Top five'];
  const fills = [];
  topFive.forEach((result, index) => {
    const rank = index + 1;
    const item = document.createElement('li');
    item.className = `leaderboard-row leaderboard-rank-${rank}`;
    item.setAttribute('aria-label', `Rank ${rank}: ${result.name}, ${result.score} out of 20, ${tiers[index]}`);

    const number = document.createElement('span');
    number.className = 'leaderboard-rank';
    number.textContent = String(rank).padStart(2, '0');

    const details = document.createElement('div');
    details.className = 'leaderboard-details';
    const meta = document.createElement('div');
    meta.className = 'leaderboard-meta';
    const name = document.createElement('h3');
    name.className = 'leaderboard-name';
    name.textContent = result.name;
    const tier = document.createElement('span');
    tier.className = 'leaderboard-tier';
    tier.textContent = tiers[index];
    meta.append(name, tier);

    const bar = document.createElement('div');
    bar.className = 'leaderboard-track';
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', `${result.name} score`);
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '20');
    bar.setAttribute('aria-valuenow', String(result.score));
    const fill = document.createElement('span');
    fill.className = 'leaderboard-fill';
    fill.dataset.width = `${Math.max(0, Math.min(100, result.score / 20 * 100))}%`;
    fills.push(fill);
    bar.append(fill);
    details.append(meta, bar);

    const score = document.createElement('p');
    score.className = 'leaderboard-score';
    const value = document.createElement('strong');
    value.textContent = String(result.score);
    const total = document.createElement('span');
    total.textContent = '/20';
    score.append(value, total);
    item.append(number, details, score);
    list.append(item);
  });
  requestAnimationFrame(() => fills.forEach((fill) => { fill.style.width = fill.dataset.width; }));
}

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
  renderLeaderboard(j);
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
  scrollTo(0, 0);
  clearTimeout(timer);
  if (!polling) { polling = true; timer = setTimeout(poll, 5000); }
}

async function poll() {
  try { await load(); }
  catch (error) { $('upd').textContent = error.message; }
  finally { if (polling) timer = setTimeout(poll, 5000); }
}
$('login').onsubmit = async (e) => {
  e.preventDefault();
  const enteredKey = $('pass').value;
  if (enteredKey) key = enteredKey;
  if (!key) { $('err').textContent = 'Enter the facilitator passcode to continue.'; return; }
  const button = $('login').querySelector('button');
  button.disabled = true; button.innerHTML = '<span>Checking access…</span><span class="spinner spinner-small" aria-hidden="true"></span>';
  try { await open_(); }
  catch (x) {
    if (x.status === 401) { storage.remove('k'); key = ''; }
    $('err').textContent = x.message;
    button.disabled = false;
    button.innerHTML = key ? 'Retry dashboard <span class="arrow" aria-hidden="true">→</span>' : 'Open dashboard <span class="arrow" aria-hidden="true">→</span>';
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
  try { const r=await fetch('/api/results', { method: 'DELETE', headers: { 'x-admin-key': key } }); if(!r.ok) throw Error(); await load(); } catch { $('upd').textContent='Clear failed or could not be verified. Refresh before retrying.'; }
};
$('logout').onclick=()=>{polling=false;clearTimeout(timer);storage.remove('k');location.reload();};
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
    button.disabled = false;
    button.innerHTML = key ? 'Retry dashboard <span class="arrow" aria-hidden="true">→</span>' : 'Open dashboard <span class="arrow" aria-hidden="true">→</span>';
  });
}
