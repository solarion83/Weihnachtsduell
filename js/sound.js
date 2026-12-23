/*
 * Soundeffekte, im Browser erzeugt (Web Audio), ohne Audiodateien.
 * Im Soundeditor (sounds.html) lassen sich einzelne Töne durch eigene Dateien ersetzen.
 *
 * iOS gibt Ton erst nach einer Berührung frei: unlockAudio() muss deshalb
 * direkt in einem Klick-/Tipp-Handler aufgerufen werden.
 */

import { loadSounds, onChange } from './sound-store.js';

let ctx = null;
let master = null; // Gesamtlautstärke → Kompressor → Lautsprecher
let out = null; // aktueller Bus: alle Klänge laufen hier hinein, stopAll() blendet ihn aus
let room = null; // Hall für Publikum und Bläser, hängt am aktuellen Bus

function newBus() {
  const bus = ctx.createGain();
  bus.connect(master);
  room = null;
  return bus;
}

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
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(comp).connect(ctx.destination);
    out = newBus();
  }
  if (ctx.state === 'suspended') ctx.resume();
  prepareAllApplause();
  loadMusic();
  if (!customsLoaded) {
    customsLoaded = true;
    reloadCustomSounds();
    onChange(reloadCustomSounds);
  }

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

/* ---------- Bausteine: Rauschen, Hall, Blech, Pauke, Becken ---------- */

const noiseCache = {};

/** Rauschen als Baustein für Wusch-, Trommel- und Beckenklänge (wird wiederverwendet). */
function noiseBuffer(seconds) {
  const key = seconds.toFixed(2);
  if (noiseCache[key]) return noiseCache[key];
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseCache[key] = buf;
  return buf;
}

/** Raumhall (Faltung mit abklingendem Rauschen), einmal pro Bus. */
function hall() {
  if (room) return room;
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 1.8);
  const ir = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  const conv = ctx.createConvolver();
  conv.buffer = ir;
  const wet = ctx.createGain();
  wet.gain.value = 0.32;
  conv.connect(wet).connect(out);
  room = conv;
  return room;
}

/** Ausgang mit etwas Hall: trocken in den Bus, ein Teil in den Raum. */
function withHall(send = 0.5) {
  const node = ctx.createGain();
  node.connect(out);
  const s = ctx.createGain();
  s.gain.value = send;
  node.connect(s).connect(hall());
  return node;
}

/**
 * Eine Blechbläser-Note: drei leicht verstimmte Sägezähne durch einen Tiefpass,
 * der sich beim Anblasen öffnet. Nach kurzer Zeit setzt ein leichtes Vibrato ein.
 */
function brass(dest, freq, start, duration, peak = 0.07) {
  const t = ctx.currentTime + start;
  const end = t + duration;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 1.4;
  const bright = Math.min(9000, freq * 7);
  lp.frequency.setValueAtTime(freq * 1.2, t);
  lp.frequency.exponentialRampToValueAtTime(bright, t + 0.05);
  lp.frequency.exponentialRampToValueAtTime(bright * 0.55, t + Math.min(0.35, duration));
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.025);
  g.gain.exponentialRampToValueAtTime(peak * 0.75, t + 0.12);
  g.gain.setValueAtTime(peak * 0.75, Math.max(t + 0.12, end - 0.08));
  g.gain.exponentialRampToValueAtTime(0.0001, end + 0.12);
  lp.connect(g).connect(dest);

  const vib = ctx.createOscillator();
  const vibDepth = ctx.createGain();
  vib.frequency.value = 5.5;
  vibDepth.gain.setValueAtTime(0, t);
  vibDepth.gain.linearRampToValueAtTime(duration > 0.4 ? 9 : 0, t + Math.min(0.45, duration));
  vib.connect(vibDepth);
  for (const detune of [-8, 0, 7]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = freq;
    osc.detune.value = detune;
    vibDepth.connect(osc.detune);
    osc.connect(lp);
    osc.start(t);
    osc.stop(end + 0.15);
  }
  vib.start(t);
  vib.stop(end + 0.15);
}

