// Game rules. Pure functions only: no screen, no storage, so everything here can be tested directly.
// A match is a starting state plus a list of events. Undo removes an event and replays the rest.

export const MAX_PLAYERS = 6;
const BADMINTON_15_FROM = Date.UTC(2027, 0, 4);

export const MODES = {
  plain: { label: 'Plain', two: false },
  padel: { label: 'Padel', two: true },
  tennis: { label: 'Tennis', two: true },
  badminton: { label: 'Badminton', two: true },
  pool: { label: 'Pool', two: true },
  magic: { label: 'Magic', two: false },
};

export function badmintonFormat(points) {
  return points === 15 ? { points: 15, cap: 21, endsAt: 8 } : { points: 21, cap: 30, endsAt: 11 };
}

export function defaultConfig(mode, now = Date.now()) {
  const racket = { count: 2, first: 0, games: 6, tbAt: 6, tbPoints: 7, bestOf: 3, finalSet: 'same', finalPoints: 10 };
  switch (mode) {
    case 'padel': return { mode, ...racket, deuce: 'golden' };
    case 'tennis': return { mode, ...racket, deuce: 'adv' };
    case 'badminton': return { mode, count: 2, first: 0, bestOf: 3, winBy2: true, ...badmintonFormat(now >= BADMINTON_15_FROM ? 15 : 21) };
    case 'pool': return { mode, count: 2, first: 0, target: 5, breaks: 'alternate' };
    case 'magic': return { mode, count: 4, start: 40, step: 1, negatives: true, poison: 10, commander: 21 };
    default: return { mode: 'plain', count: 2, start: 0, step: 1, target: 0, winBy2: false, negatives: true };
  }
}

export function init(config) {
  const s = { config, n: 0, over: false, winner: null, cont: false, note: null };
  if (config.mode === 'plain' || config.mode === 'magic') s.scores = Array(MAX_PLAYERS).fill(config.start);
  if (config.mode === 'magic') {
    s.poison = Array(MAX_PLAYERS).fill(0);
    s.cmd = Array.from({ length: MAX_PLAYERS }, () => Array(MAX_PLAYERS).fill(0)); // cmd[to][from]
  }
  if (config.mode === 'pool') { s.scores = [0, 0]; s.server = config.first; }
  if (config.mode === 'badminton') { s.pts = [0, 0]; s.won = [0, 0]; s.done = []; s.server = config.first; }
  if (isTennis(config.mode)) {
    s.pts = [0, 0]; s.games = [0, 0]; s.won = [0, 0]; s.done = []; s.server = config.first; s.tb = null;
  }
  return s;
}

export const isTennis = (mode) => mode === 'padel' || mode === 'tennis';
const need = (bestOf) => Math.floor(bestOf / 2) + 1;
const isDecider = (s) => s.won[0] + s.won[1] === s.config.bestOf - 1;

export function reduce(prev, e) {
  if (e.t === 'new') return init(e.config);
  if (e.t === 'reset') return init(prev.config);
  const s = structuredClone(prev);
  s.note = null;
  switch (e.t) {
    case 'config': return configure(s, e.config);
    case 'cont': s.over = false; s.winner = null; s.cont = true; return s;
    case 'finish': s.winner = leader(s); s.over = true; return s;
  }
  if (s.over || [e.p, e.to, e.from].some((i) => i >= s.config.count)) return prev;
  const { mode } = s.config;
  if (e.t === 'add' || e.t === 'set') {
    if (!s.scores || mode === 'pool') return prev;
    let v = e.t === 'add' ? s.scores[e.p] + e.d : e.v;
    if (!s.config.negatives) v = Math.max(0, v);
    if (v === s.scores[e.p]) return prev;
    s.scores[e.p] = v;
    s.n++;
    return mode === 'magic' ? checkMagic(s) : checkPlain(s, e.p);
  }
  if (e.t === 'poison' && mode === 'magic') {
    const v = Math.max(0, s.poison[e.p] + e.d);
    if (v === s.poison[e.p]) return prev;
    s.poison[e.p] = v; s.n++;
    return checkMagic(s);
  }
  if (e.t === 'cmd' && mode === 'magic') {
    const v = Math.max(0, s.cmd[e.to][e.from] + e.d);
    const d = v - s.cmd[e.to][e.from];
    if (!d) return prev;
    s.cmd[e.to][e.from] = v;
    s.scores[e.to] -= d; // commander damage is also lost life
    s.n++;
    return checkMagic(s);
  }
  if (e.t === 'point') {
    if (mode === 'pool') return poolFrame(s, e.p);
    if (mode === 'badminton') return badmintonPoint(s, e.p);
    if (isTennis(mode)) return tennisPoint(s, e.p);
  }
  return prev;
}

