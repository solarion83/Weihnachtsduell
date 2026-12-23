/*
 * Tafel (TV): zeichnet, was das Pult schickt, und spielt die Effekte.
 * Sie kennt keine Lösungen, nur aufgedeckte Antworten.
 */
import { createBoardLink, randomCode, isValidCode } from './sync.js';
import { unlockAudio, audioState, play, SFX, startWalkIn, stopWalkIn, walkInRunning, musicState, customCount, soundLength } from './sound.js';
import { keepScreenOn, wakeLockActive, tryFullscreen, deviceLabel } from './device.js';
import { VERSION } from './version.js';
import { createBuzzers, loadTeams, RED } from './buzz.js';

const CODE_KEY = 'tafel-code';
const $ = (id) => document.getElementById(id);
const stage = $('stage');

let code = localStorage.getItem(CODE_KEY);
if (!isValidCode(code)) {
  code = randomCode();
  localStorage.setItem(CODE_KEY, code);
}

let link = null;
let status = 'starting';
let view = null;
let lastCueId = null;
let received = 0;
let lastUpdate = 0;
let gridKey = null;
const timers = [];

/* ---------- Bühne auf den Bildschirm skalieren ---------- */

function fitStage() {
  const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
}
window.addEventListener('resize', () => { fitStage(); sendInfo(); });
fitStage();

/* ---------- Hilfen ---------- */

function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

/** Zahl hochzählen lassen statt springen. */
function animateNumber(el, to, instant) {
  const from = Number(el.dataset.v || 0);
  el.dataset.v = String(to);
  cancelAnimationFrame(el._raf);
  if (instant || from === to) {
    el.textContent = String(to);
    return;
  }
  const start = performance.now();
  const duration = 900;
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = String(Math.round(from + (to - from) * eased));
    if (t < 1) el._raf = requestAnimationFrame(step);
  };
  el._raf = requestAnimationFrame(step);
}

/**
 * Antworttext möglichst groß zeigen: erst einzeilig verkleinern, bei langen
 * Antworten lieber zweizeilig und größer als einzeilig und winzig.
 */
function fitText(el, max, min) {
  const oneLineMin = Math.round(max * 0.75);
  el.classList.remove('wrap');
  let size = max;
  el.style.fontSize = `${size}px`;
  while (el.scrollWidth > el.clientWidth && size > oneLineMin) {
    size -= 2;
    el.style.fontSize = `${size}px`;
  }
  if (el.scrollWidth <= el.clientWidth) return;

  // Zweizeilig: so groß wie möglich, solange es in die Höhe des Felds passt
  el.classList.add('wrap');
  const avail = el.parentElement.clientHeight - 12;
  size = max;
  el.style.fontSize = `${size}px`;
  while ((el.scrollHeight > avail || el.scrollWidth > el.clientWidth) && size > min) {
    size -= 2;
    el.style.fontSize = `${size}px`;
  }
}

/** Einzeiligen Text (z. B. den Spielnamen) auf die verfügbare Breite verkleinern. */
function fitWidth(el, max, min) {
  let size = max;
  el.style.fontSize = `${size}px`;
  while (el.scrollWidth > el.clientWidth && size > min) {
    size -= 4;
    el.style.fontSize = `${size}px`;
  }
}

/** Frage auf höchstens zwei Zeilen bringen. */
function fitQuestion(el) {
  let size = 62;
  el.style.fontSize = `${size}px`;
  while (el.scrollHeight > el.clientHeight + size * 0.3 && size > 36) {
    size -= 2;
    el.style.fontSize = `${size}px`;
  }
}

/* ---------- Antwort Buchstabe für Buchstabe aufbauen ---------- */

/*
 * Eine richtige Antwort baut sich von links nach rechts auf, solange der Ton „Richtig“
 * klingt. Danach erscheinen ihre Punkte, und Topf und Punktestand zählen hoch.
 */
const DING_MS = 900; // hörbare Länge des eingebauten Tons
const TYPE_MAX_MS = 10000;
let typing = null; // { tile, ans, text, timer }

const dingMs = () => Math.min(TYPE_MAX_MS, soundLength('ding', DING_MS));

function typeAnswer(tile, ans, text) {
  finishTyping();
  const total = dingMs();
  const letters = [...text];
  const lead = Math.min(300, total * 0.2); // bis dahin ist das Feld umgedreht
  const step = (total - lead) / letters.length;
  ans.replaceChildren(...letters.map((ch, i) => {
    const span = document.createElement('span');
    span.className = 'letter';
    span.style.animationDelay = `${Math.round(lead + i * step)}ms`;
    span.textContent = ch;
    return span;
  }));
  tile.classList.add('typing');
  typing = { tile, ans, text, timer: setTimeout(() => { finishTyping(); drawNumbers(view, false); }, total) };
}