/** Paukenschlag: tiefer Sinus, der kurz absackt, dazu ein Fellgeräusch. */
function timpani(dest, freq, start, peak = 0.5) {
  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.frequency.setValueAtTime(freq * 1.12, t);
  osc.frequency.exponentialRampToValueAtTime(freq, t + 0.08);
  envelope(g, t, peak, 0.004, 1.1);
  osc.connect(g).connect(dest);
  osc.start(t);
  osc.stop(t + 1.2);
  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer(0.3);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 900;
  const ng = ctx.createGain();
  envelope(ng, t, peak * 0.4, 0.002, 0.12);
  n.connect(lp).connect(ng).connect(dest);
  n.start(t);
  n.stop(t + 0.2);
}

/** Beckenschlag: helles, lang ausklingendes Rauschen. */
function cymbal(dest, start, peak = 0.22, duration = 1.8) {
  const t = ctx.currentTime + start;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(2.5);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 5200;
  const peakF = ctx.createBiquadFilter();
  peakF.type = 'peaking';
  peakF.frequency.value = 8500;
  peakF.gain.value = 6;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
  g.gain.exponentialRampToValueAtTime(peak * 0.35, t + 0.25);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  src.connect(hp).connect(peakF).connect(g).connect(dest);
  src.start(t);
  src.stop(t + duration + 0.05);
}

/* ---------- Bläser ---------- */

const N = { G3: 196, C4: 261.63, E4: 329.63, G4: 392, A4: 440, C5: 523.25, E5: 659.25, G5: 783.99 };

/** Fanfare: drei Auftakte, Sprung nach oben, langer Schlussakkord mit Pauke und Becken. */
function fanfare() {
  const dest = withHall(0.45);
  const lead = [
    [N.G4, 0, 0.09], [N.G4, 0.13, 0.09], [N.G4, 0.26, 0.09],
    [N.C5, 0.39, 0.3], [N.G4, 0.72, 0.1], [N.C5, 0.85, 0.1], [N.E5, 0.98, 0.1],
    [N.G5, 1.12, 1.25],
  ];
  for (const [f, s, d] of lead) brass(dest, f, s, d, 0.075);
  // zweite Stimme eine Terz darunter beim Sprung, dann voller Akkord
  brass(dest, N.E4, 0.39, 0.3, 0.05);
  for (const f of [N.C4, N.E4, N.G4, N.C5, N.E5]) brass(dest, f, 1.12, 1.25, 0.045);
  brass(dest, N.C4 / 2, 1.12, 1.25, 0.05);
  timpani(dest, 98, 0.39, 0.45);
  timpani(dest, 65.4, 1.12, 0.6);
  cymbal(dest, 1.12, 0.2, 2.2);
}

/** Tusch „Ta-daa“: Punkte gehen an ein Team. */
function tusch() {
  const dest = withHall(0.4);
  for (const f of [N.G3, 246.94, 293.66, N.G4]) brass(dest, f, 0, 0.12, 0.045);
  for (const f of [N.C4, N.E4, N.G4, N.C5]) brass(dest, f, 0.17, 1.05, 0.05);
  brass(dest, N.C4 / 2, 0.17, 1.05, 0.045);
  timpani(dest, 65.4, 0.17, 0.45);
  cymbal(dest, 0.17, 0.16, 1.6);
}

/** Trommelwirbel mit Crescendo, am Ende Schlag und Becken (etwa 3 Sekunden). */
function drumroll() {
  const dest = withHall(0.3);
  const t0 = ctx.currentTime + 0.02;
  const len = 2.6;
  const rate = 26; // Schläge pro Sekunde
  for (let i = 0; i < len * rate; i++) {
    const at = i / rate + Math.random() * 0.005;
    const p = at / len;
    const amp = (0.05 + 0.16 * p * p) * (i % 2 ? 0.85 : 1) * (0.9 + Math.random() * 0.2);
    snare(dest, t0 + at, amp, 0.05);
  }
  snare(dest, t0 + len + 0.05, 0.42, 0.25);
  timpani(dest, 73.4, len + 0.05, 0.6);
  cymbal(dest, len + 0.05, 0.24, 2.4);
}