function configure(s, config) {
  if (config.mode !== s.config.mode) return s;
  const firstChanged = config.first !== s.config.first;
  s.config = config;
  // Changing who starts only makes sense before the first point.
  if (firstChanged && s.n === 0) s.server = config.first;
  if (s.tb != null && !tieBreak(s)) s.tb = null;
  // An untouched game follows a new starting score.
  if (s.scores && s.n === 0 && 'start' in config) s.scores.fill(config.start);
  return s;
}

function win(s, p) { s.over = true; s.winner = p; return s; }

function checkPlain(s, p) {
  const { target, winBy2, count } = s.config;
  if (!target || s.cont || s.scores[p] < target) return s;
  const best = Math.max(...s.scores.slice(0, count).filter((_, i) => i !== p));
  if (winBy2 ? s.scores[p] - best >= 2 : s.scores[p] > best) win(s, p);
  return s;
}

export function isOut(s, p) {
  if (s.config.mode !== 'magic') return false;
  const { poison, commander } = s.config;
  return s.scores[p] <= 0 || (poison > 0 && s.poison[p] >= poison)
    || (commander > 0 && s.cmd[p].some((d) => d >= commander));
}

const alive = (s) => [...Array(s.config.count).keys()].filter((p) => !isOut(s, p));

function checkMagic(s) {
  const left = alive(s);
  if (s.cont || s.config.count < 2 || left.length > 1) return s;
  return win(s, left.length ? left[0] : null);
}

function poolFrame(s, p) {
  s.scores[p]++; s.n++;
  s.server = s.config.breaks === 'winner' ? p : 1 - s.server;
  if (!s.cont && s.config.target && s.scores[p] >= s.config.target) win(s, p);
  return s;
}

function badmintonPoint(s, p) {
  const c = s.config, o = 1 - p;
  s.pts[p]++; s.n++; s.server = p;
  const a = s.pts[p], b = s.pts[o];
  const cap = Math.max(c.cap, c.points);
  const gameWon = a >= c.points && (!c.winBy2 || a - b >= 2 || a >= cap);
  if (gameWon) {
    s.done.push([...s.pts]); s.won[p]++;
    if (s.won[p] >= need(c.bestOf)) return win(s, p);
    s.pts = [0, 0];
    s.note = { won: 'Game', by: p, ends: true };
  } else if (a === c.endsAt && b < c.endsAt) {
    s.note = { interval: true, ends: isDecider(s) };
  }
  return s;
}

// Raw points at which a level score becomes one deciding point.
const deciderAt = (deuce) => (deuce === 'golden' ? 3 : deuce === 'star' ? 5 : Infinity);

// Is the set now being played a match tie-break instead of a full set?
const matchTieBreak = (s) => s.config.finalSet === 'matchtb' && s.config.bestOf > 1 && isDecider(s);

export function tieBreak(s) {
  if (!isTennis(s.config.mode) || s.over) return null;
  const c = s.config;
  if (matchTieBreak(s)) return { to: c.finalPoints, match: true };
  const level = s.games[0] === c.tbAt && s.games[1] === c.tbAt;
  if (!level) return null;
  if (isDecider(s) && c.finalSet === 'long') return null;
  return { to: isDecider(s) && c.finalSet === 'tb10' ? c.finalPoints : c.tbPoints, match: false };
}

function tennisPoint(s, p) {
  const c = s.config, o = 1 - p;
  s.n++;
  const tb = tieBreak(s);
  if (tb) {
    if (s.tb === null) s.tb = s.server; // who served first in this tie-break
    s.pts[p]++;
    const total = s.pts[0] + s.pts[1];
    if (s.pts[p] >= tb.to && s.pts[p] - s.pts[o] >= 2) {
      const first = s.tb, detail = [...s.pts];
      s.tb = null;
      s.server = 1 - first;
      if (tb.match) return setWon(s, p, detail, null);
      s.games[p]++;
      return setWon(s, p, [...s.games], detail);
    }
    // First server serves once, then each side serves two in a row.
    s.server = Math.floor((total + 1) / 2) % 2 ? 1 - s.tb : s.tb;
    if (total % 6 === 0) s.note = { ends: true };
    return s;
  }
  s.pts[p]++;
  const a = s.pts[p], b = s.pts[o];
  if (!(a >= 4 && (a - b >= 2 || (b >= deciderAt(c.deuce) && a > b)))) return s;
  s.pts = [0, 0];
  s.games[p]++;
  s.server = 1 - s.server;
  if (s.games[p] >= c.games && s.games[p] - s.games[o] >= 2) return setWon(s, p, [...s.games], null);
  s.note = { won: 'Game', by: p, ends: (s.games[0] + s.games[1]) % 2 === 1, tieBreak: !!tieBreak(s) };
  return s;
}

