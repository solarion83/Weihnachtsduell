/*
 * Soundeffekte, im Browser erzeugt (Web Audio), ohne Audiodateien.
 *
 * iOS gibt Ton erst nach einer Berührung frei: unlockAudio() muss deshalb
 * direkt in einem Klick-/Tipp-Handler aufgerufen werden.
 */

let ctx = null;
let out = null;

export function unlockAudio() {
  // Sorgt in Safari dafür, dass der Ton auch bei aktivem Stummschalter spielt.
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch (e) { /* ältere Browser */ }

  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    out = ctx.createGain();
    out.gain.value = 0.9;
    out.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  prepareAllApplause();

  // Ein stiller Mini-Ton schaltet die Audioausgabe unter iOS frei.
  const buf = ctx.createBuffer(1, 1, 22050);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start(0);
  return ctx;
}

export function audioState() {
  return ctx ? ctx.state : 'gesperrt';
}

function ready() {
  if (!ctx) return false;
  if (ctx.state === 'suspended') ctx.resume();
  return true;
}

function envelope(gainNode, start, peak, attack, duration) {
  const g = gainNode.gain;
  g.setValueAtTime(0.0001, start);
  g.exponentialRampToValueAtTime(peak, start + attack);
  g.exponentialRampToValueAtTime(0.0001, start + duration);
}

function tone({ freq, type = 'sine', peak = 0.3, attack = 0.005, duration = 1, start = 0, detune = 0 }) {
  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  osc.detune.value = detune;
  envelope(g, t, peak, attack, duration);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + duration + 0.05);
}

/** Heller Glockenton: Antwort aufgedeckt. */
function ding() {
  const base = 1046.5; // C6
  tone({ freq: base, peak: 0.45, duration: 1.8 });
  tone({ freq: base * 2, peak: 0.18, duration: 1.2 });
  tone({ freq: base * 3.01, peak: 0.08, duration: 0.8 });
  tone({ freq: base * 4.2, peak: 0.04, duration: 0.5 });
}

/** Tiefer, schnarrender Fehler-Buzzer. */
function wrong() {
  const t = ctx.currentTime;
  const duration = 0.9;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.32, t + 0.02);
  g.gain.setValueAtTime(0.32, t + duration - 0.12);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1600;
  for (const f of [98, 103.5, 196.5]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = f;
    osc.connect(lp);
    osc.start(t);
    osc.stop(t + duration);
  }
  lp.connect(g).connect(out);
}

/** Kurze Fanfare (Platzhalter, wird später ausgebaut). */
function fanfare() {
  const notes = [
    [523.25, 0, 0.18], [659.25, 0.16, 0.18], [783.99, 0.32, 0.18],
    [1046.5, 0.5, 0.9],
  ];
  for (const [freq, start, duration] of notes) {
    tone({ freq, type: 'square', peak: 0.12, start, duration, attack: 0.01 });
    tone({ freq, type: 'sawtooth', peak: 0.08, start, duration, attack: 0.01, detune: 7 });
  }
}

/** Kurzes Rauschen als Baustein für Wusch-Effekte. */
function noiseBuffer(seconds) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** Wusch: Frage erscheint. */
function swoosh() {
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(0.6);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(300, t);
  bp.frequency.exponentialRampToValueAtTime(4000, t + 0.45);
  const g = ctx.createGain();
  envelope(g, t, 0.5, 0.15, 0.55);
  src.connect(bp).connect(g).connect(out);
  src.start(t);
  src.stop(t + 0.6);
}

/** Buzzer im Duell: zwei schnelle helle Töne. */
function buzz() {
  tone({ freq: 880, type: 'square', peak: 0.14, duration: 0.12, attack: 0.005 });
  tone({ freq: 1318.5, type: 'square', peak: 0.14, duration: 0.32, start: 0.12, attack: 0.005 });
}

/** Spielrecht vergeben: kurzer Aufwärts-Pling. */
function select() {
  tone({ freq: 659.25, peak: 0.25, duration: 0.25 });
  tone({ freq: 987.77, peak: 0.25, duration: 0.5, start: 0.09 });
}

/** Rest aufdecken: weicher, tiefer Plopp ohne Jubel. */
function rest() {
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(520, t);
  osc.frequency.exponentialRampToValueAtTime(260, t + 0.25);
  envelope(g, t, 0.35, 0.01, 0.4);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + 0.45);
}