/** Ein einzelner Trommelschlag (Rauschen mit etwas Fell). */
function snare(dest, t, amp, decay) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(0.3);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 2600 + Math.random() * 800;
  bp.Q.value = 0.7;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(amp, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  src.connect(bp).connect(g).connect(dest);
  src.start(t, Math.random() * 0.1);
  src.stop(t + decay + 0.02);
  const body = ctx.createOscillator();
  const bg = ctx.createGain();
  body.frequency.setValueAtTime(220, t);
  body.frequency.exponentialRampToValueAtTime(170, t + decay);
  bg.gain.setValueAtTime(0.0001, t);
  bg.gain.exponentialRampToValueAtTime(amp * 0.5, t + 0.002);
  bg.gain.exponentialRampToValueAtTime(0.0001, t + decay * 0.8);
  body.connect(bg).connect(dest);
  body.start(t);
  body.stop(t + decay + 0.02);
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

/** Steigender Fingerpfiff mit etwas Luft, Spitze etwa 1. */
function whistleSamples(sr, rnd = Math.random) {
  const dur = 0.55 + rnd() * 0.45;
  const n0 = Math.floor(dur * sr);
  const f0 = 1500 + rnd() * 400;
  const f1 = 2500 + rnd() * 500;
  const out = new Float32Array(n0);
  let phase = 0;
  for (let n = 0; n < n0; n++) {
    const t = n / sr;
    const rise = Math.min(1, t / (dur * 0.35));
    const freq = f0 + (f1 - f0) * (1 - (1 - rise) * (1 - rise)) + 25 * Math.sin(2 * Math.PI * 6 * t);
    phase += (2 * Math.PI * freq) / sr;
    const env = Math.min(1, t / 0.03) * Math.min(1, (dur - t) / 0.12);
    out[n] = (Math.sin(phase) + (rnd() * 2 - 1) * 0.12) * env;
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

  // 3) Pfiffe
  for (let w = 0; w < cfg.whistles; w++) {
    const start = Math.floor(sr * (0.4 + rnd() * cfg.length * 0.45));
    const wh = whistleSamples(sr, rnd);
    const pan = rnd();
    const amp = clapLevel * (1.0 + rnd() * 0.6);
    for (let n = 0; n < wh.length && start + n < len; n++) {
      L[start + n] += wh[n] * amp * Math.cos((pan * Math.PI) / 2);
      R[start + n] += wh[n] * amp * Math.sin((pan * Math.PI) / 2);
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
  setTimeout(() => { if (!loopReady) loopReady = makeLoop(); }, 1600);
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

/* ---------- Einlauf: Applaus ohne Ende, dazu die Intromusik ---------- */

/*
 * Beim Spielstart läuft auf dem Titelbild Applaus, bis der Moderator ihn am Pult
 * ausblendet oder Runde 1 startet. Die Schleife ist so gerechnet, dass ihr Ende
 * nahtlos in den Anfang übergeht. Pfiffe kommen zufällig obendrauf, damit sich
 * nichts hörbar wiederholt. Liegt eine Musikdatei unter musik/, läuft sie mit.
 */
export const WALKIN = { people: 34, length: 16, rate: 5, level: 0.5, roar: 0.45 };
const MUSIC_FILES = ['musik/intro.mp3', 'musik/intro.m4a'];

/** Hängt das Signal an sich selbst an, filtert es und gibt den zweiten Durchlauf zurück (nahtlos). */
function circular(data, fn) {
  const twice = new Float32Array(data.length * 2);
  twice.set(data);
  twice.set(data, data.length);
  const done = fn(twice) || twice;
  return done.slice(data.length);
}

/** Applaus-Schleife: gleichmäßig dicht, ohne An- und Abschwellen, Ende passt an den Anfang. */
export function synthApplauseLoop(cfg, sr, rnd = Math.random) {
  const T = cfg.length;
  const len = Math.floor(sr * T);
  let L = new Float32Array(len);
  let R = new Float32Array(len);
  const clapMax = Math.floor(sr * 0.045);
  const attack = Math.max(1, Math.floor(sr * 0.0005));
  const noise = new Float32Array(sr);
  for (let i = 0; i < noise.length; i++) noise[i] = rnd() * 2 - 1;
  const env = new Float32Array(clapMax);

  for (let p = 0; p < cfg.people; p++) {
    const c = bandpassCoeffs(600 + rnd() * 1800, 1.2 + rnd() * 2.3, sr);
    const decay = sr * (0.004 + rnd() * 0.007);
    for (let n = 0; n < clapMax; n++) env[n] = Math.exp(-n / decay) * (n < attack ? n / attack : 1);
    const snap = 0.15 + rnd() * 0.25;
    const pan = rnd();
    const near = 0.35 + rnd() * 0.65;
    const gl = Math.cos((pan * Math.PI) / 2) * near;
    const gr = Math.sin((pan * Math.PI) / 2) * near;
    const period = 1 / (cfg.rate * (0.75 + rnd() * 0.5));
    // Jede Person klatscht mal lauter, mal leiser; manche machen kurz Pause.
    const waves = 1 + Math.floor(rnd() * 3);
    const phase = rnd() * 2 * Math.PI;
    const gap = rnd() < 0.5 ? { from: rnd() * T, len: 0.8 + rnd() * 2 } : null;
    let t = rnd() * period;
    while (t < T) {
      let amp = (0.78 + 0.22 * Math.sin((2 * Math.PI * waves * t) / T + phase)) * (0.6 + rnd() * 0.4);
      if (gap) {
        const d = (((t - gap.from) % T) + T) % T;
        if (d < gap.len) amp = 0;
        else amp *= Math.min(1, Math.min(d - gap.len, T - d) / 0.4);
      }
      if (amp > 0) {
        const start = Math.floor(t * sr);
        const off = Math.floor(rnd() * (noise.length - clapMax));
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let n = 0; n < clapMax; n++) {
          const x = noise[off + n] * env[n];
          const y = c.b0 * x + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
          x2 = x1; x1 = x; y2 = y1; y1 = y;
          const v = (y * 2.2 + x * snap) * amp;
          const i = (start + n) % len;
          L[i] += v * gl;
          R[i] += v * gr;
        }
      }
      t += period * (0.85 + rnd() * 0.3);
    }
  }

  // Raunen, mit Wellen, die genau in die Schleifenlänge passen
  const clapLevel = (rms(L, 0, len) + rms(R, 0, len)) / 2;
  if (cfg.roar > 0 && clapLevel > 0) {
    const ph = [rnd() * 6.3, rnd() * 6.3];
    for (const ch of [L, R]) {
      const raw = new Float32Array(len);
      for (let n = 0; n < len; n++) raw[n] = rnd() * 2 - 1;
      const roar = circular(raw, (d) => {
        filterInPlace(d, bandpassCoeffs(650, 0.55, sr));
        filterInPlace(d, bandpassCoeffs(1400, 0.7, sr));
      });
      const gain = (cfg.roar * clapLevel) / (rms(roar, 0, len) || 1);
      for (let n = 0; n < len; n++) {
        const t = n / sr;
        const wobble = 1 + 0.25 * Math.sin((2 * Math.PI * 9 * t) / T + ph[0]) + 0.15 * Math.sin((2 * Math.PI * 26 * t) / T + ph[1]);
        ch[n] += roar[n] * gain * wobble;
      }
    }
  }

  // Hall ebenfalls ringsum, damit der Nachhall vom Ende am Anfang weiterklingt
  L = circular(L, (d) => reverb(d, sr, 0, 0.35));
  R = circular(R, (d) => reverb(d, sr, 0.0011, 0.35));
  let peak = 0;
  for (let n = 0; n < len; n++) peak = Math.max(peak, Math.abs(L[n]), Math.abs(R[n]));
  const norm = peak > 0 ? cfg.level / peak : 0;
  for (let n = 0; n < len; n++) { L[n] *= norm; R[n] *= norm; }
  return { left: L, right: R, clapLevel: clapLevel * norm };
}

let loopReady = null; // { buffer, clapLevel }
let walk = null; // laufender Einlauf
let music = null; // AudioBuffer der Intromusik
let musicStatus = 'unbekannt';

function makeLoop() {
  const { left, right, clapLevel } = synthApplauseLoop(WALKIN, ctx.sampleRate);
  const buffer = ctx.createBuffer(2, left.length, ctx.sampleRate);
  buffer.getChannelData(0).set(left);
  buffer.getChannelData(1).set(right);
  return { buffer, clapLevel };
}

async function loadMusic() {
  if (musicStatus !== 'unbekannt') return;
  musicStatus = 'lädt';
  for (const url of MUSIC_FILES) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) continue;
      const data = await res.arrayBuffer();
      music = await new Promise((ok, fail) => ctx.decodeAudioData(data, ok, fail));
      musicStatus = 'da';
      return;
    } catch (e) { /* nächste Datei probieren */ }
  }
  musicStatus = 'keine';
}

/** 'da', 'keine', 'lädt' oder 'unbekannt' (Ton noch nicht freigeschaltet). */
export function musicState() {
  return customBuffer('intro') ? 'da' : musicStatus;
}

export function walkInRunning() {
  return !!walk;
}

/** Einlauf starten. intro: mit Fanfare, falls es keine Musik gibt (nicht beim Wiederverbinden). */
export function startWalkIn({ intro = true } = {}) {
  if (!ready() || walk) return;
  if (!loopReady) loopReady = makeLoop();
  const { buffer, clapLevel } = loopReady;
  const t = ctx.currentTime;
  const tune = customBuffer('intro') || music;
  const tuneVolume = volumeOf('intro');
  const withMusic = !!tune && tuneVolume > 0;

  const appl = ctx.createBufferSource();
  appl.buffer = buffer;
  appl.loop = true;
  const ag = ctx.createGain();
  const level = withMusic ? 0.55 : 1;
  ag.gain.setValueAtTime(0.0001, t);
  ag.gain.exponentialRampToValueAtTime(level, t + 0.8);
  appl.connect(ag).connect(out);
  appl.start(t, Math.random() * buffer.duration);

  let mus = null;
  let mg = null;
  if (withMusic) {
    mus = ctx.createBufferSource();
    mus.buffer = tune;
    mus.loop = true;
    mg = ctx.createGain();
    mg.gain.setValueAtTime(0.0001, t);
    mg.gain.exponentialRampToValueAtTime(0.85 * tuneVolume, t + 0.6);
    mus.connect(mg).connect(out);
    mus.start(t);
  } else if (intro && !tune) {
    play('fanfare');
  }

  const w = { appl, ag, mus, mg, timer: null };
  walk = w;

  // Ab und zu ein Pfiff aus dem Publikum
  const whistle = () => {
    if (walk !== w) return;
    const wh = whistleSamples(ctx.sampleRate);
    const buf = ctx.createBuffer(1, wh.length, ctx.sampleRate);
    buf.getChannelData(0).set(wh);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = clapLevel * (1.0 + Math.random() * 0.6) * level;
    let node = src.connect(g);
    if (ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.random() * 1.6 - 0.8;
      node = node.connect(pan);
    }
    node.connect(out);
    src.start();
    w.timer = setTimeout(whistle, 2500 + Math.random() * 5500);
  };
  w.timer = setTimeout(whistle, 900 + Math.random() * 1500);
}

/** Einlauf ausblenden (Sekunden); die Musik darf schneller weg sein als der Applaus. */
export function stopWalkIn(fade = 2.5, musicFade = fade) {
  if (!walk) return;
  const w = walk;
  walk = null;
  clearTimeout(w.timer);
  const t = ctx.currentTime;
  for (const [src, g, f] of [[w.appl, w.ag, fade], [w.mus, w.mg, musicFade]]) {
    if (!src) continue;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
    g.gain.linearRampToValueAtTime(0.0001, t + f);
    src.stop(t + f + 0.1);
  }
  // Nächstes Mal eine frische Schleife
  setTimeout(() => { loopReady = makeLoop(); }, (fade + 1) * 1000);
}

/* ---------- Publikum: Stimmen („Oooh“, Lachen, Jubel) ---------- */

// Formanten (Hz) und ihre Stärke für die Vokale einer gemischten Gruppe
const VOWELS = {
  u: [[330, 1], [800, 0.35], [2400, 0.05]],
  o: [[480, 1], [850, 0.5], [2700, 0.08]],
  a: [[800, 1], [1250, 0.6], [2600, 0.15]],
  e: [[480, 1], [1900, 0.45], [2600, 0.15]],
};

/** Filterbank für einen Vokal; mit to und glide gleitet sie in einen zweiten Vokal. */
function vowelBank(dest, from, to = from, start = 0, glide = 0.5) {
  const input = ctx.createGain();
  const t = ctx.currentTime + start;
  VOWELS[from].forEach(([f, level], i) => {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 6;
    bp.frequency.setValueAtTime(f, t);
    bp.frequency.linearRampToValueAtTime(VOWELS[to][i][0], t + glide);
    const g = ctx.createGain();
    g.gain.value = level * 3;
    input.connect(bp).connect(g).connect(dest);
  });
  return input;
}

const rnd = (a, b) => a + Math.random() * (b - a);

/** Eine Stimme: Sägezahn mit Tonhöhenverlauf und Hüllkurve, dazu ein Hauch Atem. */
function voice(bank, { f0, start, duration, bend = 0, peak = 0.05, attack = 0.12, breath = 0.15 }) {
  const t = ctx.currentTime + start;
  const end = t + duration;
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(f0, t);
  osc.frequency.exponentialRampToValueAtTime(f0 * Math.pow(2, bend / 12), end);
  const vib = ctx.createOscillator();
  const vd = ctx.createGain();
  vib.frequency.value = rnd(4.5, 6.5);
  vd.gain.value = rnd(8, 20);
  vib.connect(vd).connect(osc.detune);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, Math.max(t + attack, end - duration * 0.4));
  g.gain.exponentialRampToValueAtTime(0.0001, end);
  osc.connect(g).connect(bank);
  if (breath > 0) {
    const n = ctx.createBufferSource();
    n.buffer = noiseBuffer(2.5);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(peak * breath, t + attack);
    ng.gain.exponentialRampToValueAtTime(0.0001, end);
    n.connect(ng).connect(bank);
    n.start(t, Math.random());
    n.stop(end + 0.02);
  }
  osc.start(t);
  vib.start(t);
  osc.stop(end + 0.02);
  vib.stop(end + 0.02);
}