function setWon(s, p, score, tbScore) {
  const total = s.games[0] + s.games[1];
  s.done.push(tbScore ? [...score, Math.min(...tbScore)] : score);
  s.won[p]++;
  s.pts = [0, 0];
  if (s.won[p] >= need(s.config.bestOf)) return win(s, p);
  s.games = [0, 0];
  // After an even number of games, ends change after the first game of the next set instead.
  s.note = { won: 'Set', by: p, ends: total % 2 === 1, tieBreak: matchTieBreak(s) };
  return s;
}

export function leader(s) {
  const c = s.config;
  if (s.over) return s.winner;
  let v;
  if (c.mode === 'magic') {
    const left = alive(s);
    if (left.length === 1) return left[0];
    v = s.scores.slice(0, c.count).map((x, i) => (isOut(s, i) ? -Infinity : x));
  } else if (s.scores) v = s.scores.slice(0, c.count);
  else {
    // Compare sets, then games, then points.
    for (const k of ['won', 'games', 'pts']) {
      if (s[k] && s[k][0] !== s[k][1]) return s[k][0] > s[k][1] ? 0 : 1;
    }
    return null;
  }
  const best = Math.max(...v);
  return v.filter((x) => x === best).length === 1 ? v.indexOf(best) : null;
}

// What a panel shows: big text, a small line, and whether this side is serving.
export function view(s, p) {
  const c = s.config;
  if (c.mode === 'plain') return { big: String(s.scores[p]), small: '' };
  if (c.mode === 'magic') return { big: String(s.scores[p]), small: '', out: isOut(s, p), poison: s.poison[p], cmd: Math.max(...s.cmd[p]) };
  const serving = !s.over && s.server === p;
  if (c.mode === 'pool') return { big: String(s.scores[p]), small: `First to ${c.target}`, serving, serveText: 'Breaks' };
  if (c.mode === 'badminton') {
    return {
      big: String(s.over ? s.won[p] : s.pts[p]), small: `Games ${s.won[p]}`, serving,
      serveText: s.pts[p] % 2 ? 'Serve from left' : 'Serve from right',
    };
  }
  const small = `Games ${s.over ? s.done.at(-1)?.[p] ?? s.games[p] : s.games[p]}   Sets ${s.won[p]}`;
  return { big: s.over ? String(s.won[p]) : tennisPoints(s, p), small, serving, serveText: 'Serving' };
}

function tennisPoints(s, p) {
  if (tieBreak(s)) return String(s.pts[p]);
  const a = s.pts[p], b = s.pts[1 - p];
  if (a >= 3 && b >= 3) return a > b ? 'Ad' : '40';
  return ['0', '15', '30', '40'][Math.min(a, 3)];
}

// A short state label, such as "Golden point".
export function status(s) {
  if (!isTennis(s.config.mode) || s.over) return '';
  const tb = tieBreak(s);
  if (tb) return tb.match ? `Match tie-break to ${tb.to}` : `Tie-break to ${tb.to}`;
  const { deuce } = s.config;
  if (s.pts[0] === s.pts[1] && s.pts[0] >= 3) {
    if (s.pts[0] >= deciderAt(deuce)) return deuce === 'star' ? 'Star point' : s.config.mode === 'padel' ? 'Golden point' : 'Deciding point';
    return 'Deuce';
  }
  return '';
}

export function result(s) {
  const c = s.config, sets = s.won;
  let done = s.done ? [...s.done] : [];
  if (s.done && !s.over && (s.games?.some(Boolean) || s.pts.some(Boolean))) done.push([...(s.games ?? s.pts)]);
  return {
    mode: c.mode,
    scores: sets ? [...sets] : s.scores.slice(0, c.count),
    detail: done.map(([a, b, t]) => `${a}-${b}${t === undefined ? '' : ` (${t})`}`).join(', '),
    winner: leader(s),
  };
}

/* ---------- event log ---------- */
const KEEP = 500, FOLD_AT = 800;

export function newLog(config) { return { base: init(config), log: [] }; }
export function replay(m) { return m.log.reduce(reduce, m.base); }

// Adds an event. Returns the new state, or null if the event changed nothing.
export function push(m, state, e) {
  const next = reduce(state, e);
  if (next === state) return null;
  m.log.push(e);
  if (m.log.length > FOLD_AT) m.base = m.log.splice(0, m.log.length - KEEP).reduce(reduce, m.base);
  return next;
}

// Removes the last real action. Rule changes are kept, except those belonging to an undone new game.
export function undo(m) {
  const i = m.log.findLastIndex((e) => e.t !== 'config');
  if (i < 0) return null;
  const e = m.log[i];
  if (e.t === 'new') m.log.length = i;
  else m.log.splice(i, 1);
  return e;
}

export const lastAction = (m) => m.log.findLast((e) => e.t !== 'config') ?? null;
