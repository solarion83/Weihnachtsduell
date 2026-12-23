/*
 * Buzz!-Buzzer (PlayStation, kabelgebunden und kabellos) im Chrome am Laptop.
 *
 * Zwei Wege, je nachdem, was der Browser erlaubt:
 *  - WebHID: liest die Rohdaten des USB-Empfängers und kann die roten Lampen schalten.
 *  - Gamepad-API: falls Chrome die Buzzer als Gamepad anbietet (ohne Lampen).
 *
 * Bekanntes Protokoll (ein Empfänger für bis zu 4 Buzzer, je 5 Knöpfe):
 *  - Eingabe: 5 Bytes, die Knöpfe stehen ab Byte 2 als 20 Bits (niedrigstes Bit zuerst).
 *    Buzzer n belegt die Bits 5n … 5n+4 in der Reihenfolge rot, gelb, grün, orange, blau.
 *  - Lampen: Ausgabebericht 0 mit [0x00, L1, L2, L3, L4, 0x00, 0x00], 0xFF = an.
 *
 * Mit kabellosen Buzzern geprüft (23.12.). Falls andere abweichen, gibt es eine
 * Kalibrierung: Die Lampen gehen nacheinander an, und man drückt jeweils den roten Knopf
 * des leuchtenden Buzzers. So gehören Knopf und Lampe sicher zum selben Buzzer. Das Modul
 * merkt sich das Bit des roten Knopfs, die übrigen vier Knöpfe liegen direkt dahinter.
 */

export const DEVICE_FILTERS = [
  { vendorId: 0x054c, productId: 0x0002 }, // Buzz! kabelgebunden
  { vendorId: 0x054c, productId: 0x1000 }, // Buzz! kabellos (Empfänger)
];
export const BUTTONS = ['rot', 'gelb', 'grün', 'orange', 'blau'];
export const RED = 0; // nur der rote Knopf zählt im Duell
export const BUZZERS = 4;

const CALIB_KEY = 'buzz-calibration';
const TEAMS_KEY = 'buzz-teams';
const LIGHT_REPEATS = [100, 300, 800]; // ms, Lampenbefehl wiederholen
const BIT_OFFSET = 2; // erste Byte-Position mit Knopf-Bits

const hex = (n) => n.toString(16).padStart(4, '0');

/** Bits eines Berichts als Liste von true/false, ab dem angegebenen Byte. */
export function reportBits(bytes, offset = BIT_OFFSET) {
  const bits = [];
  for (let i = offset; i < bytes.length; i++) {
    for (let b = 0; b < 8; b++) bits.push(!!(bytes[i] & (1 << b)));
  }
  return bits;
}

/** Kalibrierung: Bit-Nummer des roten Knopfs je Buzzer. Standard laut Protokoll: 0, 5, 10, 15. */
export function loadCalibration() {
  try {
    const c = JSON.parse(localStorage.getItem(CALIB_KEY));
    if (Array.isArray(c) && c.length === BUZZERS && c.every(Number.isInteger) && new Set(c).size === BUZZERS) return c;
  } catch (e) { /* Standard */ }
  return [0, 5, 10, 15];
}
export function saveCalibration(reds) {
  if (reds) localStorage.setItem(CALIB_KEY, JSON.stringify(reds));
  else localStorage.removeItem(CALIB_KEY);
}

/** Welcher Buzzer gehört zu Team 0 (pink), 1 (blau) oder keinem (-1)? Standard: 1 und 3 pink, 2 und 4 blau. */
export function loadTeams() {
  try {
    const t = JSON.parse(localStorage.getItem(TEAMS_KEY));
    if (Array.isArray(t) && t.length === BUZZERS) return t;
  } catch (e) { /* Standard */ }
  return [0, 1, 0, 1];
}
export function saveTeams(teams) {
  localStorage.setItem(TEAMS_KEY, JSON.stringify(teams));
}

/** Bit-Nummer → { buzzer, button } nach der Kalibrierung, oder null. */
export function locate(bit, reds = loadCalibration()) {
  for (let n = 0; n < reds.length; n++) {
    const k = bit - reds[n];
    if (k >= 0 && k < BUTTONS.length) return { buzzer: n, button: k };
  }
  return null;
}

/**
 * Startet die Buzzer-Erkennung.
 *   onPress({ buzzer, button, source, bit, at })  – ein Knopf wurde gedrückt (nur die Flanke)
 *   onRaw({ source, label, bytes | buttons, at }) – jede Rohänderung (für die Testseite)
 *   onDevices(list)                               – verbundene Geräte haben sich geändert
 */