/** Zufällige Stimmlage: tiefe und hohe Stimmen gemischt. */
const pitch = () => (Math.random() < 0.5 ? rnd(105, 150) : rnd(190, 280));

/** „Oooh“: staunendes, leicht enttäuschtes Raunen, die Stimmen sinken ab. */
function ooh() {
  const bank = vowelBank(withHall(0.7), 'u', 'o', 0.1, 0.4);
  for (let i = 0; i < 16; i++) {
    voice(bank, { f0: pitch() * 1.05, start: rnd(0, 0.18), duration: rnd(1.4, 1.9), bend: rnd(-5, -3), peak: 0.055, attack: rnd(0.12, 0.25) });
  }
}

/** Lacher: viele Leute, jeder mit eigenem „ha-ha-ha“ in eigenem Tempo. */
function laugh() {
  const bank = vowelBank(withHall(0.6), 'a');
  for (let p = 0; p < 12; p++) {
    const f0 = pitch() * 1.15;
    const rate = rnd(4.2, 6.2);
    const count = Math.floor(rnd(4, 10));
    let at = rnd(0, 0.35);
    for (let k = 0; k < count; k++) {
      const fade = 1 - (k / count) * 0.6;
      voice(bank, {
        f0: f0 * Math.pow(2, (-k * 0.6) / 12),
        start: at,
        duration: (1 / rate) * rnd(0.55, 0.75),
        bend: -1.5,
        peak: 0.085 * fade,
        attack: 0.02,
        breath: 0.9,
      });
      at += (1 / rate) * rnd(0.9, 1.1);
    }
  }
}