/** Tusch „Ta-daa“: Punkte gehen an ein Team. */
function tusch() {
  const chords = [
    [[196, 246.94, 293.66, 392], 0, 0.14],
    [[261.63, 329.63, 392, 523.25], 0.17, 1.1],
  ];
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2600;
  lp.connect(out);
  for (const [notes, start, duration] of chords) {
    for (const freq of notes) {
      const t = ctx.currentTime + start;
      for (const detune of [-6, 6]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = freq;
        osc.detune.value = detune;
        envelope(g, t, 0.05, 0.02, duration);
        osc.connect(g).connect(lp);
        osc.start(t);
        osc.stop(t + duration + 0.05);
      }
    }
  }
}

/** Uhr-Ticken im Finale; die letzten Sekunden etwas lauter und höher. */
function tick(urgent = false) {
  tone({ freq: urgent ? 1760 : 1320, type: 'square', peak: urgent ? 0.09 : 0.05, duration: 0.05, attack: 0.002 });
}

/** Zeit abgelaufen: langer, lauter Buzzer. */
function timeup() {
  const t = ctx.currentTime;
  const duration = 1.1;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.28, t + 0.02);
  g.gain.setValueAtTime(0.28, t + duration - 0.1);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2200;
  for (const f of [220, 223, 330]) {
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = f;
    osc.connect(lp);
    osc.start(t);
    osc.stop(t + duration);
  }
  lp.connect(g).connect(out);
}

/** Antwort mit null Punkten: kurzer tiefer Brummer. */
function zero() {
  tone({ freq: 110, type: 'sawtooth', peak: 0.22, duration: 0.45, attack: 0.01 });
  tone({ freq: 116, type: 'sawtooth', peak: 0.18, duration: 0.45, attack: 0.01 });
}

/** Doppelte Antwort im Finale: zweimal kurz „döp döp“. */
function double() {
  for (const start of [0, 0.22]) {
    tone({ freq: 392, type: 'square', peak: 0.16, duration: 0.16, start, attack: 0.005 });
    tone({ freq: 311, type: 'square', peak: 0.12, duration: 0.16, start, attack: 0.005 });
  }
}

/* ---------- Publikum: Applaus ---------- */

/*
 * Der Applaus wird Klatscher für Klatscher ausgerechnet: Jede „Person“ im Publikum hat
 * eigene Hände (Klangfarbe), ein eigenes Tempo, einen Platz im Raum und hört zu einer
 * eigenen Zeit auf. Dazu kommen Raunen, bei großem Applaus ein paar Pfiffe, und Hall.
 * Reines JavaScript, damit es auch ohne Browser (z. B. für Hörproben) funktioniert.
 */
export const APPLAUSE = {
  // people: Leute · length: Sekunden · rate: Klatscher pro Sekunde · level: Lautstärke
  // roar: Raunen im Verhältnis zum Klatschen · whistles: Anzahl Pfiffe
  applauseShort: { people: 16, length: 2.6, rate: 4.4, level: 0.5, roar: 0.25, whistles: 0 },
  applause: { people: 26, length: 4.2, rate: 4.7, level: 0.55, roar: 0.35, whistles: 1 },
  applauseBig: { people: 40, length: 6.5, rate: 5.3, level: 0.62, roar: 0.55, whistles: 3 },
  applausePolite: { people: 11, length: 2.8, rate: 3.4, level: 0.4, roar: 0.12, whistles: 0 },
};

function bandpassCoeffs(freq, q, sr) {
  const w = (2 * Math.PI * freq) / sr;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  return { b0: alpha / a0, b2: -alpha / a0, a1: (-2 * Math.cos(w)) / a0, a2: (1 - alpha) / a0 };
}

function filterInPlace(data, c) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let n = 0; n < data.length; n++) {
    const x = data[n];
    const y = c.b0 * x + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    data[n] = y;
  }
}

function rms(data, from, to) {
  let sum = 0;
  for (let n = from; n < to; n++) sum += data[n] * data[n];
  return Math.sqrt(sum / Math.max(1, to - from));
}

