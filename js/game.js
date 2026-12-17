/*
 * Spiellogik der Hauptrunden.
 *
 * Reine Funktionen: apply() bekommt den alten Zustand und liefert einen neuen
 * (oder null, wenn die Aktion gerade nicht erlaubt ist). Das Pult hält den
 * Zustand und den Rückgängig-Stapel. Die Tafel bekommt nur boardView(), also
 * nur das, was aufgedeckt ist.
 *
 * Ablauf einer Runde (round.phase):
 *   intro → duel → play → (steal) → done
 *   intro: Rundentitel auf der Tafel, Frage noch verdeckt
 *   duel:  Frage sichtbar, je ein Spieler pro Team buzzert
 *   play:  Team mit Spielrecht rät, bis alles gefunden ist oder 3 X
 *   steal: das andere Team darf mit einer Antwort klauen
 *   done:  Topf ist vergeben, Rest kann aufgedeckt werden
 */

export const MULTIPLIERS = [1, 1, 1, 2, 3];
export const MAX_STRIKES = 3;

const clone = (x) => JSON.parse(JSON.stringify(x));
const other = (team) => 1 - team;

let cueSeq = 0;
export function newCueId() {
  cueSeq += 1;
  return `${Date.now().toString(36)}-${cueSeq.toString(36)}`;
}

/**
 * Ein Ereignis für die Tafel: Töne, großes X, Banner, Konfetti.
 * sounds: [[name, verzögerung in ms], …]
 */
function cue(s, sounds, extra = {}) {
  const list = !sounds ? [] : typeof sounds === 'string' ? [[sounds, 0]] : sounds;
  s.cue = { id: newCueId(), sounds: list, ...extra };
}

/* ---------- Fragen ---------- */

export function prepareQuestion(q) {
  return {
    id: q.id,
    question: q.question,
    hint: q.hint || '',
    answers: q.answers
      .map((a) => ({ text: a.text, points: a.points, alt: a.alt || [] }))
      .sort((a, b) => b.points - a.points),
  };
}

function nextReserve(s, reserve) {
  const list = (reserve && reserve.questions) || [];
  const q = list.find((x) => !s.usedReserve.includes(x.id));
  if (q) s.usedReserve.push(q.id);
  return q || null;
}

export function reserveLeft(s, reserve) {
  const list = (reserve && reserve.questions) || [];
  return list.filter((x) => !s.usedReserve.includes(x.id)).length;
}

/* ---------- Abgeleitete Werte ---------- */

export function pot(r) {
  if (!r) return 0;
  const base = r.q.answers.reduce((sum, a, i) => sum + (r.open[i] === 'p' ? a.points : 0), 0);
  return base * r.mult;
}

export function allOpen(r) {
  return r.open.every(Boolean);
}

export function roundCount(s) {
  return s.multipliers.length;
}

export function isLastRound(s) {
  return !!s.round && !s.round.tiebreak && s.round.index >= roundCount(s) - 1;
}

export function multiplierLabel(mult) {
  return { 1: 'Einfache Punkte', 2: 'Doppelte Punkte', 3: 'Dreifache Punkte' }[mult] || `${mult}-fache Punkte`;
}

/* ---------- Neues Spiel ---------- */

export function newGame({ set, teamNames, gameName }) {
  const rounds = Math.min(set.rounds.length, MULTIPLIERS.length);
  const s = {
    v: 1,
    setId: set.id,
    setTitle: set.title,
    gameName: gameName || 'Weihnachtsduell',
    teams: teamNames.map((name) => ({ name, score: 0 })),
    multipliers: MULTIPLIERS.slice(MULTIPLIERS.length - rounds),
    screen: 'title',
    pause: false,
    round: null,
    usedReserve: [],
    winner: null,
    cue: null,
  };
  cue(s, 'fanfare');
  return s;
}

function makeRound(q, index, mult, tiebreak = false) {
  const pq = prepareQuestion(q);
  return {
    index,
    mult,
    tiebreak,
    q: pq,
    open: pq.answers.map(() => null), // null | 'p' (mit Punkten) | 'r' (Rest, ohne Punkte)
    phase: 'intro',
    buzz: null,
    control: null,
    strikes: 0,
    awardedTo: null,
    awarded: 0,
    stolen: false,
  };
}

