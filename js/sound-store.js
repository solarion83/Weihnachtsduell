/*
 * Eigene Sounds: liegen nur auf diesem Gerät (IndexedDB), nicht im Internet.
 * Ein Eintrag je Ereignis: { name, volume, fileName, type, data }.
 * Ohne data gilt der eingebaute Ton, dann zählt nur die Lautstärke.
 */
const DB = 'weihnachtsduell-sounds';
const STORE = 'sounds';
const FORMAT = 'weihnachtsduell-sounds';
export const MAX_VOLUME = 2;
export const MAX_FILE_MB = 20;

function open() {
  return new Promise((ok, fail) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'name' });
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
    req.onblocked = () => fail(new Error('Speicher ist blockiert'));
  });
}

async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((ok, fail) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => ok(req ? req.result : undefined);
      tx.onerror = () => fail(tx.error);
      tx.onabort = () => fail(tx.error || new Error('Speichern abgebrochen'));
    });
  } finally {
    db.close();
  }
}

export const loadSounds = () => run('readonly', (s) => s.getAll());
export const saveSound = (entry) => run('readwrite', (s) => s.put(entry));
export const deleteSound = (name) => run('readwrite', (s) => s.delete(name));

/** Alle Einträge auf einmal ersetzen: ganz oder gar nicht. */
export const replaceSounds = (entries) => run('readwrite', (s) => {
  s.clear();
  entries.forEach((e) => s.put(e));
});

/* ---------- Andere offene Seiten (Tafel im zweiten Tab) benachrichtigen ---------- */

const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(DB);
export const announceChange = () => { if (channel) channel.postMessage('changed'); };
export const onChange = (fn) => { if (channel) channel.addEventListener('message', fn); };

/* ---------- Sicherung: alles in einer Datei, z. B. für ein zweites Gerät ---------- */

const toDataUrl = (blob) => new Promise((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = () => fail(r.error);
  r.readAsDataURL(blob);
});

export async function exportSounds(entries) {
  const sounds = [];
  for (const e of entries) {
    const data = e.data ? (await toDataUrl(new Blob([e.data]))).split(',')[1] : null;
    sounds.push({ name: e.name, volume: e.volume, fileName: e.fileName, type: e.type, data });
  }
  return new Blob([JSON.stringify({ format: FORMAT, version: 1, sounds })], { type: 'application/json' });
}

/** Liest eine Sicherung und prüft sie. names: erlaubte Ereignisse. */
export function parseBackup(text, names) {
  let json;
  try { json = JSON.parse(text); } catch (e) { json = null; }
  if (!json || json.format !== FORMAT || !Array.isArray(json.sounds)) {
    throw new Error('Das ist keine Sounds-Sicherung vom Weihnachtsduell.');
  }
  return json.sounds.filter((s) => s && names.includes(s.name)).map((s) => {
    let data = null;
    if (s.data) {
      const bin = atob(s.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      data = bytes.buffer;
    }
    const v = Number(s.volume);
    return {
      name: s.name,
      volume: Number.isFinite(v) ? Math.min(MAX_VOLUME, Math.max(0, v)) : 1,
      fileName: String(s.fileName || ''),
      type: String(s.type || ''),
      data,
    };
  });
}