function finishTyping() {
  if (!typing) return;
  const { tile, ans, text, timer } = typing;
  typing = null;
  clearTimeout(timer);
  ans.textContent = text;
  tile.classList.remove('typing');
}

/** Punktestände und Topf; warten, solange sich eine Antwort noch aufbaut. */
function drawNumbers(v, instant) {
  if (typing) return;
  ['teamA', 'teamB'].forEach((id, t) => animateNumber($(id).querySelector('.team-score'), v.teams[t].score, instant));
  const r = v.round;
  if (r) animateNumber($('pot'), r.phase === 'done' ? 0 : r.pot, instant);
}

function later(fn, ms) {
  if (!ms) return fn();
  timers.push(setTimeout(fn, ms));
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
  // Hat die Tafel schon ein Bild, bleibt es stehen; unten rechts erscheint nur ein Hinweis.
  $('conn').hidden = !view || s === 'connected';
  if (s === 'connected') sendInfo();
  renderFoot();
}

function onMessage(msg) {
  if (msg.type === 'state' && msg.state) {
    received += 1;
    lastUpdate = Date.now();
    render(msg.state, !!msg.replay);
  } else if (msg.type === 'sfx' && SFX.includes(msg.name)) {
    play(msg.name);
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
      music: musicState(),
      ownSounds: customCount(),
      wake: wakeLockActive(),
      buzzers: buzzers ? buzzers.count : null,
      version: VERSION,
    },
  });
}
setInterval(sendInfo, 5000);

function showCode() {
  $('code').innerHTML = [...code].map((ch) => `<span>${ch}</span>`).join('');
  $('codeSmall').textContent = `Code ${code}`;
}

/* ---------- Zeichnen ---------- */

function render(v, replay) {
  const first = !view;
  view = v;
  if (first) onStatus(status);

  // Nach einer Neuverbindung ohne Animation zeichnen
  const instant = replay || first;
  stage.classList.toggle('instant', instant);

  stage.dataset.screen = v.screen;
  stage.classList.toggle('paused', !!v.pause);
  for (const id of ['titleName', 'pauseName']) {
    const el = $(id);
    if (el.textContent !== v.gameName) {
      el.textContent = v.gameName;
      fitWidth(el, 190, 80);
    }
  }
  document.title = `${v.gameName} · Tafel`;

  renderTitle(v);
  syncWalkIn(v, instant);
  updateBuzzers(v);
  if (v.screen !== 'round') finishTyping();
  if (v.screen === 'round' && v.round) renderRound(v, instant);
  if (v.screen === 'result') renderResult(v, instant);
  if (v.screen === 'finale' && v.finale) renderFinale(v, instant);
  else setFinaleTimer(null);

  if (instant) requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.remove('instant')));

  // Effekte nur bei neuen Ereignissen, nicht beim Nachsenden nach einer Neuverbindung
  const cue = v.cue;
  if (cue && cue.id !== lastCueId) {
    lastCueId = cue.id;
    if (!replay) fireCue(cue);
  }
  renderFoot();
}

/** Einlauf auf dem Titelbild: läuft, solange das Pult ihn anlässt (nicht während der Pause). */
function syncWalkIn(v, instant) {
  const want = v.screen === 'title' && v.walkIn && !v.pause;
  if (want && !walkInRunning()) startWalkIn({ intro: !instant });
  // Beim Wechsel in eine Runde klingt der Applaus aus, bis der Rundenapplaus übernimmt;
  // die Musik macht der Fanfare schneller Platz.
  else if (!want && walkInRunning()) stopWalkIn(v.screen === 'title' ? 2.5 : 2.2, v.screen === 'title' ? 2.5 : 0.9);
}

function renderTitle(v) {
  const [a, b] = v.teams;
  setText($('titleTeamA'), a.name);
  setText($('titleTeamB'), b.name);
  document.querySelector('.title-teams').classList.toggle('empty', !a.name || !b.name);
}

function renderTeams(v, instant) {
  const r = v.round;
  ['teamA', 'teamB'].forEach((id, t) => {
    const el = $(id);
    const nameEl = el.querySelector('.team-name');
    if (nameEl.textContent !== v.teams[t].name) {
      nameEl.textContent = v.teams[t].name;
      fitWidth(nameEl, 54, 28);
    }
    let active = false;
    let stealing = false;
    if (r) {
      if (r.phase === 'duel') active = r.buzz === t;
      if (r.phase === 'play') active = r.control === t;
      if (r.phase === 'steal') stealing = active = r.control !== t;
      if (r.phase === 'done') active = r.awardedTo === t;
    }
    el.classList.toggle('active', active);
    el.classList.toggle('stealing', stealing);
  });
}