/* ---------- Topf vergeben ---------- */

function award(s, team, { stolen = false, sounds, flash } = {}) {
  const r = s.round;
  const pts = pot(r);
  s.teams[team].score += pts;
  r.awardedTo = team;
  r.awarded = pts;
  r.stolen = stolen;
  r.phase = 'done';
  const name = s.teams[team].name;
  cue(s, sounds || [['ding', 0], ['tusch', 900]], {
    flash,
    banner: stolen ? `Geklaut! +${pts}` : `+${pts} für ${name}`,
    bannerDelay: 900,
  });
}

function finishMain(s, ctx) {
  const [a, b] = s.teams.map((t) => t.score);
  if (a === b) return ACTIONS.startTiebreak(s, {}, ctx);
  s.winner = a > b ? 0 : 1;
  s.screen = 'result';
  s.round = null;
  cue(s, 'fanfare', { confetti: true });
  return true;
}

/* ---------- Aktionen ---------- */

const ACTIONS = {
  showTitle(s) {
    if (s.screen === 'title') return false;
    s.screen = 'title';
    s.pause = false;
    cue(s, 'fanfare');
  },

  /** Vom Titelbild zurück zur laufenden Runde. */
  resumeRound(s) {
    if (!s.round || s.screen === 'round') return false;
    s.screen = 'round';
    s.pause = false;
    cue(s, null);
  },

  startRound(s, { index }, { set }) {
    if (!set || index < 0 || index >= roundCount(s) || !set.rounds[index]) return false;
    s.round = makeRound(set.rounds[index], index, s.multipliers[index]);
    s.screen = 'round';
    s.pause = false;
    cue(s, 'fanfare');
  },

  showQuestion(s) {
    const r = s.round;
    if (!r || r.phase !== 'intro') return false;
    r.phase = 'duel';
    cue(s, 'swoosh');
  },

  buzz(s, { team }) {
    const r = s.round;
    if (!r || r.phase !== 'duel') return false;
    r.buzz = team;
    cue(s, 'buzz');
  },

  reveal(s, { i }) {
    const r = s.round;
    if (!r || i < 0 || i >= r.open.length || r.open[i]) return false;
    switch (r.phase) {
      case 'duel':
        r.open[i] = 'p';
        cue(s, 'ding');
        break;
      case 'play':
        r.open[i] = 'p';
        if (allOpen(r)) award(s, r.control);
        else cue(s, 'ding');
        break;
      case 'steal':
        r.open[i] = 'p';
        award(s, other(r.control), { stolen: true });
        break;
      case 'done':
        r.open[i] = 'r';
        cue(s, 'rest');
        break;
      default:
        return false;
    }
  },

  strike(s) {
    const r = s.round;
    if (!r) return false;
    if (r.phase === 'duel') {
      cue(s, 'wrong', { flash: 1 });
    } else if (r.phase === 'play') {
      r.strikes = Math.min(MAX_STRIKES, r.strikes + 1);
      if (r.strikes >= MAX_STRIKES) {
        r.phase = 'steal';
        cue(s, 'wrong', {
          flash: r.strikes,
          banner: `Klau-Chance für ${s.teams[other(r.control)].name}!`,
          bannerDelay: 1300,
        });
      } else {
        cue(s, 'wrong', { flash: r.strikes });
      }
    } else if (r.phase === 'steal') {
      // Falsch geklaut: der Topf geht an das ratende Team.
      award(s, r.control, { sounds: [['wrong', 0], ['tusch', 1300]], flash: 1 });
      s.cue.bannerDelay = 1300;
    } else {
      return false;
    }
  },

  giveControl(s, { team }) {
    const r = s.round;
    if (!r || r.phase !== 'duel' || r.tiebreak) return false;
    r.control = team;
    r.phase = 'play';
    if (allOpen(r)) {
      award(s, team);
    } else {
      cue(s, 'select', { banner: `Spielrecht: ${s.teams[team].name}` });
    }
  },

  /** Topf von Hand vergeben (Notfall, falls etwas schiefgelaufen ist). */
  award(s, { team }) {
    const r = s.round;
    if (!r || r.tiebreak || r.phase === 'intro' || r.phase === 'done') return false;
    award(s, team);
  },

  revealRest(s) {
    const r = s.round;
    if (!r || r.phase !== 'done' || allOpen(r)) return false;
    r.open = r.open.map((o) => o || 'r');
    cue(s, 'rest');
  },

  nextRound(s, _payload, ctx) {
    const r = s.round;
    if (!r || r.phase !== 'done' || r.tiebreak) return false;
    if (r.index + 1 < roundCount(s)) return ACTIONS.startRound(s, { index: r.index + 1 }, ctx);
    return finishMain(s, ctx);
  },

  startTiebreak(s, _payload, { reserve }) {
    const q = nextReserve(s, reserve);
    if (!q) return false;
    s.round = makeRound(q, roundCount(s), 1, true);
    s.screen = 'round';
    s.pause = false;
    cue(s, 'fanfare');
  },

  tiebreakWin(s, { team }) {
    const r = s.round;
    if (!r || !r.tiebreak || r.phase !== 'duel') return false;
    s.winner = team;
    s.screen = 'result';
    s.round = null;
    cue(s, [['ding', 0], ['fanfare', 700]], { confetti: true });
  },

  /** Frage gegen eine Reservefrage tauschen, solange noch kein Team spielt. */
  swapQuestion(s, _payload, { reserve }) {
    const r = s.round;
    if (!r || (r.phase !== 'intro' && r.phase !== 'duel')) return false;
    const q = nextReserve(s, reserve);
    if (!q) return false;
    const fresh = makeRound(q, r.index, r.mult, r.tiebreak);
    fresh.phase = r.phase;
    s.round = fresh;
    cue(s, r.phase === 'duel' ? 'swoosh' : null);
  },

  setScore(s, { team, score }) {
    if (!Number.isFinite(score)) return false;
    s.teams[team].score = Math.max(0, Math.round(score));
    cue(s, null);
  },

  setTeamName(s, { team, name }) {
    if (!name) return false;
    s.teams[team].name = name;
    cue(s, null);
  },

  togglePause(s) {
    s.pause = !s.pause;
    cue(s, null);
  },
};