/** Kleiner Raumhall (Schroeder/Freeverb-Art): vier Kammfilter, zwei Allpässe. */
function reverb(input, sr, spread, wet) {
  const combs = [0.0297, 0.0371, 0.0411, 0.0437].map((d) => {
    const size = Math.floor((d + spread) * sr);
    return { buf: new Float32Array(size), i: 0, store: 0 };
  });
  const alls = [0.005, 0.0017].map((d) => ({ buf: new Float32Array(Math.floor((d + spread / 3) * sr)), i: 0 }));
  const feedback = 0.8;
  const damp = 0.35;
  const out = new Float32Array(input.length);
  for (let n = 0; n < input.length; n++) {
    const x = input[n] * 0.25;
    let y = 0;
    for (const c of combs) {
      const o = c.buf[c.i];
      c.store = o * (1 - damp) + c.store * damp;
      c.buf[c.i] = x + c.store * feedback;
      c.i = (c.i + 1) % c.buf.length;
      y += o;
    }
    for (const a of alls) {
      const o = a.buf[a.i];
      a.buf[a.i] = y + o * 0.5;
      a.i = (a.i + 1) % a.buf.length;
      y = o - y;
    }
    out[n] = input[n] + y * wet;
  }
  return out;
}

/** Rechnet einen Applaus aus. Gibt { left, right } als Float32Array zurück. */
export function synthApplause(cfg, sr, rnd = Math.random) {
  const len = Math.floor(sr * (cfg.length + 1.3)); // Platz für den Nachhall
  let L = new Float32Array(len);
  let R = new Float32Array(len);
  const clapMax = Math.floor(sr * 0.05);
  const attack = Math.max(1, Math.floor(sr * 0.0005));

  // 1) Klatschen
  for (let p = 0; p < cfg.people; p++) {
    const c = bandpassCoeffs(600 + rnd() * 1800, 1.2 + rnd() * 2.3, sr);
    const decay = sr * (0.004 + rnd() * 0.007);
    const snap = 0.15 + rnd() * 0.25;
    const pan = rnd();
    const near = 0.35 + rnd() * 0.65;
    const gl = Math.cos((pan * Math.PI) / 2) * near;
    const gr = Math.sin((pan * Math.PI) / 2) * near;
    const period = 1 / (cfg.rate * (0.75 + rnd() * 0.5));
    let t = rnd() * 0.3 + (rnd() < 0.3 ? rnd() * 0.5 : 0);
    const stop = cfg.length * (0.5 + rnd() * 0.5);
    while (t < stop) {
      const swell = Math.min(1, 0.5 + t / 0.5) * Math.min(1, (stop - t) / 0.8 + 0.15);
      const amp = swell * (0.6 + rnd() * 0.4);
      const start = Math.floor(t * sr);
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let n = 0; n < clapMax && start + n < len; n++) {
        const env = Math.exp(-n / decay) * (n < attack ? n / attack : 1);
        const x = (rnd() * 2 - 1) * env;
        const y = c.b0 * x + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
        x2 = x1; x1 = x; y2 = y1; y1 = y;
        const v = (y * 2.2 + x * snap) * amp;
        L[start + n] += v * gl;
        R[start + n] += v * gr;
      }
      t += period * (0.85 + rnd() * 0.3);
    }
  }

  // 2) Raunen: breites, langsam wogendes Rauschen
  const sustainFrom = Math.floor(sr * 0.5);
  const sustainTo = Math.floor(sr * cfg.length * 0.5);
  const clapLevel = (rms(L, sustainFrom, sustainTo) + rms(R, sustainFrom, sustainTo)) / 2;
  if (cfg.roar > 0 && clapLevel > 0) {
    const ph = [rnd() * 6.3, rnd() * 6.3];
    for (const ch of [L, R]) {
      const roar = new Float32Array(len);
      for (let n = 0; n < len; n++) roar[n] = rnd() * 2 - 1;
      filterInPlace(roar, bandpassCoeffs(650, 0.55, sr));
      filterInPlace(roar, bandpassCoeffs(1400, 0.7, sr));
      const level = rms(roar, sustainFrom, sustainTo) || 1;
      const gain = (cfg.roar * clapLevel) / level;
      const holdEnd = cfg.length * 0.55;
      for (let n = 0; n < len; n++) {
        const t = n / sr;
        let env = Math.min(1, t / 0.6);
        if (t > holdEnd) env *= Math.exp(-(t - holdEnd) / (cfg.length * 0.18));
        const wobble = 1 + 0.25 * Math.sin(2 * Math.PI * 0.55 * t + ph[0]) + 0.15 * Math.sin(2 * Math.PI * 1.6 * t + ph[1]);
        ch[n] += roar[n] * gain * env * wobble;
      }
    }
  }

  // 3) Pfiffe: steigender Fingerpfiff mit etwas Luft
  for (let w = 0; w < cfg.whistles; w++) {
    const start = Math.floor(sr * (0.4 + rnd() * cfg.length * 0.45));
    const dur = 0.55 + rnd() * 0.45;
    const n0 = Math.floor(dur * sr);
    const f0 = 1500 + rnd() * 400;
    const f1 = 2500 + rnd() * 500;
    const pan = rnd();
    const amp = clapLevel * (1.0 + rnd() * 0.6);
    let phase = 0;
    for (let n = 0; n < n0 && start + n < len; n++) {
      const t = n / sr;
      const rise = Math.min(1, t / (dur * 0.35));
      const freq = f0 + (f1 - f0) * (1 - (1 - rise) * (1 - rise)) + 25 * Math.sin(2 * Math.PI * 6 * t);
      phase += (2 * Math.PI * freq) / sr;
      const env = Math.min(1, t / 0.03) * Math.min(1, (dur - t) / 0.12);
      const v = (Math.sin(phase) + (rnd() * 2 - 1) * 0.12) * env * amp;
      L[start + n] += v * Math.cos((pan * Math.PI) / 2);
      R[start + n] += v * Math.sin((pan * Math.PI) / 2);
    }
  }

  // 4) Hall, dann auf die gewünschte Lautstärke bringen
  L = reverb(L, sr, 0, 0.35);
  R = reverb(R, sr, 0.0011, 0.35);
  let peak = 0;
  for (let n = 0; n < len; n++) peak = Math.max(peak, Math.abs(L[n]), Math.abs(R[n]));
  const norm = peak > 0 ? cfg.level / peak : 0;
  const fadeOut = Math.floor(sr * 0.08);
  for (let n = 0; n < len; n++) {
    const edge = Math.min(1, (len - n) / fadeOut);
    L[n] *= norm * edge;
    R[n] *= norm * edge;
  }
  return { left: L, right: R };
}

