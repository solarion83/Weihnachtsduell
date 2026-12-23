/*
 * Pult (iPad): hält den Spielstand, zeigt dem Moderator alle Lösungen
 * und schickt der Tafel nur, was sie zeigen darf.
 */
import { createPultLink, normalizeCode, isValidCode } from './sync.js';
import { keepScreenOn } from './device.js';
import { VERSION } from './version.js';
import {
  apply, can, newGame, boardView, newCueId, pot, roundCount, isLastRound,
  multiplierLabel, reserveLeft, MAX_STRIKES, FINALE_DEFAULTS,
  finaleSum, finaleTotal, finalePoints, finaleShown,
} from './game.js';
import { SETS, RESERVE_FILE } from './sets.js';
import { SOUNDBOARD } from './sound.js';

const STATE_KEY = 'pult-game';
const UNDO_KEY = 'pult-undo';
const CODE_KEY = 'pult-code';
const UNDO_LIMIT = 80;

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

let state = load(STATE_KEY, null);
let undoStack = load(UNDO_KEY, []);
let link = null;
let code = '';
let sent = 0;
let view = state ? 'game' : 'setup';
const sets = {};
let reserve = null;
const latencies = [];

function load(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v === null || v === undefined ? fallback : v;
  } catch (e) {
    return fallback;
  }
}

function save() {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
    localStorage.setItem(UNDO_KEY, JSON.stringify(undoStack));
  } catch (e) {
    log('Speichern auf dem iPad fehlgeschlagen');
  }
}

/* ---------- Fragen laden (mit Kopie im iPad-Speicher für den Notfall) ---------- */

async function fetchJson(file) {
  const cacheKey = `fragen-cache:${file}`;
  try {
    const res = await fetch(file, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    localStorage.setItem(cacheKey, JSON.stringify(data));
    return data;
  } catch (e) {
    const cached = load(cacheKey, null);
    if (cached) {
      log(`${file}: offline, nehme gespeicherte Kopie`);
      return cached;
    }
    log(`${file} konnte nicht geladen werden (${e.message})`);
    return null;
  }
}

async function loadQuestions() {
  for (const s of SETS) {
    const data = await fetchJson(s.file);
    if (data) sets[s.id] = data;
  }
  reserve = await fetchJson(RESERVE_FILE);
  $('setSelect').innerHTML = SETS.filter((s) => sets[s.id])
    .map((s) => `<option value="${s.id}">${esc(sets[s.id].title)} (${sets[s.id].rounds.length} Runden)</option>`)
    .join('');
  const n = reserve ? reserve.questions.length : 0;
  const k = Object.keys(sets).length;
  $('setInfo').textContent = `${k} ${k === 1 ? 'Fragensatz' : 'Fragensätze'} geladen, ${n} Reservefragen für „Frage tauschen“ und Stechen. Spiel 2 nimmt die Reservefragen von hinten, damit sich bei zwei Partien nichts wiederholt.`;
}

const ctx = () => ({ set: state && sets[state.setId], reserve });

/* ---------- Protokoll ---------- */

function log(text) {
  const li = document.createElement('li');
  li.innerHTML = `<time>${new Date().toLocaleTimeString('de-DE')}</time>`;
  li.append(document.createTextNode(text));
  const list = $('log');
  list.prepend(li);
  while (list.children.length > 80) list.lastChild.remove();
}

/* ---------- Aktionen ---------- */

let lastAct = { key: '', at: 0 };

function act(type, payload = {}) {
  if (!state) return;
  // Doppeltipps abfangen
  const key = `${type}:${JSON.stringify(payload)}`;
  const now = Date.now();
  if (key === lastAct.key && now - lastAct.at < 450) return;
  lastAct = { key, at: now };

  const next = apply(state, type, { ...payload, now }, ctx());
  if (!next) return;
  undoStack.push(state);
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  state = next;
  commit();
}

function undo() {
  if (!undoStack.length) return;
  state = undoStack.pop();
  // Neue Ereignis-ID ohne Ton, damit die Tafel nichts Altes abspielt
  state.cue = { id: newCueId(), sounds: [] };
  commit();
  log('Rückgängig');
}

function commit() {
  save();
  push(false);
  render();
}

function push(replay) {
  if (!link || !state) return;
  if (link.send({ type: 'state', state: boardView(state), replay })) sent += 1;
  renderFoot();
}

/* ---------- Verbindung ---------- */

const STATUS_TEXT = {
  starting: 'Server …',
  connecting: 'Verbinde …',
  connected: 'Tafel verbunden',
  reconnecting: 'Verbinde neu …',
  'no-board': 'Tafel nicht gefunden',
  offline: 'Server nicht erreichbar',
};

function connect(newCode) {
  code = newCode;
  localStorage.setItem(CODE_KEY, code);
  $('codeInput').value = code;
  if (link) link.stop();
  latencies.length = 0;
  $('latency').textContent = '';
  log(`Verbinde mit Tafel ${code} …`);
  try {
    link = createPultLink({
      code,
      onStatus,
      onOpen: () => push(true),
      onMessage,
      onLatency,
      log,
    });
  } catch (e) {
    log(e.message);
  }
}

function onStatus(s) {
  const pill = $('status');
  pill.dataset.state = s;
  pill.textContent = STATUS_TEXT[s] || s;
  if (s !== 'connected') {
    $('latency').textContent = '';
    $('tafelWarn').hidden = true;
  }
}

function onLatency(ms) {
  latencies.push(ms);
  if (latencies.length > 10) latencies.shift();
  const avg = Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);
  $('latency').textContent = `${avg} ms`;
}