/** Jubel: großer Applaus, dazu ein aufsteigendes „Wooo!“ aus vielen Kehlen. */
function cheer() {
  applause('applauseBig');
  const bank = vowelBank(withHall(0.6), 'u', 'e', 0.15, 0.5);
  for (let i = 0; i < 14; i++) {
    voice(bank, { f0: pitch() * 1.3, start: rnd(0, 0.3), duration: rnd(1.1, 1.7), bend: rnd(3, 6), peak: 0.03, attack: rnd(0.08, 0.2) });
  }
}

/** Alles, was gerade klingt, sanft ausblenden (Soundboard: „Stille“). */
function stopAll() {
  stopWalkIn(0.3);
  const old = out;
  const t = ctx.currentTime;
  old.gain.setValueAtTime(old.gain.value, t);
  old.gain.linearRampToValueAtTime(0.0001, t + 0.35);
  setTimeout(() => old.disconnect(), 600);
  out = newBus();
  applauseNow = null;
}

/* ---------- Eigene Dateien und Lautstärken aus dem Soundeditor ---------- */

let customs = {}; // Name → { volume, buffer }
let customsLoaded = false;
let reloadSeq = 0;
const filesPlaying = {}; // Name → laufende Datei

const customBuffer = (name) => (customs[name] && customs[name].buffer) || null;
const volumeOf = (name) => (customs[name] ? customs[name].volume : 1);