function buildGrid(r) {
  const rows = Math.max(2, Math.ceil(r.count / 2));
  const slots = rows * 2;
  const tileH = Math.min(150, Math.floor((490 - (rows - 1) * 18) / rows));
  const grid = $('grid');
  grid.style.gridTemplateRows = `repeat(${rows}, ${tileH}px)`;
  let html = '';
  for (let i = 0; i < slots; i++) {
    if (i < r.count) {
      html += `
        <div class="tile" data-i="${i}">
          <div class="tile-inner">
            <div class="face front"><span class="num">${i + 1}</span></div>
            <div class="face back"><span class="ans"></span><span class="pts"></span></div>
          </div>
        </div>`;
    } else {
      html += '<div class="tile empty"><div class="tile-inner"><div class="face front"></div></div></div>';
    }
  }
  grid.innerHTML = html;
}

function phaseText(v) {
  const r = v.round;
  const name = (t) => v.teams[t].name;
  switch (r.phase) {
    case 'duel':
      if (r.buzz !== null) return `Schneller: ${name(r.buzz)}!`;
      return r.tiebreak ? 'Stechen: Wer buzzert zuerst?' : 'Duell: Wer buzzert zuerst?';
    case 'play': return `Am Zug: ${name(r.control)}`;
    case 'steal': return `Klau-Chance für ${name(1 - r.control)}!`;
    case 'done':
      if (r.awardedTo === null) return '';
      return r.stolen
        ? `Geklaut! ${r.awarded} Punkte für ${name(r.awardedTo)}`
        : `${r.awarded} Punkte für ${name(r.awardedTo)}`;
    default: return '';
  }
}

function renderRound(v, instant) {
  const r = v.round;
  renderTeams(v, instant);

  setText($('roundLabel'), r.tiebreak ? 'Stechen' : `Runde ${r.number} von ${r.total}`);
  setText($('potMult'), r.mult > 1 ? `×${r.mult}` : '');

  // Rundenansage
  const intro = r.phase === 'intro';
  $('round').classList.toggle('intro-on', intro);
  setText($('introRound'), r.tiebreak ? 'Stechen!' : `Runde ${r.number}`);
  const multText = r.tiebreak
    ? 'Wer buzzert zuerst?'
    : { 1: 'Einfache Punkte', 2: 'Doppelte Punkte!', 3: 'Dreifache Punkte!' }[r.mult] || '';
  setText($('introMult'), multText);
  $('introMult').classList.toggle('plain', r.mult === 1 || r.tiebreak);

  // Frage
  const q = $('question');
  if (q.textContent !== (r.question || '')) {
    q.textContent = r.question || '';
    fitQuestion(q);
  }

  // Antwortfelder
  if (gridKey !== r.key) {
    finishTyping();
    gridKey = r.key;
    buildGrid(r);
  }
  r.answers.forEach((a, i) => {
    const tile = $('grid').querySelector(`.tile[data-i="${i}"]`);
    if (!tile) return;
    const isOpen = !!a;
    const fresh = isOpen && !tile.classList.contains('open');
    if (typing && typing.tile === tile && (!isOpen || instant)) finishTyping();
    tile.classList.toggle('open', isOpen);
    tile.classList.toggle('rest', !!(a && a.rest));
    if (a) {
      const ans = tile.querySelector('.ans');
      if (ans.textContent !== a.text) {
        ans.textContent = a.text;
        fitText(ans, 66, 36);
      }
      setText(tile.querySelector('.pts'), String(a.points));
      if (fresh && !a.rest && !instant) typeAnswer(tile, ans, a.text);
    }
  });
  drawNumbers(v, instant);

  // Fehler und Phase
  const showStrikes = r.phase === 'play' || r.phase === 'steal';
  $('strikes').innerHTML = showStrikes ? '<span>X</span>'.repeat(r.strikes) : '';
  setText($('phase'), phaseText(v));
}