function onMessage(msg) {
  if (msg.type === 'buzz') {
    onBuzzer(msg);
    return;
  }
  if (msg.type !== 'info' || !msg.info) return;
  const i = msg.info;
  $('boardInfo').innerHTML =
    `Tafel: <b>${esc(i.device)}</b>, Bild <b>${esc(i.viewport)}</b> @${esc(i.dpr)}x, ` +
    `Ton <b>${esc(i.audio)}</b>${i.music ? `, Musik <b>${esc(MUSIC_TEXT[i.music] || i.music)}</b>` : ''}, wach <b>${i.wake ? 'ja' : 'nein'}</b>` +
    `${i.ownSounds ? `, eigene Sounds <b>${Number(i.ownSounds)}</b>` : ''}` +
    `${typeof i.buzzers === 'number' ? `, Buzzer <b>${i.buzzers ? 'verbunden' : 'keine'}</b>` : ''}, Version ${esc(i.version)}`;
  const warn = $('tafelWarn');
  warn.hidden = i.audio === 'running';
  warn.textContent = 'Tafel: Ton aus – dort einmal tippen';
}

const MUSIC_TEXT = { da: 'da', keine: 'keine Datei', 'lädt': 'lädt …', unbekannt: '–' };

/** Buzz-Buzzer an der Tafel: Der erste Druck im Duell zählt wie „Wer war schneller?“. */
function onBuzzer(msg) {
  const r = state && state.screen === 'round' && state.round;
  if (!r || r.phase !== 'duel' || r.buzz !== null || (msg.team !== 0 && msg.team !== 1)) return;
  act('buzz', { team: msg.team });
  log(`Buzzer ${Number(msg.buzzer) + 1} zuerst: ${state.teams[msg.team].name}`);
}

/* ---------- Darstellung ---------- */

const PHASE_LABEL = {
  intro: 'Ansage',
  duel: 'Duell',
  play: 'Raten',
  steal: 'Klauen',
  done: 'Runde vorbei',
};

function teamBtn(actName, t, label, extra = '') {
  const name = state.teams[t].name;
  return `<button class="btn team-${t ? 'b' : 'a'} ${extra}" data-act="${actName}" data-team="${t}" type="button">${esc(label.replace('%', name))}</button>`;
}

