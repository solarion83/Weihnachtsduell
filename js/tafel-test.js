import { createBoardLink, randomCode, isValidCode } from './sync.js';
import { unlockAudio, audioState, play } from './sound.js';
import { keepScreenOn, wakeLockActive, tryFullscreen, deviceLabel } from './device.js';
import { VERSION } from './version.js';

// Feste Testantworten, nur für den Verbindungstest
const TEST_ANSWERS = [
  ['Geschenke', 38],
  ['Tannenbaum', 27],
  ['Plätzchen', 19],
  ['Lametta', 9],
];

const CODE_KEY = 'tafel-code';
const $ = (id) => document.getElementById(id);

let code = localStorage.getItem(CODE_KEY);
if (!isValidCode(code)) {
  code = randomCode();
  localStorage.setItem(CODE_KEY, code);
}

let link = null;
let status = 'starting';
let hasState = false;
let lastCueId = null;
let received = 0;
let lastUpdate = 0;

/* ---------- Bühne auf den Bildschirm skalieren ---------- */

function fitStage() {
  const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  $('stage').style.transform = `translate(-50%, -50%) scale(${scale})`;
}
window.addEventListener('resize', () => { fitStage(); sendInfo(); });
fitStage();

/* ---------- Aufbau ---------- */

function showCode() {
  $('code').innerHTML = [...code].map((ch) => `<span>${ch}</span>`).join('');
  $('codeSmall').textContent = `Code ${code}`;
}

function buildTiles() {
  $('tiles').innerHTML = TEST_ANSWERS.map(([text, pts], i) => `
    <div class="tile" data-i="${i}">
      <div class="tile-inner">
        <div class="face front"><span class="num">${i + 1}</span></div>
        <div class="face back"><span class="ans">${text}</span><span class="pts">${pts}</span></div>
      </div>
    </div>`).join('');
}

/* ---------- Verbindung ---------- */

const STATUS_TEXT = {
  starting: 'Verbinde mit Server …',
  waiting: 'Warte auf Pult',
  connected: 'Pult verbunden',
  offline: 'Server nicht erreichbar',
  'code-taken': 'Code wird freigegeben …',
};

const DETAIL_TEXT = {
  starting: 'Melde mich beim Vermittlungsserver an …',
  waiting: 'Bereit. Warte auf das Pult.',
  offline: 'Keine Verbindung zum Vermittlungsserver. Ich versuche es weiter …',
  'code-taken': 'Der Code ist noch belegt (z. B. nach dem Neuladen). Ich versuche es weiter …',
};

function onStatus(s) {
  status = s;
  const pill = $('status');
  pill.dataset.state = s;
  pill.textContent = STATUS_TEXT[s] || s;
  $('pairingDetail').textContent = DETAIL_TEXT[s] || '';
  // Hat die Tafel schon einen Spielstand, bleibt das Brett stehen; sonst Code zeigen.
  $('pairing').hidden = hasState;
  $('board').hidden = !hasState;
  $('board').classList.toggle('stale', hasState && s !== 'connected');
  if (s === 'connected') sendInfo();
  renderFoot();
}

function onMessage(msg) {
  if (msg.type === 'state') {
    received += 1;
    lastUpdate = Date.now();
    render(msg.state, !!msg.replay);
  }
}

function start() {
  showCode();
  try {
    link = createBoardLink({
      code,
      onStatus,
      onMessage,
      log: (m) => console.log('[Tafel]', m),
    });
  } catch (e) {
    $('pairingDetail').textContent = e.message;
  }
}

function sendInfo() {
  if (!link || !link.connected) return;
  link.send({
    type: 'info',
    info: {
      device: deviceLabel(),
      viewport: `${window.innerWidth}×${window.innerHeight}`,
      dpr: window.devicePixelRatio,
      audio: audioState(),
      wake: wakeLockActive(),
      version: VERSION,
    },
  });
}
setInterval(sendInfo, 5000);

/* ---------- Darstellung ---------- */

function render(state, replay) {
  if (!hasState) {
    hasState = true;
    onStatus(status);
  }

  document.querySelectorAll('.tile').forEach((el, i) => {
    el.classList.toggle('open', !!(state.tiles && state.tiles[i]));
  });

  const strikes = Math.max(0, Math.min(3, state.strikes || 0));
  $('strikes').innerHTML = '<span>X</span>'.repeat(strikes);
  $('counter').textContent = state.counter || 0;
  $('msg').textContent = state.text || '';

  // Sounds nur bei neuen Ereignissen abspielen, nicht beim Nachsenden nach einer Neuverbindung.
  const cue = state.cue;
  if (cue && cue.id !== lastCueId) {
    lastCueId = cue.id;
    if (!replay) fireCue(cue);
  }
  renderFoot();
}

function fireCue(cue) {
  play(cue.sound);
  if (cue.flash) {
    const x = $('bigX');
    x.classList.remove('show');
    void x.offsetWidth; // Animation neu starten
    x.classList.add('show');
  }
}

function renderFoot() {
  const ago = lastUpdate ? `${Math.round((Date.now() - lastUpdate) / 1000)} s` : '–';
  $('foot').textContent = [
    `Version ${VERSION}`,
    `Nachrichten ${received} (letzte vor ${ago})`,
    `Bild ${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}x`,
    `Ton ${audioState()}`,
    `Wach ${wakeLockActive() ? 'ja' : 'nein'}`,
  ].join('  ·  ');
}
setInterval(renderFoot, 1000);

/* ---------- Start ---------- */

buildTiles();
showCode();
renderFoot();

if (!window.Peer && !(window.peerjs && window.peerjs.Peer)) {
  const err = $('loadError');
  err.hidden = false;
  err.textContent = 'Die Verbindungsbibliothek konnte nicht geladen werden. Besteht eine Internetverbindung?';
}

$('startBtn').addEventListener('click', () => {
  tryFullscreen();
  unlockAudio();
  keepScreenOn().then(renderFoot);
  $('startOverlay').hidden = true;
  start();
});

$('newCode').addEventListener('click', () => {
  code = randomCode();
  localStorage.setItem(CODE_KEY, code);
  if (link) link.stop();
  start();
});
