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

const SOUNDS = { ding, wrong, fanfare, swoosh, buzz, select, rest, tusch, tick, timeup, zero, double };

export function play(name, option) {
  if (!ready()) return;
  const fn = SOUNDS[name];
  if (fn) fn(option);
}