function render() {
  $('gameView').hidden = view !== 'game' || !state;
  $('setupView').hidden = view === 'game' && !!state;
  $('backToGame').hidden = !state;
  $('menuBtn').textContent = view === 'game' ? 'Einstellungen' : 'Zum Spiel';
  $('menuBtn').hidden = !state && view === 'setup';
  $('undoBtn').disabled = !undoStack.length;
  $('undoBtn').textContent = `↶ Rückgängig${undoStack.length ? ` (${undoStack.length})` : ''}`;
  if (!state) return;

  $('brandName').textContent = state.gameName;
  document.title = `${state.gameName} · Pult`;

  if (state.screen === 'finale' && state.finale) {
    renderFinale(state.finale);
    renderExtras(null);
    hideEmptyActions();
    renderFoot();
    return;
  }
  $('scoresTitle').textContent = 'Punkte';

  const r = state.screen === 'round' ? state.round : null;
  renderQuestion(r);
  renderAnswers(r);
  renderActions(r);
  renderScores(r);
  renderExtras(r);
  hideEmptyActions();
  renderFoot();
}

/** Leeren Bedienkasten ausblenden (z. B. am Spielende). */
function hideEmptyActions() {
  $('actions').closest('.card').hidden = !$('help').textContent.trim() && !$('actions').innerHTML.trim();
}

function renderQuestion(r) {
  const chip = $('phaseChip');
  if (state.screen === 'title') {
    $('roundInfo').textContent = state.setTitle;
    chip.textContent = 'Titelbild';
    chip.dataset.phase = 'intro';
    $('qText').textContent = 'Auf der Tafel läuft das Titelbild.';
    $('qHint').textContent = state.finale || state.round
      ? 'Mit „Zurück zum Spiel“ geht es weiter, wo du warst.'
      : 'Begrüße alle, stell die Teams vor und erkläre kurz die Regeln.';
    return;
  }
  if (state.screen === 'result') {
    const w = state.winner;
    $('roundInfo').textContent = 'Hauptrunden beendet';
    chip.textContent = 'Endstand';
    chip.dataset.phase = 'done';
    $('qText').textContent = w === null ? '' : `Ab ins Finale: ${state.teams[w].name}!`;
    $('qHint').textContent = 'Das Siegerteam wählt zwei Spieler. Spieler 2 verlässt den Raum, dann geht es los.';
    return;
  }
  if (!r) return;
  $('roundInfo').textContent = r.tiebreak
    ? 'Stechen (Reservefrage)'
    : `Runde ${r.index + 1} von ${roundCount(state)} · ${multiplierLabel(r.mult)}`;
  chip.textContent = PHASE_LABEL[r.phase];
  chip.dataset.phase = r.phase;
  $('qText').textContent = r.q.question;
  $('qHint').textContent = r.q.hint;
}

function renderAnswers(r) {
  $('answersCard').hidden = !r;
  if (!r) return;
  const canReveal = r.phase !== 'intro';
  $('answers').innerHTML = r.q.answers.map((a, i) => {
    const o = r.open[i];
    const cls = o === 'p' ? 'open' : o === 'r' ? 'rest' : '';
    const alt = a.alt.length ? `<small>zählt auch: ${esc(a.alt.join(', '))}</small>` : '';
    return `<li><button class="ans-btn ${cls}" data-act="reveal" data-i="${i}" type="button" ${o || !canReveal ? 'disabled' : ''}>
      <span class="rank">${i + 1}</span>
      <span class="txt">${esc(a.text)}${alt}</span>
      <span class="pts">${a.points}</span>
    </button></li>`;
  }).join('');
}