/** Wie viele Ereignisse gerade eine eigene Datei haben. */
export const customCount = () => Object.values(customs).filter((c) => c.buffer).length;

export function decodeAudio(data) {
  // decodeAudioData leert den übergebenen Puffer, deshalb eine Kopie
  return new Promise((ok, fail) => ctx.decodeAudioData(data.slice(0), ok, fail));
}

export function setCustomSound(name, volume, buffer) {
  customs[name] = { volume, buffer };
}

/** Lädt alles aus dem Speicher. Was sich nicht abspielen lässt, bleibt beim eingebauten Ton. */
export async function reloadCustomSounds() {
  reloadSeq += 1;
  const seq = reloadSeq;
  const next = {};
  try {
    await Promise.all((await loadSounds()).map(async (e) => {
      let buffer = null;
      if (e.data) {
        try { buffer = await decodeAudio(e.data); } catch (err) { console.warn('Eigener Sound defekt:', e.name, err); }
      }
      next[e.name] = { volume: e.volume, buffer };
    }));
  } catch (e) {
    console.warn('Eigene Sounds nicht lesbar', e);
    return;
  }
  if (seq === reloadSeq) customs = next;
}

const lengths = new WeakMap(); // AudioBuffer → hörbare Länge in Sekunden

/** Hörbare Länge einer Datei: Stille am Ende zählt nicht mit. */
function audibleLength(buffer) {
  if (lengths.has(buffer)) return lengths.get(buffer);
  const chans = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) chans.push(buffer.getChannelData(c));
  let peak = 0;
  for (const d of chans) for (let n = 0; n < d.length; n++) peak = Math.max(peak, Math.abs(d[n]));
  let end = buffer.length - 1;
  while (end > 0 && chans.every((d) => Math.abs(d[end]) <= peak * 0.02)) end -= 1;
  const sec = peak > 0 ? (end + 1) / buffer.sampleRate : 0;
  lengths.set(buffer, sec);
  return sec;
}