export function createBuzzers({ onPress = () => {}, onRaw = () => {}, onDevices = () => {} } = {}) {
  const hidDevices = new Set();
  const lastBits = new Map(); // Quelle → letzte Bits
  const pads = new Map(); // Gamepad-Index → { id, buttons }
  let reds = loadCalibration();
  let lights = [false, false, false, false];
  let lightTimers = [];
  let polling = false;

  const hasHid = typeof navigator !== 'undefined' && 'hid' in navigator;
  const hasGamepad = typeof navigator !== 'undefined' && 'getGamepads' in navigator;

  function devices() {
    const list = [];
    for (const d of hidDevices) {
      list.push({ source: 'hid', label: `${d.productName || 'HID-Gerät'} (${hex(d.vendorId)}:${hex(d.productId)})`, lights: true });
    }
    for (const [i, p] of pads) list.push({ source: `pad${i}`, label: `Gamepad ${i}: ${p.id}`, lights: false });
    return list;
  }

  function changed(source, bits, at) {
    const before = lastBits.get(source) || [];
    lastBits.set(source, bits);
    bits.forEach((on, bit) => {
      if (!on || before[bit]) return;
      const where = locate(bit, reds);
      if (where) onPress({ ...where, source, bit, at });
      else onPress({ buzzer: -1, button: -1, source, bit, at });
    });
  }

  /* ----- WebHID ----- */

  function onReport(e) {
    const bytes = new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength);
    const at = performance.now();
    const label = `${e.device.productName || 'HID'} · Bericht ${e.reportId}`;
    onRaw({ source: 'hid', label, bytes: Array.from(bytes), at });
    changed(`hid:${e.device.productId}`, reportBits(bytes), at);
  }

  async function openHid(device) {
    if (hidDevices.has(device)) return;
    try {
      if (!device.opened) await device.open();
      device.addEventListener('inputreport', onReport);
      hidDevices.add(device);
      onDevices(devices());
      await setLights(lights);
    } catch (e) {
      console.warn('Buzzer konnten nicht geöffnet werden', e);
      throw e;
    }
  }

  /** Fragt nach den Buzzern (braucht einen Klick, nur Chrome/Edge am Computer). */
  async function requestHid() {
    if (!hasHid) throw new Error('Dieser Browser kann keine USB-Geräte lesen (WebHID). Bitte Chrome am Laptop nehmen.');
    const found = await navigator.hid.requestDevice({ filters: DEVICE_FILTERS });
    for (const d of found) await openHid(d);
    return found.length;
  }

  /** Öffnet Buzzer, die schon einmal freigegeben wurden (ohne Klick). */
  async function autoConnect() {
    if (!hasHid) return 0;
    const known = await navigator.hid.getDevices();
    const buzz = known.filter((d) => DEVICE_FILTERS.some((f) => f.vendorId === d.vendorId && f.productId === d.productId));
    for (const d of buzz) await openHid(d).catch(() => {});
    return buzz.length;
  }

  if (hasHid) {
    navigator.hid.addEventListener('disconnect', (e) => {
      if (hidDevices.delete(e.device)) onDevices(devices());
    });
    navigator.hid.addEventListener('connect', (e) => {
      const d = e.device;
      if (DEVICE_FILTERS.some((f) => f.vendorId === d.vendorId && f.productId === d.productId)) openHid(d).catch(() => {});
    });
  }

  /**
   * Lampen schalten: Liste mit 4 Werten true/false. Der Befehl wird kurz danach
   * wiederholt, falls er bei kabellosen Buzzern unterwegs verloren geht.
   */
  async function setLights(next) {
    lights = next.slice(0, BUZZERS);
    lightTimers.forEach(clearTimeout);
    lightTimers = LIGHT_REPEATS.map((ms) => setTimeout(sendLights, ms));
    await sendLights();
  }

  async function sendLights() {
    const data = new Uint8Array([0x00, ...lights.map((on) => (on ? 0xff : 0x00)), 0x00, 0x00]);
    for (const d of hidDevices) {
      try { await d.sendReport(0, data); } catch (e) { console.warn('Lampen', e); }
    }
  }

  /* ----- Gamepad-API ----- */

  function poll() {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    const at = performance.now();
    for (const gp of list) {
      if (!gp) continue;
      const buttons = gp.buttons.map((b) => b.pressed);
      const prev = pads.get(gp.index);
      if (!prev) {
        pads.set(gp.index, { id: gp.id, buttons });
        onDevices(devices());
      } else if (buttons.some((b, i) => b !== prev.buttons[i])) {
        prev.buttons = buttons;
        onRaw({ source: `pad${gp.index}`, label: gp.id, buttons, at });
        changed(`pad${gp.index}`, buttons, at);
      }
    }
    for (const i of [...pads.keys()]) {
      if (!list[i]) {
        pads.delete(i);
        onDevices(devices());
      }
    }
    requestAnimationFrame(poll);
  }

  function startGamepads() {
    if (polling || !hasGamepad) return;
    polling = true;
    requestAnimationFrame(poll);
  }
  if (hasGamepad) {
    window.addEventListener('gamepadconnected', startGamepads);
    startGamepads();
  }

  return {
    hasHid,
    hasGamepad,
    requestHid,
    autoConnect,
    setLights,
    devices,
    get lights() { return lights.slice(); },
    get count() { return hidDevices.size + pads.size; },
    setCalibration(next) { reds = next || loadCalibration(); },
  };
}