function renderActions(r) {
  const help = $('help');
  const box = $('actions');
  const T = (t) => state.teams[t].name;

  if (state.screen === 'title') {
    help.textContent = state.walkIn
      ? 'Einlauf läuft: Applaus ohne Ende (mit Musik, falls vorhanden). Ausblenden, bevor du sprichst.'
      : '';
    const walk = state.walkIn
      ? '<button class="btn" data-act="toggleWalkIn" type="button">🔉 Einlauf ausblenden</button>'
      : '<button class="btn" data-act="toggleWalkIn" type="button">🎵 Einlauf starten (Applaus + Musik)</button>';
    box.innerHTML = walk + (state.finale || state.round
      ? `<button class="btn gold big" data-act="resumeRound" type="button">Zurück zum Spiel</button>`
      : `<button class="btn gold big" data-act="startRound" data-index="0" type="button">Runde 1 starten</button>`);
    return;
  }
  if (state.screen === 'result') {
    help.textContent = `Endstand: ${T(0)} ${state.teams[0].score} – ${state.teams[1].score} ${T(1)}`;
    box.innerHTML = can(state, 'startFinale', {}, ctx())
      ? '<button class="btn gold big" data-act="startFinale" type="button">Finale starten</button>'
      : '<p class="info">Für diesen Fragensatz gibt es keine Finalfragen.</p>';
    return;
  }
  if (!r) return;

  switch (r.phase) {
    case 'intro':
      help.textContent = r.tiebreak
        ? 'Gleichstand! Je ein Spieler pro Team ans Buzzern. Die höher platzierte Antwort gewinnt.'
        : 'Die Tafel zeigt die Rundenansage. Lies die Frage vor und zeig sie dann auf der Tafel.';
      box.innerHTML = '<button class="btn gold big" data-act="showQuestion" type="button">Frage auf die Tafel</button>';
      break;
    case 'duel':
      help.textContent = r.tiebreak
        ? 'Wer zuerst buzzert, antwortet. Antwort in der Liste antippen oder X. Dann den Sieger des Stechens wählen.'
        : 'Wer zuerst buzzert, antwortet. Antwort in der Liste antippen oder X. Die höher platzierte Antwort gewinnt das Spielrecht.';
      box.innerHTML = `
        <div class="label">Wer war schneller?</div>
        <div class="pair">${teamBtn('buzz', 0, '%')}${teamBtn('buzz', 1, '%')}</div>
        <button class="btn red big" data-act="strike" type="button">✕ Falsch</button>
        <div class="label">${r.tiebreak ? 'Stechen gewonnen:' : 'Spielrecht an:'}</div>
        <div class="pair">
          ${teamBtn(r.tiebreak ? 'tiebreakWin' : 'giveControl', 0, '%', 'strong')}
          ${teamBtn(r.tiebreak ? 'tiebreakWin' : 'giveControl', 1, '%', 'strong')}
        </div>`;
      break;
    case 'play':
      help.textContent = `Am Zug: ${T(r.control)}. Richtige Antworten in der Liste antippen. Fehler: ${r.strikes} von ${MAX_STRIKES}.`;
      box.innerHTML = `<button class="btn red big" data-act="strike" type="button">✕ Falsch (${r.strikes + 1}. Fehler)</button>`;
      break;
    case 'steal':
      help.textContent = `Klau-Chance für ${T(1 - r.control)}: genau eine Antwort. Ist sie richtig, in der Liste antippen, dann gibt es den Topf.`;
      box.innerHTML = `<button class="btn red big" data-act="strike" type="button">✕ Falsch geklaut – Topf an ${esc(T(r.control))}</button>`;
      break;
    case 'done': {
      const who = r.awardedTo === null ? '' : `${r.awarded} Punkte für ${T(r.awardedTo)}${r.stolen ? ' (geklaut)' : ''}.`;
      help.textContent = `${who} Du kannst den Rest einzeln oder auf einmal aufdecken.`;
      const nextLabel = isLastRound(state) ? 'Zum Endstand →' : `Runde ${r.index + 2} starten →`;
      box.innerHTML = `
        <button class="btn big" data-act="revealRest" type="button" ${can(state, 'revealRest') ? '' : 'disabled'}>Rest aufdecken</button>
        <button class="btn gold big" data-act="nextRound" type="button">${nextLabel}</button>`;
      break;
    }
    default:
      box.innerHTML = '';
  }
}

