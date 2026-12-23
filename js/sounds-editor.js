/* Soundeditor: eigene Dateien zuordnen, anhören, Lautstärke einstellen, sichern. */
import { unlockAudio, play, decodeAudio, setCustomSound, reloadCustomSounds } from './sound.js';
import {
  loadSounds, saveSound, deleteSound, replaceSounds, exportSounds, parseBackup,
  announceChange, MAX_VOLUME, MAX_FILE_MB,
} from './sound-store.js';
import { VERSION } from './version.js';

const GROUPS = [
  ['Einlauf und Runden', [
    ['intro', 'Intromusik', 'läuft auf dem Titelbild in Schleife, dazu Applaus'],
    ['fanfare', 'Fanfare', 'Rundenanfang, Endstand, Finale'],
    ['swoosh', 'Frage erscheint', 'auch beim Aufdecken im Finale'],
    ['buzz', 'Buzzer', 'ein Team war im Duell schneller'],
    ['select', 'Spielrecht', 'auch beim Start der Zeit im Finale'],
    ['ding', 'Richtig', 'Antwort aufgedeckt'],
    ['wrong', 'Falsch', 'das große X'],
    ['rest', 'Rest aufdecken', 'Antworten ohne Punkte'],
    ['tusch', 'Tusch', 'der Topf geht an ein Team'],
  ]],
  ['Finale', [
    ['tick', 'Uhr-Ticken', 'jede Sekunde, am besten sehr kurz'],
    ['timeup', 'Zeit abgelaufen', ''],
    ['zero', 'Null Punkte', ''],
    ['double', 'Doppelt', 'gleiche Antwort wie Spieler 1'],
  ]],
  ['Publikum und Soundboard', [
    ['applause', 'Applaus', 'Topf vergeben, Rundenanfang'],
    ['applauseBig', 'Großer Applaus', 'Endstand, Finale gewonnen, doppelte und dreifache Runden'],
    ['applauseShort', 'Kurzer Applaus', 'Spielrecht vergeben, Spieler 1 ist fertig, Spieler 2 kommt'],
    ['applausePolite', 'Höflicher Applaus', 'Finale knapp verloren'],
    ['cheer', 'Jubel', 'nur Soundboard'],
    ['drumroll', 'Trommelwirbel', 'nur Soundboard'],
    ['ooh', 'Oooh', 'nur Soundboard'],
    ['laugh', 'Lacher', 'nur Soundboard'],
  ]],
];
const EVENTS = GROUPS.flatMap(([, list]) => list);
const NAMES = EVENTS.map(([name]) => name);
const LONG_OK = ['intro', 'applause', 'applauseBig', 'applauseShort', 'applausePolite', 'cheer'];

const $ = (id) => document.getElementById(id);
const label = (name) => EVENTS.find((e) => e[0] === name)[1];
let entries = {}; // Name → Eintrag aus dem Speicher
let pickFor = null;

function say(text, error = false) {
  $('msg').textContent = text;
  $('msg').classList.toggle('error', error);
}

const percent = (v) => `${Math.round(v * 100)} %`;

function build() {
  $('list').innerHTML = GROUPS.map(([title, list]) => `
    <section><h2>${title}</h2>${list.map(([name, text, when]) => `
      <div class="sound" data-name="${name}">
        <button class="btn gold play" data-do="play" type="button" aria-label="${text} anhören">▶</button>
        <div><b>${text}</b>${when ? `<small>${when}</small>` : ''}<small class="file"></small></div>
        <label class="vol"><input type="range" min="0" max="${MAX_VOLUME * 100}" step="5" aria-label="Lautstärke ${text}"><output></output></label>
        <div class="act">
          <button class="btn" data-do="pick" type="button" aria-label="Datei für ${text} wählen">Datei …</button>
          <button class="btn ghost" data-do="reset" type="button" aria-label="${text} auf Standard">Standard</button>
        </div>
      </div>`).join('')}</section>`).join('');
}

function show(name) {
  const row = document.querySelector(`.sound[data-name="${name}"]`);
  const e = entries[name];
  const v = e ? e.volume : 1;
  row.querySelector('.file').textContent = e && e.data ? `Eigene Datei: ${e.fileName}` : '';
  row.querySelector('input').value = Math.round(v * 100);
  row.querySelector('output').textContent = v === 0 ? 'stumm' : percent(v);
  row.querySelector('[data-do=reset]').disabled = !e;
}
const showAll = () => NAMES.forEach(show);

async function reload() {
  const list = await loadSounds();
  entries = Object.fromEntries(list.filter((e) => NAMES.includes(e.name)).map((e) => [e.name, e]));
  showAll();
}

/* ---------- Ändern ---------- */

