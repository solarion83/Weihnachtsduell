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

const SOUNDS = { ding, wrong, fanfare };

export function play(name) {
  if (!ready()) return;
  const fn = SOUNDS[name];
  if (fn) fn();
}
