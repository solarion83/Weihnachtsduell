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
 *
 * Finale (finale.phase), für das Siegerteam:
 *   intro → answer (Spieler 1) → reveal → answer (Spieler 2) → reveal → done
 *   answer: Spieler beantwortet 5 Fragen gegen die Uhr, die Tafel zeigt nichts
 *   reveal: Antworten und Punkte Schritt für Schritt aufdecken
 *   Erreichen beide zusammen das Ziel (200), ist das Finale gewonnen.
 */

export const MULTIPLIERS = [1, 1, 1, 2, 3];
export const MAX_STRIKES = 3;
export const FINALE_DEFAULTS = { times: [15, 20], target: 200 };
export const FINALE_QUESTIONS = 5;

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
/** Fanfare mit Applaus, der auf dem Schlussakkord einsetzt (Rundenanfänge, Titelbild). */
const OPENING = (applause = 'applause') => [['fanfare', 0], [applause, 1000]];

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

/**
 * Nächste freie Reservefrage. Spiel 2 nimmt sie von hinten (reserveFromEnd im
 * Fragensatz), damit bei zwei Partien in derselben Runde keine Frage doppelt kommt.
 */
function nextReserve(s, reserve) {
  const list = ((reserve && reserve.questions) || []).slice();
  if (s.reserveFromEnd) list.reverse();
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

export function newGame({ set, teamNames, gameName, finale = FINALE_DEFAULTS }) {
  const rounds = Math.min(set.rounds.length, MULTIPLIERS.length);
  const s = {
    v: 1,
    setId: set.id,
    setTitle: set.title,
    gameName: gameName || 'Weihnachtsduell',
    teams: teamNames.map((name) => ({ name, score: 0 })),
    multipliers: MULTIPLIERS.slice(MULTIPLIERS.length - rounds),
    screen: 'title',
    walkIn: true, // Einlauf: Applaus (und Musik) ohne Ende, bis der Moderator ausblendet
    pause: false,
    round: null,
    usedReserve: [],
    reserveFromEnd: !!set.reserveFromEnd,
    winner: null,
    finaleSettings: { times: finale.times.slice(), target: finale.target },
    finale: null,
    cue: null,
  };
  cue(s, null); // Fanfare oder Musik und Applaus spielt die Tafel mit dem Einlauf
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
  cue(s, sounds || [['ding', 0], ['tusch', 900], ['applause', 1150]], {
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
  cue(s, [['fanfare', 0], ['applauseBig', 300]], { confetti: true });
  return true;
}

/* ---------- Finale: abgeleitete Werte ---------- */

export function finalePoints(f, p, qi) {
  const e = f.entries[p][qi];
  return e && e.idx >= 0 ? f.qs[qi].answers[e.idx].points : 0;
}

/** Ist bei Spieler p die Antwort (kind 'text') bzw. die Punktzahl (kind 'pts') zu Frage qi aufgedeckt? */
export function finaleShown(f, p, qi, kind) {
  if (p < f.player) return true;
  if (p > f.player) return false;
  if (f.phase !== 'reveal' && f.phase !== 'done') return false;
  return f.step > 2 * qi + (kind === 'pts' ? 1 : 0);
}

export function finaleSum(f) {
  let sum = 0;
  for (let p = 0; p < 2; p++) {
    for (let qi = 0; qi < f.qs.length; qi++) {
      if (finaleShown(f, p, qi, 'pts')) sum += finalePoints(f, p, qi);
    }
  }
  return sum;
}

/** Summe aller gegebenen Antworten, auch der noch verdeckten (nur fürs Pult). */
export function finaleTotal(f) {
  let sum = 0;
  for (let p = 0; p < 2; p++) for (let qi = 0; qi < f.qs.length; qi++) sum += finalePoints(f, p, qi);
  return sum;
}

function nextOpenQuestion(f, from) {
  const n = f.qs.length;
  for (let k = 1; k <= n; k++) {
    const qi = (from + k) % n;
    if (!f.entries[f.player][qi]) return qi;
  }
  return -1;
}

function stopTimer(f, now) {
  if (!f.timer.running) return;
  f.timer.remaining = Math.max(0, f.timer.endsAt - now);
  f.timer.running = false;
  f.timer.endsAt = null;
}

function resetTimer(f) {
  f.timer = { running: false, endsAt: null, remaining: f.times[f.player] * 1000 };
}

function recordFinaleAnswer(s, entry, now) {
  const f = s.finale;
  f.entries[f.player][f.cur] = entry;
  const next = nextOpenQuestion(f, f.cur);
  if (next === -1) {
    stopTimer(f, now);
  } else {
    f.cur = next;
  }
  cue(s, null);
}

/* ---------- Aktionen ---------- */

const ACTIONS = {
  showTitle(s) {
    if (s.screen === 'title') return false;
    s.screen = 'title';
    s.pause = false;
    cue(s, OPENING());
  },

  /** Einlauf (Applaus ohne Ende, ggf. mit Musik) auf dem Titelbild an- oder ausschalten. */
  toggleWalkIn(s) {
    if (s.screen !== 'title') return false;
    s.walkIn = !s.walkIn;
    cue(s, null);
  },

  /** Vom Titelbild zurück zur laufenden Runde. */
  resumeRound(s) {
    const target = s.finale ? 'finale' : s.round ? 'round' : null;
    if (!target || s.screen === target) return false;
    s.screen = target;
    s.pause = false;
    cue(s, null);
  },

  startRound(s, { index }, { set }) {
    if (!set || index < 0 || index >= roundCount(s) || !set.rounds[index]) return false;
    s.round = makeRound(set.rounds[index], index, s.multipliers[index]);
    s.screen = 'round';
    s.pause = false;
    cue(s, OPENING(s.round.mult > 1 ? 'applauseBig' : 'applause'));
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
      award(s, r.control, { sounds: [['wrong', 0], ['tusch', 1300], ['applause', 1550]], flash: 1 });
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
      cue(s, [['select', 0], ['applauseShort', 250]], { banner: `Spielrecht: ${s.teams[team].name}` });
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
    cue(s, OPENING('applauseBig'));
  },

  tiebreakWin(s, { team }) {
    const r = s.round;
    if (!r || !r.tiebreak || r.phase !== 'duel') return false;
    s.winner = team;
    s.screen = 'result';
    s.round = null;
    cue(s, [['ding', 0], ['fanfare', 700], ['applauseBig', 1000]], { confetti: true });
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

  /* ----- Finale ----- */

  startFinale(s, _payload, { set }) {
    if (s.screen !== 'result' || s.winner === null || s.finale) return false;
    if (!set || !Array.isArray(set.finale) || set.finale.length < FINALE_QUESTIONS) return false;
    const cfg = s.finaleSettings || FINALE_DEFAULTS;
    const qs = set.finale.slice(0, FINALE_QUESTIONS).map(prepareQuestion);
    s.finale = {
      team: s.winner,
      target: cfg.target,
      times: cfg.times.slice(),
      qs,
      entries: [qs.map(() => null), qs.map(() => null)],
      player: 0,
      phase: 'intro',
      cur: 0,
      step: 0,
      timer: null,
      result: null,
    };
    resetTimer(s.finale);
    s.screen = 'finale';
    s.pause = false;
    cue(s, OPENING('applauseBig'));
  },

  finalePlayerReady(s) {
    const f = s.finale;
    if (!f || f.phase !== 'intro') return false;
    f.phase = 'answer';
    f.cur = 0;
    resetTimer(f);
    cue(s, 'swoosh');
  },

  timerStart(s, { now }) {
    const f = s.finale;
    if (!f || f.phase !== 'answer' || f.timer.running || f.timer.remaining <= 0) return false;
    f.timer.running = true;
    f.timer.endsAt = now + f.timer.remaining;
    cue(s, 'select');
  },

  timerStop(s, { now }) {
    const f = s.finale;
    if (!f || !f.timer.running) return false;
    stopTimer(f, now);
    cue(s, null);
  },

  timerReset(s) {
    const f = s.finale;
    if (!f || f.phase !== 'answer') return false;
    resetTimer(f);
    cue(s, null);
  },

  timeUp(s) {
    const f = s.finale;
    if (!f || !f.timer.running) return false;
    f.timer.running = false;
    f.timer.endsAt = null;
    f.timer.remaining = 0;
    cue(s, 'timeup');
  },

  /** Antwort aus der Umfrageliste (i) oder „nicht dabei“ (i = -1). */
  finaleAnswer(s, { i, now }) {
    const f = s.finale;
    if (!f || f.phase !== 'answer') return false;
    const q = f.qs[f.cur];
    if (i < -1 || i >= q.answers.length) return false;
    // Spieler 2 wiederholt eine Antwort von Spieler 1
    if (f.player === 1 && i >= 0) {
      const first = f.entries[0][f.cur];
      if (first && first.idx === i) {
        cue(s, 'double', { banner: 'Doppelt!' });
        return;
      }
    }
    recordFinaleAnswer(s, { idx: i, text: '' }, now);
  },

  finaleDouble(s) {
    const f = s.finale;
    if (!f || f.phase !== 'answer' || f.player !== 1) return false;
    cue(s, 'double', { banner: 'Doppelt!' });
  },

  /** Frage überspringen („weiter“), später zurückkommen. */
  finaleSkip(s) {
    const f = s.finale;
    if (!f || f.phase !== 'answer') return false;
    const next = nextOpenQuestion(f, f.cur);
    if (next === -1 || next === f.cur) return false;
    f.cur = next;
    cue(s, null);
  },

  finaleSelect(s, { q }) {
    const f = s.finale;
    if (!f || f.phase !== 'answer' || q < 0 || q >= f.qs.length || q === f.cur) return false;
    f.cur = q;
    cue(s, null);
  },

  /** Freitext für eine Antwort, die nicht in der Umfrage vorkommt (für die Tafel). */
  finaleText(s, { player, q, text }) {
    const f = s.finale;
    const e = f && f.entries[player] && f.entries[player][q];
    if (!e || e.idx !== -1) return false;
    e.text = String(text || '').slice(0, 30);
    cue(s, null);
  },

  finaleStartReveal(s, { now }) {
    const f = s.finale;
    if (!f || f.phase !== 'answer') return false;
    stopTimer(f, now);
    f.phase = 'reveal';
    f.step = 0;
    cue(s, 'swoosh');
  },

  finaleReveal(s) {
    const f = s.finale;
    if (!f || f.phase !== 'reveal' || f.step >= 2 * f.qs.length) return false;
    f.step += 1;
    if (f.step % 2 === 1) {
      cue(s, 'rest');
      return;
    }
    const qi = f.step / 2 - 1;
    const pts = finalePoints(f, f.player, qi);
    const sounds = [[pts > 0 ? 'ding' : 'zero', 0]];
    const lastStep = f.step === 2 * f.qs.length;
    const sum = finaleSum(f);
    if (lastStep && (f.player === 1 || sum >= f.target)) {
      f.phase = 'done';
      f.result = sum >= f.target ? 'win' : 'lose';
      if (f.result === 'win') {
        sounds.push(['fanfare', 900], ['applauseBig', 1150]);
        cue(s, sounds, { banner: `${sum} Punkte – geschafft!`, bannerDelay: 900, confetti: true });
      } else {
        sounds.push(['rest', 900], ['applausePolite', 1200]);
        cue(s, sounds, { banner: `${sum} Punkte – knapp vorbei!`, bannerDelay: 900 });
      }
      return;
    }
    if (lastStep) sounds.push(['applauseShort', 700]); // Spieler 1 ist fertig
    cue(s, sounds);
  },

  finaleNextPlayer(s) {
    const f = s.finale;
    if (!f || f.phase !== 'reveal' || f.player !== 0 || f.step < 2 * f.qs.length) return false;
    f.player = 1;
    f.phase = 'answer';
    f.cur = 0;
    f.step = 0;
    resetTimer(f);
    cue(s, [['swoosh', 0], ['applauseShort', 150]]); // Spieler 2 kommt herein
  },
};

/** Führt eine Aktion aus. Gibt den neuen Zustand zurück oder null, wenn sie nicht erlaubt ist. */
export function apply(state, type, payload = {}, ctx = {}) {
  const fn = ACTIONS[type];
  if (!fn) throw new Error(`Unbekannte Aktion: ${type}`);
  const s = clone(state);
  s.cue = null;
  const ok = fn(s, payload, ctx);
  if (ok === false) return null;
  if (s.screen !== 'title') s.walkIn = false; // Einlauf endet mit dem Titelbild
  return s;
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
    walkIn: s.screen === 'title' && !!s.walkIn,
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
  const f = s.finale;
  if (s.screen === 'finale' && f) {
    const t = f.timer;
    view.finale = {
      team: s.teams[f.team].name,
      teamIndex: f.team,
      target: f.target,
      phase: f.phase,
      player: f.player,
      result: f.result,
      sum: finaleSum(f),
      timer: {
        running: t.running,
        remaining: t.running ? Math.max(0, t.endsAt - Date.now()) : t.remaining,
        total: f.times[f.player] * 1000,
      },
      rows: f.qs.map((q, qi) => [0, 1].map((p) => {
        // Während Spieler 2 antwortet, sind die Antworten von Spieler 1 abgedeckt
        if (p === 0 && f.player === 1 && f.phase === 'answer') return { covered: true };
        if (!finaleShown(f, p, qi, 'text')) return null;
        const e = f.entries[p][qi];
        const text = e ? (e.idx >= 0 ? q.answers[e.idx].text : e.text) : '';
        const pts = finaleShown(f, p, qi, 'pts') ? finalePoints(f, p, qi) : null;
        return { text, points: pts };
      })),
    };
  }
  return view;
}