function renderScores(r) {
  const p = r ? pot(r) : 0;
  const rows = state.teams.map((t, i) => `
    <div class="score-row team-${i ? 'b' : 'a'} ${r && r.control === i && r.phase === 'play' ? 'active' : ''}">
      <button class="name" data-act="rename" data-team="${i}" type="button">${esc(t.name)}</button>
      <span class="score">${t.score}</span>
      <button class="btn ghost small" data-act="editScore" data-team="${i}" type="button">ändern</button>
    </div>`).join('');
  const potRow = r && r.phase !== 'done' && r.phase !== 'intro'
    ? `<div class="pot-row">Topf: <b>${p}</b>${r.mult > 1 ? ` (×${r.mult})` : ''}</div>` : '';
  $('scores').innerHTML = rows + potRow;
}

function renderExtras(r) {
  const c = ctx();
  const left = reserveLeft(state, reserve);
  const swapOk = can(state, 'swapQuestion', {}, c);
  const awardOk = r && can(state, 'award', { team: 0 }, c);
  $('extras').innerHTML = `
    ${state.screen === 'finale' ? ''
      : `<button class="btn" data-act="swapQuestion" type="button" ${swapOk ? '' : 'disabled'}>Frage tauschen (${left} übrig)</button>`}
    <button class="btn ${state.pause ? 'on' : ''}" data-act="togglePause" type="button">Tafel: Pause ${state.pause ? 'an' : 'aus'}</button>
    ${state.screen !== 'title'
      ? '<button class="btn" data-act="showTitle" type="button">Titelbild zeigen</button>'
      : ''}
    ${awardOk ? `
      ${teamBtn('award', 0, 'Topf an %', 'outline')}
      ${teamBtn('award', 1, 'Topf an %', 'outline')}` : ''}`;
}

/* ---------- Finale am Pult ---------- */

const FINALE_CHIP = { intro: ['Ansage', 'intro'], answer: ['', 'play'], reveal: ['Aufdecken', 'duel'], done: ['Ende', 'done'] };

function entryLabel(f, p, qi) {
  const e = f.entries[p][qi];
  if (!e) return '<span class="none">–</span>';
  if (e.idx >= 0) return `${esc(f.qs[qi].answers[e.idx].text)} <b>${finalePoints(f, p, qi)}</b>`;
  return `<i>${e.text ? esc(e.text) : 'nicht dabei'}</i> <b>0</b>`;
}

function timerSeconds(f) {
  const t = f.timer;
  const ms = t.running ? Math.max(0, t.endsAt - Date.now()) : t.remaining;
  return Math.ceil(ms / 1000);
}

