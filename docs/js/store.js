import { MODES, MAX_PLAYERS, defaultConfig, newLog, replay, push, undo, result, lastAction } from './game.js';
import { PALETTE, isColour, colourName } from './colour.js';
import { DEFAULT_LAYOUT, LAYOUTS } from './layout.js';
import { newTimer, reset as resetTimer } from './timer.js';

const KEY = 'flipside.v1.';
const HISTORY_MAX = 300;

export const newBoard = () => ({
  players: PALETTE.slice(0, MAX_PLAYERS).map(([, color]) => ({ name: '', color })),
  layout: { ...DEFAULT_LAYOUT }, facing: false, seats: 'long', swap: false,
});
export const newSettings = () => ({ sound: false, lock: false, angle: 0, motion: 'unknown', seenIntro: false, rules: {}, names: [] });

const plainObject = (v) => v && typeof v === 'object' && !Array.isArray(v);

function fixBoard(b) {
  const d = newBoard();
  if (!plainObject(b)) return d;
  const players = d.players.map((p, i) => ({
    name: typeof b.players?.[i]?.name === 'string' ? b.players[i].name.slice(0, 40) : '',
    color: isColour(b.players?.[i]?.color) ? b.players[i].color : p.color,
  }));
  const layout = { ...d.layout };
  for (const n in layout) if (LAYOUTS[n][b.layout?.[n]]) layout[n] = b.layout[n];
  return { players, layout, facing: !!b.facing, seats: b.seats === 'short' ? 'short' : 'long', swap: !!b.swap };
}

export function createStore(storage) {
  const read = (k) => { try { return JSON.parse(storage.getItem(KEY + k)); } catch { return null; } };
  const write = (k, v) => { try { storage.setItem(KEY + k, JSON.stringify(v)); return true; } catch { return false; } };
  const obj = (k, d) => { const v = read(k); return plainObject(v) ? { ...d, ...v } : d; };
  const list = (k) => { const v = read(k); return Array.isArray(v) ? v.filter(plainObject) : []; };

  const st = {
    board: fixBoard(read('board')),
    settings: obj('settings', newSettings()),
    timer: obj('timer', newTimer()),
    presets: list('presets'),
    history: list('history'),
    match: null, state: null,
    saved: true,
  };
  if (!plainObject(st.settings.rules)) st.settings.rules = {};
  st.settings.names = Array.isArray(st.settings.names) ? st.settings.names.filter((n) => typeof n === 'string') : [];
  try {
    const m = read('match');
    if (!MODES[m.base.config.mode] || !Array.isArray(m.log)) throw 0;
    st.state = replay(m);
    st.match = m;
  } catch {
    st.match = newLog(defaultConfig('plain'));
    st.state = st.match.base;
  }

  const save = (...keys) => { for (const k of keys) st.saved = write(k, st[k]); };

  return Object.assign(st, {
    save,
    dispatch(e) {
      const next = push(st.match, st.state, e);
      if (!next) return false;
      st.state = next;
      save('match');
      return true;
    },
    undo() {
      const e = undo(st.match);
      if (!e) return null;
      st.state = replay(st.match);
      if (e.t === 'new') {
        if (e.board) st.board = e.board;
        if (e.hid) st.history = st.history.filter((x) => x.id !== e.hid);
        save('board', 'history');
      }
      save('match');
      return e;
    },
    // In two-sided games, minus takes back the last point if this side won it.
    canTakeBack(p) {
      const e = lastAction(st.match);
      return !!e && e.t === 'point' && e.p === p;
    },
    configure(patch) {
      const config = { ...st.state.config, ...patch };
      st.dispatch({ t: 'config', config });
      st.settings.rules[config.mode] = config;
      save('settings');
    },
    rulesFor(mode) {
      const d = defaultConfig(mode), kept = st.settings.rules[mode];
      return kept ? { ...d, ...kept, mode, first: d.first } : d;
    },
    // Starts a new game. The old one goes to history if anyone scored, and undo brings it back.
    newGame(config, board = null, now = Date.now()) {
      const hid = st.state.n > 0 ? st.archive(now) : null;
      const before = structuredClone(st.board);
      if (board) { st.board = fixBoard(board); }
      st.dispatch({ t: 'new', config, hid, board: before });
      st.settings.rules[config.mode] = config;
      st.timer = resetTimer(st.timer);
      save('board', 'settings', 'timer');
    },
    archive(now = Date.now()) {
      const id = `${now}-${Math.random().toString(36).slice(2, 7)}`;
      st.history.unshift(st.entry(id, now));
      st.history.length = Math.min(st.history.length, HISTORY_MAX);
      save('history');
      return id;
    },
    entry(id = 'now', now = Date.now()) {
      const { scores, ...rest } = result(st.state);
      return { id, date: now, ...rest, over: st.state.over, players: scores.map((score, i) => ({ name: st.name(i), color: st.board.players[i].color, score })) };
    },
    // Keeps the latest names, newest first, to offer again next time.
    rememberName(name) {
      name = name.trim();
      if (!name) return;
      st.settings.names = [name, ...st.settings.names.filter((n) => n.toLowerCase() !== name.toLowerCase())].slice(0, 12);
      save('settings');
    },
    // Unnamed players are called by their colour, which is what you see on the board.
    name(i) {
      const { name, color } = st.board.players[i];
      if (name.trim()) return name.trim();
      const c = colourName(color), twins = st.board.players.slice(0, st.state.config.count).filter((q) => q.color === color);
      return c && twins.length <= 1 ? c : `Player ${i + 1}`;
    },
    addPreset(name) {
      const { players, layout, facing, seats } = structuredClone(st.board);
      st.presets.push({ id: `${Date.now()}`, name, config: { ...st.state.config }, board: { players, layout, facing, seats, swap: false } });
      save('presets');
    },
  });
}