/* Fertige Applaus-Puffer liegen bereit, damit beim Abspielen nichts ruckelt.
   Nach jedem Abspielen wird eine neue Variante gerechnet, so klingt es nie gleich. */
const applauseReady = {};
let applausePrepared = false;
let applauseNow = null;

function applauseBuffer(name) {
  const { left, right } = synthApplause(APPLAUSE[name], ctx.sampleRate);
  const buf = ctx.createBuffer(2, left.length, ctx.sampleRate);
  buf.getChannelData(0).set(left);
  buf.getChannelData(1).set(right);
  return buf;
}

function prepareAllApplause() {
  if (applausePrepared) return;
  applausePrepared = true;
  Object.keys(APPLAUSE).forEach((name, i) => {
    setTimeout(() => {
      if (!applauseReady[name]) applauseReady[name] = applauseBuffer(name);
    }, 400 + i * 250);
  });
}

function applause(name) {
  const buf = applauseReady[name] || applauseBuffer(name);
  applauseReady[name] = null;
  setTimeout(() => { applauseReady[name] = applauseBuffer(name); }, 2500);

  const t = ctx.currentTime;
  if (applauseNow) {
    // Noch laufenden Applaus sanft ausblenden
    const g = applauseNow.gain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0.0001, t + 0.4);
    applauseNow.src.stop(t + 0.45);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const gain = ctx.createGain();
  src.connect(gain).connect(out);
  src.start(t);
  const now = { src, gain };
  applauseNow = now;
  src.onended = () => { if (applauseNow === now) applauseNow = null; };
}

const SOUNDS = {
  ding, wrong, fanfare, swoosh, buzz, select, rest, tusch, tick, timeup, zero, double,
  applause: () => applause('applause'),
  applauseShort: () => applause('applauseShort'),
  applauseBig: () => applause('applauseBig'),
  applausePolite: () => applause('applausePolite'),
};

/** Klänge, die das Pult direkt auslösen darf (ohne Spielzug). */
export const SFX = ['applause', 'applauseBig'];

export function play(name, option) {
  if (!ready()) return;
  const fn = SOUNDS[name];
  if (fn) fn(option);
}