function renderFinale(f) {
  const team = state.teams[f.team].name;
  const player = f.player + 1;
  const q = f.qs[f.cur];
  const chip = $('phaseChip');
  const [chipText, chipPhase] = FINALE_CHIP[f.phase];
  chip.textContent = chipText || `Spieler ${player}`;
  chip.dataset.phase = chipPhase;
  $('roundInfo').textContent = `Finale · ${team} · Spieler ${player}`;

  const help = $('help');
  const box = $('actions');
  $('answersCard').hidden = f.phase !== 'answer';

  if (f.phase === 'intro') {
    $('qText').textContent = 'Finale! Spieler 1 bereit machen.';
    $('qHint').textContent = `Spieler 2 verlässt den Raum. Spieler 1 hat ${f.times[0]} Sekunden für 5 Fragen, Spieler 2 danach ${f.times[1]} Sekunden. Ziel: ${f.target} Punkte.`;
    help.textContent = '';
    box.innerHTML = '<button class="btn gold big" data-act="finalePlayerReady" type="button">Spieler 1 bereit</button>';
  }

  if (f.phase === 'answer') {
    $('qText').textContent = `Frage ${f.cur + 1}: ${q.question}`;
    const first = f.player === 1 ? f.entries[0][f.cur] : null;
    $('qHint').innerHTML = f.player === 1
      ? `Spieler 1 hat gesagt: <b>${first ? (first.idx >= 0 ? esc(q.answers[first.idx].text) : esc(first.text || 'nicht dabei')) : '–'}</b>. Gleiche Antwort → „Doppelt“.`
      : 'Antwort in der Liste antippen. Nicht in der Liste → „Nicht dabei“. Zögern → „Weiter“.';
    const mine = f.entries[f.player][f.cur];
    $('answers').innerHTML = q.answers.map((a, i) => {
      const isMine = mine && mine.idx === i;
      const isFirst = first && first.idx === i;
      const alt = a.alt.length ? `<small>zählt auch: ${esc(a.alt.join(', '))}</small>` : '';
      return `<li><button class="ans-btn ${isMine ? 'open' : ''} ${isFirst ? 'p1' : ''}" data-act="finaleAnswer" data-i="${i}" type="button">
        <span class="rank">${i + 1}</span>
        <span class="txt">${esc(a.text)}${isFirst ? ' <em>Spieler 1</em>' : ''}${alt}</span>
        <span class="pts">${a.points}</span>
      </button></li>`;
    }).join('');

    const t = f.timer;
    help.textContent = '';
    box.innerHTML = `
      <div class="timer-row">
        <div id="fpTime" class="timer-big ${t.running ? 'running' : ''}">${timerSeconds(f)}</div>
        <div class="timer-btns">
          ${t.running
            ? '<button class="btn red" data-act="timerStop" type="button">■ Zeit stoppen</button>'
            : `<button class="btn gold" data-act="timerStart" type="button" ${t.remaining > 0 ? '' : 'disabled'}>▶ Zeit starten</button>`}
          <button class="btn ghost" data-act="timerReset" type="button">↺ Zeit neu</button>
        </div>
      </div>
      <div class="pair">
        <button class="btn" data-act="finaleAnswer" data-i="-1" type="button">Nicht dabei</button>
        <button class="btn" data-act="finaleSkip" type="button">Weiter →</button>
      </div>
      ${f.player === 1 ? '<button class="btn red" data-act="finaleDouble" type="button">Doppelt!</button>' : ''}
      <button class="btn outline-gold" data-act="finaleStartReveal" type="button">Antworten aufdecken →</button>`;
  }

  if (f.phase === 'reveal' || f.phase === 'done') {
    const total = 2 * f.qs.length;
    if (f.phase === 'reveal' && f.step < total) {
      const qi = Math.floor(f.step / 2);
      const what = f.step % 2 === 0 ? 'Antwort' : 'Punkte';
      $('qText').textContent = `Spieler ${player} aufdecken`;
      $('qHint').textContent = `Frage ${qi + 1}: ${f.qs[qi].question}`;
      help.textContent = '';
      box.innerHTML = `<button class="btn gold big" data-act="finaleReveal" type="button">${what} ${qi + 1} zeigen</button>`;
    } else if (f.phase === 'reveal') {
      const sum = finaleSum(f);
      $('qText').textContent = `Spieler 1: ${sum} Punkte`;
      $('qHint').textContent = `Spieler 2 braucht noch ${Math.max(0, f.target - sum)} Punkte. Hol Spieler 2 herein.`;
      help.textContent = '';
      box.innerHTML = '<button class="btn gold big" data-act="finaleNextPlayer" type="button">Spieler 2 holen</button>';
    } else {
      const sum = finaleSum(f);
      $('qText').textContent = f.result === 'win' ? `Geschafft! ${sum} Punkte` : `Knapp vorbei: ${sum} Punkte`;
      $('qHint').textContent = 'Das Spiel ist zu Ende. Ein neues Spiel startest du unter „Einstellungen“.';
      help.textContent = '';
      box.innerHTML = '';
    }
  }

  // Übersicht aller Antworten
  $('scoresTitle').textContent = 'Übersicht';
  const canSelect = f.phase === 'answer';
  const rows = f.qs.map((qq, qi) => {
    const cells = [0, 1].map((p) => {
      const e = f.entries[p][qi];
      const edit = e && e.idx === -1
        ? ` <button class="btn ghost small" data-act="finaleTextEdit" data-player="${p}" data-q="${qi}" type="button">✎</button>` : '';
      const hidden = (f.phase === 'reveal' || f.phase === 'done') && p <= f.player && !finaleShown(f, p, qi, 'pts') ? ' pending' : '';
      return `<td class="${hidden}">${p > f.player ? '' : entryLabel(f, p, qi)}${edit}</td>`;
    }).join('');
    const current = canSelect && qi === f.cur ? 'current' : '';
    const sel = canSelect ? `data-act="finaleSelect" data-q="${qi}"` : '';
    return `<tr class="${current}" ${sel}><th>${qi + 1}</th>${cells}</tr>`;
  }).join('');
  $('scores').innerHTML = `
    <table class="ftable">
      <thead><tr><th></th><th>Spieler 1</th><th>Spieler 2</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="pot-row">Auf der Tafel: <b>${finaleSum(f)}</b> · alle Antworten: ${finaleTotal(f)} · Ziel: ${f.target}</div>`;
}

