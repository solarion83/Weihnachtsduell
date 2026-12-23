/* Buzzer-Testseite: zeigt alle Eingaben roh an, schaltet Lampen, testet „Wer war schneller?“. */
import {
  createBuzzers, BUTTONS, BUZZERS, RED, loadCalibration, saveCalibration, loadTeams, saveTeams,
} from './buzz.js';
import { VERSION } from './version.js';

const $ = (id) => document.getElementById(id);
const TEAM_NAMES = ['Team Pink', 'Team Blau'];

let teams = loadTeams();
let lamps = [false, false, false, false];
let race = null; // { armedAt, done }
let calib = null; // { step, reds }
let chaseTimer = null;

/* ---------- Anzeige der vier Buzzer ---------- */

function teamClass(n) {
  return teams[n] === 0 ? 'team-a' : teams[n] === 1 ? 'team-b' : '';
}

function buildPads() {
  $('pads').innerHTML = Array.from({ length: BUZZERS }, (_, n) => `
    <div class="pad ${teamClass(n)}" id="pad${n}">
      <div class="pad-title">Buzzer ${n + 1} <small>${teams[n] >= 0 ? TEAM_NAMES[teams[n]] : 'kein Team'}</small></div>
      <div class="keys">
        <div class="key big k0" id="k${n}-0">${BUTTONS[0]}</div>
        ${[1, 2, 3, 4].map((b) => `<div class="key k${b}" id="k${n}-${b}">${BUTTONS[b]}</div>`).join('')}
      </div>
      <button class="btn ${lamps[n] ? 'on' : ''}" data-lamp="${n}" type="button">Lampe ${lamps[n] ? 'an' : 'aus'}</button>
    </div>`).join('');
}

function buildTeams() {
  $('teams').innerHTML = Array.from({ length: BUZZERS }, (_, n) => `
    <label>Buzzer ${n + 1}
      <select data-team="${n}">
        <option value="0" ${teams[n] === 0 ? 'selected' : ''}>${TEAM_NAMES[0]} (Team 1)</option>
        <option value="1" ${teams[n] === 1 ? 'selected' : ''}>${TEAM_NAMES[1]} (Team 2)</option>
        <option value="-1" ${teams[n] === -1 ? 'selected' : ''}>kein Team</option>
      </select>
    </label>`).join('');
}

function flash(n, b) {
  const key = $(`k${n}-${b}`);
  const pad = $(`pad${n}`);
  if (!key) return;
  key.classList.add('down');
  pad.classList.add('hit');
  setTimeout(() => { key.classList.remove('down'); pad.classList.remove('hit'); }, 250);
}

async function setLamps(next) {
  lamps = next;
  await buzz.setLights(lamps);
  buildPads();
}

/* ---------- Rohdaten ---------- */

function logRaw(text) {
  const li = document.createElement('li');
  li.innerHTML = `<time>${(performance.now() / 1000).toFixed(3)} s</time>`;
  li.append(document.createTextNode(text));
  const list = $('raw');
  list.prepend(li);
  while (list.children.length > 200) list.lastChild.remove();
}

const bin = (n) => n.toString(2).padStart(8, '0');

/* ---------- Buzzer ---------- */

const buzz = createBuzzers({
  onRaw({ label, bytes, buttons }) {
    if (bytes) {
      logRaw(`${label}: ${bytes.map((x) => x.toString(16).padStart(2, '0')).join(' ')}   [${bytes.map(bin).join(' ')}]`);
    } else {
      const down = buttons.map((b, i) => (b ? i : null)).filter((i) => i !== null);
      logRaw(`${label}: gedrückt ${down.length ? down.join(', ') : '–'}`);
    }
  },
  onPress({ buzzer, button, bit, source }) {
    if (calib) {
      // Nur rote Knöpfe, und jeder Buzzer nur einmal (HID und Gamepad melden denselben Druck)
      if (bit % BUTTONS.length !== RED || calib.reds.includes(bit)) return;
      calib.reds[calib.step] = bit;
      calib.step += 1;
      if (calib.step >= BUZZERS) {
        saveCalibration(calib.reds);
        buzz.setCalibration(calib.reds);
        $('calibInfo').textContent = `Gespeichert: rote Knöpfe auf Bit ${calib.reds.join(', ')}.`;
        calib = null;
        setLamps([false, false, false, false]);
      } else {
        showCalibStep();
      }
      return;
    }
    if (buzzer < 0) {
      logRaw(`(${source}) Bit ${bit} gehört zu keinem Buzzer – bitte kalibrieren`);
      return;
    }
    flash(buzzer, button);
    if (race && !race.done && button === RED) {
      race.done = true;
      const ms = Math.round(performance.now() - race.armedAt);
      const team = teams[buzzer] >= 0 ? ` (${TEAM_NAMES[teams[buzzer]]})` : '';
      $('raceResult').textContent = `Buzzer ${buzzer + 1}${team} war schneller – nach ${(ms / 1000).toFixed(2)} s`;
      $('raceResult').classList.add('win');
      setLamps(lamps.map((_, i) => i === buzzer));
      $('armBtn').textContent = 'Nochmal scharf schalten';
    }
  },
  onDevices(list) {
    $('devices').innerHTML = list.length
      ? list.map((d) => `<li>${d.label}${d.lights ? '' : ' – ohne Lampensteuerung'}</li>`).join('')
      : '<li class="none">Noch keine Buzzer verbunden.</li>';
  },
});