/** Wie lange die eigene Datei zu hören ist (ms), sonst fallback. */
export function soundLength(name, fallback) {
  const buffer = customBuffer(name);
  return buffer && volumeOf(name) > 0 ? audibleLength(buffer) * 1000 : fallback;
}

function playBuffer(name, buffer) {
  const t = ctx.currentTime;
  const before = filesPlaying[name];
  if (before) {
    before.g.gain.setValueAtTime(1, t);
    before.g.gain.linearRampToValueAtTime(0.0001, t + 0.05);
    before.src.stop(t + 0.06);
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const g = ctx.createGain();
  src.connect(g).connect(out);
  src.start(t);
  const now = { src, g };
  filesPlaying[name] = now;
  src.onended = () => { if (filesPlaying[name] === now) delete filesPlaying[name]; };
}

/** Lässt fn in einen eigenen Regler spielen statt direkt in den Bus. */
function atVolume(volume, fn) {
  const bus = out;
  const busRoom = room;
  const g = ctx.createGain();
  g.gain.value = volume;
  g.connect(bus);
  out = g;
  room = null;
  try { fn(); } finally {
    out = bus;
    room = busRoom;
  }
}

const SOUNDS = {
  intro: () => { if (music) playBuffer('intro', music); }, // nur zum Anhören im Editor
  ding, wrong, fanfare, swoosh, buzz, select, rest, tusch, tick, timeup, zero, double,
  drumroll, ooh, laugh, cheer, stop: stopAll,
  applause: () => applause('applause'),
  applauseShort: () => applause('applauseShort'),
  applauseBig: () => applause('applauseBig'),
  applausePolite: () => applause('applausePolite'),
};

/** Klänge, die das Pult direkt auslösen darf (ohne Spielzug), in der Reihenfolge des Soundboards. */
export const SOUNDBOARD = [
  ['drumroll', '🥁 Trommelwirbel'],
  ['tusch', '🎺 Tusch'],
  ['fanfare', '🎺 Fanfare'],
  ['applause', '👏 Applaus'],
  ['applauseBig', '👏 Großer Applaus'],
  ['cheer', '🎉 Jubel'],
  ['ooh', '😮 Oooh'],
  ['laugh', '😂 Lacher'],
  ['ding', '🔔 Ding'],
  ['wrong', '✕ Fehler'],
  ['stop', '🔇 Stille'],
];
export const SFX = SOUNDBOARD.map(([name]) => name);

export function play(name, option) {
  if (!ready()) return;
  const fn = SOUNDS[name];
  if (!fn) return;
  if (name === 'stop') {
    fn();
    return;
  }
  const volume = volumeOf(name);
  if (volume <= 0) return;
  const buffer = customBuffer(name);
  const start = buffer ? () => playBuffer(name, buffer) : () => fn(option);
  if (volume === 1) start();
  else atVolume(volume, start);
}