/* Timer am Pult: Anzeige aktualisieren und Ablauf melden */
setInterval(() => {
  const f = state && state.screen === 'finale' && state.finale;
  if (!f || f.phase !== 'answer') return;
  const el = $('fpTime');
  if (el) {
    el.textContent = String(timerSeconds(f));
    el.classList.toggle('urgent', f.timer.running && timerSeconds(f) <= 5);
  }
  if (f.timer.running && Date.now() >= f.timer.endsAt) act('timeUp');
}, 200);

function renderFoot() {
  $('foot').textContent = `Version ${VERSION} · gesendet: ${sent}`;
}

/* ---------- Bedienung ---------- */

const CONFIRM = {
  swapQuestion: (r) => (r && r.open.some(Boolean)
    ? 'Es sind schon Antworten aufgedeckt. Trotzdem eine neue Frage nehmen?' : null),
  award: (_r, p) => `Topf von Hand an ${state.teams[p.team].name} geben?`,
  finaleStartReveal: () => {
    const f = state.finale;
    const open = f.entries[f.player].some((e) => !e);
    if (f.timer.running) return 'Die Zeit läuft noch. Trotzdem schon aufdecken?';
    if (open && f.timer.remaining > 0) return 'Noch nicht alle Fragen beantwortet. Trotzdem aufdecken?';
    return null;
  },
};

/** Klang direkt auf der Tafel abspielen, ohne Spielzug (nicht rückgängig zu machen, nicht nötig). */
function sendSfx(name) {
  if (link && link.send({ type: 'sfx', name })) {
    sent += 1;
    renderFoot();
  } else {
    log('Tafel nicht verbunden: Klang nicht gesendet');
  }
}

document.addEventListener('click', (e) => {
  const sfx = e.target.closest('[data-sfx]');
  if (sfx) {
    sendSfx(sfx.dataset.sfx);
    return;
  }
  const btn = e.target.closest('[data-act]');
  if (!btn || btn.disabled) return;
  const type = btn.dataset.act;
  const payload = {};
  if (btn.dataset.team !== undefined) payload.team = Number(btn.dataset.team);
  if (btn.dataset.i !== undefined) payload.i = Number(btn.dataset.i);
  if (btn.dataset.index !== undefined) payload.index = Number(btn.dataset.index);
  if (btn.dataset.q !== undefined) payload.q = Number(btn.dataset.q);
  if (btn.dataset.player !== undefined) payload.player = Number(btn.dataset.player);

  if (type === 'finaleTextEdit') {
    const e = state.finale && state.finale.entries[payload.player][payload.q];
    const text = prompt('Was hat der Spieler gesagt? (erscheint mit 0 Punkten auf der Tafel)', (e && e.text) || '');
    if (text === null) return;
    act('finaleText', { player: payload.player, q: payload.q, text: text.trim() });
    return;
  }

  if (type === 'editScore') {
    const t = state.teams[payload.team];
    const input = prompt(`Neuer Punktestand für ${t.name}:`, String(t.score));
    if (input === null) return;
    const score = Number(input.replace(',', '.'));
    if (!Number.isFinite(score)) return;
    act('setScore', { team: payload.team, score });
    return;
  }
  if (type === 'rename') {
    const t = state.teams[payload.team];
    const name = prompt('Neuer Teamname:', t.name);
    if (!name || !name.trim()) return;
    act('setTeamName', { team: payload.team, name: name.trim().slice(0, 24) });
    return;
  }

  const ask = CONFIRM[type] && CONFIRM[type](state.round, payload);
  if (ask && !confirm(ask)) return;
  act(type, payload);
});