/** Führt eine Aktion aus. Gibt den neuen Zustand zurück oder null, wenn sie nicht erlaubt ist. */
export function apply(state, type, payload = {}, ctx = {}) {
  const fn = ACTIONS[type];
  if (!fn) throw new Error(`Unbekannte Aktion: ${type}`);
  const s = clone(state);
  s.cue = null;
  const ok = fn(s, payload, ctx);
  return ok === false ? null : s;
}

/** Prüft, ob eine Aktion gerade möglich ist (für das Ausgrauen von Knöpfen). */
export function can(state, type, payload = {}, ctx = {}) {
  try {
    return apply(state, type, payload, ctx) !== null;
  } catch (e) {
    return false;
  }
}

/* ---------- Was die Tafel sehen darf ---------- */

export function boardView(s) {
  const view = {
    screen: s.screen,
    pause: s.pause,
    gameName: s.gameName,
    teams: s.teams.map((t) => ({ name: t.name, score: t.score })),
    cue: s.cue,
  };
  const r = s.round;
  if (s.screen === 'round' && r) {
    view.round = {
      key: `${r.index}-${r.q.id}`,
      number: r.index + 1,
      total: roundCount(s),
      mult: r.mult,
      tiebreak: r.tiebreak,
      phase: r.phase,
      // Frage erst zeigen, wenn der Moderator sie freigibt
      question: r.phase === 'intro' ? null : r.q.question,
      count: r.q.answers.length,
      answers: r.q.answers.map((a, i) =>
        r.open[i] ? { text: a.text, points: a.points, rest: r.open[i] === 'r' } : null),
      pot: pot(r),
      control: r.control,
      buzz: r.buzz,
      strikes: r.strikes,
      awardedTo: r.awardedTo,
      awarded: r.awarded,
      stolen: r.stolen,
    };
  }
  if (s.screen === 'result') view.winner = s.winner;
  return view;
}
