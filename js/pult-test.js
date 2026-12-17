import { createPultLink, normalizeCode, isValidCode } from './sync.js';
import { keepScreenOn } from './device.js';
import { VERSION } from './version.js';

const STATE_KEY = 'pult-test-state';
const CODE_KEY = 'pult-code';
const TILE_LABELS = ['Geschenke', 'Tannenbaum', 'Plätzchen', 'Lametta'];
const $ = (id) => document.getElementById(id);

const freshState = () => ({ tiles: [false, false, false, false], strikes: 0, counter: 0, text: '', cue: null });

let state = loadState();
let link = null;
let code = '';
let sent = 0;
let cueCounter = 0;
const latencies = [];

function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(STATE_KEY));
    if (s && Array.isArray(s.tiles)) return s;
  } catch (e) { /* kaputt oder leer */ }
  return freshState();
}

function saveState() {
  localStorage.setItem(STATE_KEY, JSON.stringify(state));
}

/* ---------- Protokoll ---------- */

function log(text) {
  const li = document.createElement('li');
  const time = new Date().toLocaleTimeString('de-DE');
  li.innerHTML = `<time>${time}</time>`;
  li.append(document.createTextNode(text));
  const list = $('log');
  list.prepend(li);
  while (list.children.length > 60) list.lastChild.remove();
}

/* ---------- Zustand ändern und senden ---------- */

function update(change, cue) {
  change(state);
  if (cue) state.cue = { id: `${Date.now()}-${cueCounter++}`, ...cue };
  saveState();
  push(false);
  renderControls();
}

function push(replay) {
  if (!link) return;
  if (link.send({ type: 'state', state, replay })) {
    sent += 1;
  } else if (!replay) {
    log('Nicht verbunden: Änderung wird nach dem Verbinden übertragen');
  }
  renderFoot();
}

/* ---------- Verbindung ---------- */

const STATUS_TEXT = {
  starting: 'Server …',
  connecting: 'Verbinde …',
  connected: 'Verbunden',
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
  if (s !== 'connected') $('latency').textContent = '';
}

function onLatency(ms) {
  latencies.push(ms);
  if (latencies.length > 10) latencies.shift();
  const avg = Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);
  $('latency').textContent = `${ms} ms (Ø ${avg})`;
}

function onMessage(msg) {
  if (msg.type === 'info' && msg.info) {
    const i = msg.info;
    $('boardInfo').innerHTML =
      `Tafel: <b>${i.device}</b>, Bild <b>${i.viewport}</b> @${i.dpr}x, ` +
      `Ton <b>${i.audio}</b>, wach <b>${i.wake ? 'ja' : 'nein'}</b>, Version ${i.version}`;
  }
}

/* ---------- Bedienung ---------- */

function renderControls() {
  $('tileButtons').innerHTML = TILE_LABELS.map((label, i) =>
    `<button class="btn ${state.tiles[i] ? 'on' : ''}" data-tile="${i}" type="button">${i + 1}. ${label}</button>`
  ).join('');
  $('strike').textContent = `X Fehler (${state.strikes}/3)`;
}

function renderFoot() {
  $('foot').textContent = `Version ${VERSION} · gesendet: ${sent} · Zähler: ${state.counter}`;
}

$('tileButtons').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-tile]');
  if (!btn) return;
  const i = Number(btn.dataset.tile);
  const opening = !state.tiles[i];
  update((s) => { s.tiles[i] = opening; }, opening ? { sound: 'ding' } : null);
});

$('strike').addEventListener('click', () => {
  update((s) => { s.strikes = Math.min(3, s.strikes + 1); }, { sound: 'wrong', flash: true });
});
$('clearStrikes').addEventListener('click', () => update((s) => { s.strikes = 0; }));

document.querySelectorAll('[data-sound]').forEach((btn) => {
  btn.addEventListener('click', () => update(() => {}, { sound: btn.dataset.sound }));
});

$('plus').addEventListener('click', () => update((s) => { s.counter += 1; }));

$('burst').addEventListener('click', () => {
  const target = state.counter + 20;
  log(`Schnelltest: 20 Änderungen, Zähler soll auf ${target} enden`);
  let n = 0;
  const timer = setInterval(() => {
    update((s) => { s.counter += 1; });
    if (++n >= 20) clearInterval(timer);
  }, 30);
});

$('reset').addEventListener('click', () => {
  state = freshState();
  saveState();
  push(false);
  renderControls();
});

$('textForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('textInput').value.trim();
  update((s) => { s.text = text; });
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

renderControls();
renderFoot();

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