function renderResult(v, instant) {
  const w = v.winner;
  ['resA', 'resB'].forEach((id, t) => {
    const el = $(id);
    const nameEl = el.querySelector('.res-name');
    if (nameEl.textContent !== v.teams[t].name) {
      nameEl.textContent = v.teams[t].name;
      fitWidth(nameEl, 70, 36);
    }
    setText(el.querySelector('.res-score'), String(v.teams[t].score));
    el.classList.toggle('winner', w === t);
    el.classList.toggle('loser', w !== null && w !== undefined && w !== t);
  });
  const tie = v.teams[0].score === v.teams[1].score;
  setText($('resultWinner'), w === null || w === undefined ? ''
    : tie ? `Stechen gewonnen! Ab ins Finale: ${v.teams[w].name}`
      : `Ab ins Finale: ${v.teams[w].name}!`);
}

/* ---------- Finale ---------- */

let fRowsBuilt = false;
const fTimer = { running: false, deadline: 0, remaining: 0, lastSec: null };

function buildFinaleRows() {
  let html = '';
  for (let qi = 0; qi < 5; qi++) {
    for (let p = 0; p < 2; p++) {
      html += `<div class="f-cell" data-q="${qi}" data-p="${p}"><span class="f-ans"></span><span class="f-pts"></span></div>`;
    }
  }
  $('fRows').innerHTML = html;
  fRowsBuilt = true;
}

function renderFinale(v, instant) {
  const f = v.finale;
  if (!fRowsBuilt) buildFinaleRows();
  $('finale').style.setProperty('--team-color', f.teamIndex === 1 ? 'var(--cyan)' : 'var(--pink)');

  for (const id of ['fTeam', 'fIntroTeam']) {
    const el = $(id);
    if (el.textContent !== f.team) {
      el.textContent = f.team;
      fitWidth(el, id === 'fTeam' ? 46 : 90, 30);
    }
  }
  setText($('fIntroGoal'), `Ziel: ${f.target} Punkte`);
  $('finale').classList.toggle('intro-on', f.phase === 'intro');

  f.rows.forEach((row, qi) => row.forEach((cell, p) => {
    const el = $('fRows').querySelector(`.f-cell[data-q="${qi}"][data-p="${p}"]`);
    const shown = !!(cell && !cell.covered);
    el.classList.toggle('covered', !!(cell && cell.covered));
    el.classList.toggle('shown', shown);
    el.classList.toggle('zero', shown && cell.points === 0);
    const ans = el.querySelector('.f-ans');
    const text = shown ? (cell.text || '—') : '';
    if (ans.textContent !== text) {
      ans.textContent = text;
      if (text) fitText(ans, 56, 32);
    }
    setText(el.querySelector('.f-pts'), shown && cell.points !== null ? String(cell.points) : '');
  }));

  animateNumber($('fSum'), f.sum, instant);
  const goal = $('fGoal');
  goal.classList.toggle('win', f.result === 'win');
  goal.classList.toggle('lose', f.result === 'lose');
  setText(goal, f.result === 'win' ? 'Geschafft!' : f.result === 'lose' ? `Ziel ${f.target} knapp verfehlt` : `Ziel ${f.target}`);

  $('fTimer').classList.toggle('off', f.phase !== 'answer');
  setFinaleTimer(f.phase === 'answer' ? f.timer : null);
}

/** Countdown läuft auf der Tafel selbst weiter; das Pult schickt nur Start, Stopp und Restzeit. */
function setFinaleTimer(t) {
  if (!t) {
    fTimer.running = false;
    return;
  }
  fTimer.running = t.running;
  if (t.running) fTimer.deadline = performance.now() + t.remaining;
  else fTimer.remaining = t.remaining;
  drawTimer();
}

function drawTimer() {
  const ms = fTimer.running ? Math.max(0, fTimer.deadline - performance.now()) : fTimer.remaining;
  const sec = Math.ceil(ms / 1000);
  const el = $('fTimer');
  if (sec !== fTimer.lastSec) {
    $('fTime').textContent = String(sec);
    // Ticken bei jeder neuen Sekunde, die letzten fünf lauter
    if (fTimer.running && fTimer.lastSec !== null && sec > 0 && stage.dataset.screen === 'finale') {
      play('tick', sec <= 5);
    }
    fTimer.lastSec = sec;
  }
  el.classList.toggle('running', fTimer.running && sec > 0);
  el.classList.toggle('urgent', fTimer.running && sec <= 5);
}
setInterval(drawTimer, 100);

/* ---------- Effekte ---------- */