async function chooseFile(name, file) {
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    say(`„${file.name}“ ist zu groß (höchstens ${MAX_FILE_MB} MB).`, true);
    return;
  }
  unlockAudio();
  say(`Lade „${file.name}“ …`);
  let data;
  let buffer;
  try {
    data = await file.arrayBuffer();
    buffer = await decodeAudio(data);
  } catch (e) {
    say(`„${file.name}“ lässt sich hier nicht abspielen. Nimm MP3, M4A oder WAV.`, true);
    return;
  }
  const entry = { name, volume: entries[name] ? entries[name].volume : 1, fileName: file.name, type: file.type, data };
  await saveSound(entry);
  entries[name] = entry;
  setCustomSound(name, entry.volume, buffer);
  announceChange();
  show(name);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const sec = buffer.duration;
  const long = sec > 8 && !LONG_OK.includes(name) ? ' Das ist lang für diesen Moment, „Stille“ am Pult bricht ab.' : '';
  say(`${label(name)}: „${file.name}“ gespeichert (${sec.toFixed(1).replace('.', ',')} s).${long}`);
}

async function setVolume(name, volume) {
  const old = entries[name];
  if (volume === 1 && !(old && old.data)) {
    delete entries[name];
    await deleteSound(name);
  } else {
    entries[name] = { fileName: '', type: '', data: null, ...old, name, volume };
    await saveSound(entries[name]);
  }
  await reloadCustomSounds();
  announceChange();
  show(name);
}

async function reset(name) {
  if (entries[name].data && !confirm(`Eigene Datei für „${label(name)}“ entfernen?`)) return;
  await deleteSound(name);
  delete entries[name];
  await reloadCustomSounds();
  announceChange();
  show(name);
  say(`${label(name)} ist wieder auf Standard.`);
}

/** Fehler (z. B. Speicher voll) immer zeigen und den echten Stand neu laden. */
const guard = (promise) => promise.catch(async (e) => {
  say(e && e.name === 'QuotaExceededError' ? 'Der Speicher des Browsers ist voll. Nichts gespeichert.' : `Hat nicht geklappt: ${e.message || e}`, true);
  await reload().catch(() => {});
});

/* ---------- Bedienung ---------- */

$('list').addEventListener('click', (ev) => {
  const btn = ev.target.closest('[data-do]');
  if (!btn) return;
  const { name } = btn.closest('.sound').dataset;
  unlockAudio();
  if (btn.dataset.do === 'play') {
    play('stop');
    play(name);
  } else if (btn.dataset.do === 'pick') {
    pickFor = name;
    $('fileInput').value = '';
    $('fileInput').click();
  } else {
    guard(reset(name));
  }
});

$('list').addEventListener('input', (ev) => {
  const v = Number(ev.target.value) / 100;
  ev.target.closest('.vol').querySelector('output').textContent = v === 0 ? 'stumm' : percent(v);
});
$('list').addEventListener('change', (ev) => {
  const { name } = ev.target.closest('.sound').dataset;
  unlockAudio();
  guard(setVolume(name, Number(ev.target.value) / 100));
});

$('fileInput').addEventListener('change', () => {
  const file = $('fileInput').files[0];
  if (file && pickFor) guard(chooseFile(pickFor, file));
});

$('stopBtn').addEventListener('click', () => { unlockAudio(); play('stop'); });

$('exportBtn').addEventListener('click', () => guard((async () => {
  const list = Object.values(entries);
  if (!list.length) {
    say('Es gibt noch nichts zu sichern, alles steht auf Standard.');
    return;
  }
  const url = URL.createObjectURL(await exportSounds(list));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'weihnachtsduell-sounds.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  say('Sicherung erstellt.');
})()));

$('importBtn').addEventListener('click', () => { $('backupInput').value = ''; $('backupInput').click(); });
$('backupInput').addEventListener('change', () => guard((async () => {
  const file = $('backupInput').files[0];
  if (!file) return;
  const list = parseBackup(await file.text(), NAMES);
  if (Object.keys(entries).length && !confirm('Die Sicherung ersetzt alle jetzigen Einstellungen. Laden?')) return;
  unlockAudio();
  await replaceSounds(list);
  await reload();
  await reloadCustomSounds();
  announceChange();
  say(`Sicherung geladen: ${list.filter((e) => e.data).length} eigene Dateien.`);
})()));

$('resetBtn').addEventListener('click', () => {
  if (!Object.keys(entries).length || !confirm('Alle eigenen Dateien und Lautstärken auf diesem Gerät löschen?')) return;
  unlockAudio();
  guard((async () => {
    await replaceSounds([]);
    await reload();
    await reloadCustomSounds();
    announceChange();
    say('Alles steht wieder auf Standard.');
  })());
});

$('foot').textContent = `Version ${VERSION}`;
build();
showAll();
guard(reload());