/* ---------- Bedienung ---------- */

$('connectBtn').addEventListener('click', async () => {
  try {
    const n = await buzz.requestHid();
    if (!n) logRaw('Kein Gerät ausgewählt.');
  } catch (e) {
    logRaw(`Verbinden fehlgeschlagen: ${e.message}`);
  }
});

document.addEventListener('click', (e) => {
  const lamp = e.target.closest('[data-lamp]');
  if (lamp) {
    const n = Number(lamp.dataset.lamp);
    setLamps(lamps.map((on, i) => (i === n ? !on : on)));
  }
});

$('teams').addEventListener('change', (e) => {
  const sel = e.target.closest('[data-team]');
  if (!sel) return;
  teams[Number(sel.dataset.team)] = Number(sel.value);
  saveTeams(teams);
  buildPads();
});

$('allOn').addEventListener('click', () => { stopChase(); setLamps([true, true, true, true]); });
$('allOff').addEventListener('click', () => { stopChase(); setLamps([false, false, false, false]); });

function stopChase() {
  clearInterval(chaseTimer);
  chaseTimer = null;
}
$('chase').addEventListener('click', () => {
  if (chaseTimer) {
    stopChase();
    setLamps([false, false, false, false]);
    return;
  }
  let i = 0;
  chaseTimer = setInterval(() => {
    setLamps(lamps.map((_, k) => k === i % BUZZERS));
    i += 1;
  }, 250);
});

$('armBtn').addEventListener('click', () => {
  stopChase();
  setLamps([false, false, false, false]);
  race = { armedAt: performance.now(), done: false };
  $('raceResult').textContent = 'Scharf! Wer drückt zuerst?';
  $('raceResult').classList.remove('win');
});

$('calibBtn').addEventListener('click', () => {
  stopChase();
  race = null;
  calib = { step: 0, reds: [] };
  showCalibStep();
});

/** Lampe des nächsten Buzzers an: Wer leuchtet, wird gedrückt. */
function showCalibStep() {
  setLamps(lamps.map((_, i) => i === calib.step));
  $('calibInfo').textContent = `${calib.step + 1} von ${BUZZERS}: Jetzt den roten Knopf am leuchtenden Buzzer drücken …`;
}
$('calibReset').addEventListener('click', () => {
  saveCalibration(null);
  buzz.setCalibration(null);
  calib = null;
  setLamps([false, false, false, false]);
  $('calibInfo').textContent = `Standard: rote Knöpfe auf Bit ${loadCalibration().join(', ')}.`;
});

/* ---------- Start ---------- */

const support = [];
support.push(buzz.hasHid ? 'WebHID: ja' : 'WebHID: nein (nur Chrome/Edge am Computer)');
support.push(buzz.hasGamepad ? 'Gamepad: ja' : 'Gamepad: nein');
if (!window.isSecureContext) support.push('Achtung: Seite nicht über https/localhost geöffnet');
$('support').textContent = support.join(' · ');
$('connectBtn').disabled = !buzz.hasHid;
$('calibInfo').textContent = `Rote Knöpfe auf Bit ${loadCalibration().join(', ')}.`;
$('foot').textContent = `Version ${VERSION}`;
buildPads();
buildTeams();
buzz.autoConnect().then((n) => { if (n) logRaw(`${n} bekannte(r) Empfänger automatisch verbunden.`); });