$('undoBtn').addEventListener('click', undo);

$('menuBtn').addEventListener('click', () => {
  view = view === 'game' ? 'setup' : 'game';
  render();
  window.scrollTo(0, 0);
});

$('backToGame').addEventListener('click', () => {
  view = 'game';
  render();
  window.scrollTo(0, 0);
});

$('newGameForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const set = sets[$('setSelect').value];
  if (!set) {
    alert('Die Fragen sind noch nicht geladen. Besteht eine Internetverbindung?');
    return;
  }
  if (state && !confirm('Das laufende Spiel wird verworfen. Neues Spiel starten?')) return;
  const teamNames = [$('team1').value.trim() || 'Team Pink', $('team2').value.trim() || 'Team Blau'];
  const gameName = $('gameName').value.trim() || 'Weihnachtsduell';
  const num = (id, fallback, min, max) => {
    const n = Math.round(Number($(id).value));
    return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
  };
  const finale = {
    times: [num('time1', FINALE_DEFAULTS.times[0], 5, 120), num('time2', FINALE_DEFAULTS.times[1], 5, 120)],
    target: num('target', FINALE_DEFAULTS.target, 50, 500),
  };
  localStorage.setItem('pult-setup', JSON.stringify({ gameName, teamNames, finale }));
  state = newGame({ set, teamNames, gameName, finale });
  undoStack = [];
  view = 'game';
  commit();
  log(`Neues Spiel: ${teamNames[0]} gegen ${teamNames[1]}, ${set.title}`);
  window.scrollTo(0, 0);
});

$('codeInput').addEventListener('input', (e) => {
  e.target.value = normalizeCode(e.target.value);
});

$('codeForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const c = normalizeCode($('codeInput').value);
  if (!isValidCode(c)) {
    log('Bitte den 4-stelligen Code von der Tafel eingeben');
    return;
  }
  $('codeInput').blur();
  connect(c);
});

$('reconnect').addEventListener('click', () => {
  if (link) link.restart();
  else if (isValidCode(code)) connect(code);
});

// Bildschirm wach halten, sobald das erste Mal getippt wird
document.addEventListener('pointerdown', () => keepScreenOn(), { once: true });

/* ---------- Start ---------- */

const lastSetup = load('pult-setup', null);
if (lastSetup) {
  $('gameName').value = lastSetup.gameName || 'Weihnachtsduell';
  $('team1').value = lastSetup.teamNames[0] || '';
  $('team2').value = lastSetup.teamNames[1] || '';
  if (lastSetup.finale) {
    $('time1').value = lastSetup.finale.times[0];
    $('time2').value = lastSetup.finale.times[1];
    $('target').value = lastSetup.finale.target;
  }
}

$('soundboard').innerHTML = SOUNDBOARD
  .map(([name, label]) => `<button class="btn${name === 'stop' ? ' ghost' : ''}" data-sfx="${name}" type="button">${esc(label)}</button>`)
  .join('');

render();
loadQuestions().then(render);

if (!window.Peer && !(window.peerjs && window.peerjs.Peer)) {
  log('Die Verbindungsbibliothek konnte nicht geladen werden. Besteht eine Internetverbindung?');
}

const fromUrl = normalizeCode(new URLSearchParams(location.search).get('code'));
const saved = localStorage.getItem(CODE_KEY);
const startCode = isValidCode(fromUrl) ? fromUrl : saved;
if (isValidCode(startCode)) {
  connect(startCode);
} else {
  log('Code von der Tafel eingeben und „Verbinden“ tippen');
}