function fireCue(cue) {
  // Laufende Effekte vom letzten Ereignis abbrechen
  while (timers.length) clearTimeout(timers.pop());

  // Ist der Ton „Richtig“ länger als der eingebaute, warten Tusch, Applaus und Banner auf ihn
  const sounds = cue.sounds || [];
  const wait = sounds.some(([name, delay]) => name === 'ding' && !delay) ? Math.max(0, dingMs() - DING_MS) : 0;
  const shifted = (delay) => (delay ? delay + wait : 0);
  for (const [name, delay] of sounds) later(() => play(name), shifted(delay));

  if (cue.flash) {
    const x = $('bigX');
    x.innerHTML = '<span>X</span>'.repeat(cue.flash);
    x.classList.remove('show');
    void x.offsetWidth; // Animation neu starten
    x.classList.add('show');
  }

  const banner = $('banner');
  banner.classList.remove('show');
  if (cue.banner) {
    later(() => {
      banner.textContent = cue.banner;
      fitWidth(banner, 120, 56);
      void banner.offsetWidth;
      banner.classList.add('show');
    }, shifted(cue.bannerDelay));
  }

  if (cue.confetti) confetti();
}

const CONFETTI_COLORS = ['#ffc93c', '#ff3d9a', '#29e3ff', '#3ddc84', '#ffffff', '#ff9f1c'];

function confetti() {
  const box = $('confetti');
  box.innerHTML = '';
  for (let i = 0; i < 140; i++) {
    const p = document.createElement('i');
    const duration = 3 + Math.random() * 3;
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    p.style.animationDuration = `${duration}s`;
    p.style.animationDelay = `${Math.random() * 1.5}s`;
    p.style.setProperty('--dx', `${(Math.random() - 0.5) * 400}px`);
    p.style.setProperty('--rot', `${(Math.random() - 0.5) * 1440}deg`);
    box.append(p);
  }
  setTimeout(() => { box.innerHTML = ''; }, 8000);
}

/* ---------- Diagnose (nur auf dem Koppel-Bildschirm sichtbar) ---------- */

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

/* ---------- Buzz-Buzzer (nur Chrome am Laptop) ---------- */

/*
 * Im Duell gewinnt der erste Druck auf einen roten Knopf (die farbigen zählen nicht): Die Tafel schaltet seine Lampe an und meldet das
 * Team ans Pult. Das Pult entscheidet (nimmt nur den ersten Druck pro Duell an) und
 * schickt wie beim Antippen den Buzzer-Ton zurück. Ohne Buzzer ändert sich nichts.
 */
let buzzers = null;
let buzzLock = null; // { key, at, buzzer }

function duelOpen(v) {
  const r = v && v.screen === 'round' && v.round;
  return !!r && r.phase === 'duel' && r.buzz === null && !v.pause;
}

function onBuzzerPress({ buzzer, button }) {
  if (buzzer < 0 || button !== RED || !duelOpen(view)) return;
  const key = view.round.key;
  if (buzzLock && buzzLock.key === key) return;
  const team = loadTeams()[buzzer];
  if (team !== 0 && team !== 1) return;
  buzzLock = { key, at: Date.now(), buzzer };
  buzzers.setLights([0, 1, 2, 3].map((i) => i === buzzer));
  if (link) link.send({ type: 'buzz', team, buzzer });
}

function updateBuzzers(v) {
  if (!buzzers) return;
  const r = v.screen === 'round' && v.round;
  const inDuel = !!r && r.phase === 'duel';
  if (!inDuel || (buzzLock && buzzLock.key !== r.key)) {
    if (buzzLock || buzzers.lights.some(Boolean)) buzzers.setLights([false, false, false, false]);
    buzzLock = null;
    return;
  }
  // Nach „Rückgängig“ ist das Duell wieder offen: neu scharf schalten
  if (r.buzz === null && buzzLock && Date.now() - buzzLock.at > 1500) {
    buzzLock = null;
    buzzers.setLights([false, false, false, false]);
  }
}

function setupBuzzers() {
  if (!('hid' in navigator)) return; // iPhone/iPad: keine Buzzer
  buzzers = createBuzzers({
    onPress: onBuzzerPress,
    onDevices: (list) => {
      const info = $('buzzInfo');
      info.hidden = false;
      info.textContent = list.length ? `Buzzer: ${list.map((d) => d.label).join(', ')}` : 'Keine Buzzer verbunden.';
      sendInfo();
    },
  });
  const btn = $('buzzBtn');
  btn.hidden = false;
  btn.addEventListener('click', () => {
    buzzers.requestHid().catch((e) => {
      $('buzzInfo').hidden = false;
      $('buzzInfo').textContent = e.message;
    });
  });
  buzzers.autoConnect().catch(() => {});
}

/* ---------- Start ---------- */

showCode();
renderFoot();
setupBuzzers();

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

// Zum Ausprobieren ohne Pult: tafel.html?demo
if (new URLSearchParams(location.search).has('demo')) {
  window.__render = render;
}
