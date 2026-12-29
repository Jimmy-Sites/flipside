import { MODES, badmintonFormat, defaultConfig, result } from './game.js';
import { LAYOUTS, panels } from './layout.js';
import { PALETTE, textOn } from './colour.js';
import * as T from './timer.js';
import { share, headline, when } from './share.js';

const MODE_COLOUR = { plain: '#d62f24', padel: '#1c5fe5', tennis: '#ffc21a', badminton: '#0b7f45', pool: '#00a3a3', magic: '#7d32b8' };

export function createMenu(app, ui) {
  const { store, h, icon } = app;
  let root = null, page = null, live = null;

  function close() {
    root?.remove(); root = null; page = null; live = null;
    if (app.uiAngle !== null) { app.uiAngle = null; app.orientUi(); }
  }
  // Shows one sheet. "back" is where the back arrow goes; without it there is only a close button.
  function sheet(id, title, back, body, angle = null) {
    const scroll = page === id ? root?.querySelector('.body')?.scrollTop : 0;
    if (page !== id) app.closeToast();
    close();
    page = id;
    app.uiAngle = angle;
    app.orientUi();
    const content = h('div', { class: 'body' }, body);
    root = h('div', { class: 'scrim', onclick: (e) => { if (e.target === root) close(); } },
      h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('header', null,
          back && h('button', { class: 'icon-button back', 'aria-label': 'Back', onclick: back }, icon('back')),
          h('h2', null, title),
          h('button', { class: 'icon-button', 'aria-label': 'Close', onclick: close }, icon('close'))),
        content));
    ui.append(root);
    if (scroll) content.scrollTop = scroll;
  }

  /* building blocks */
  const button = (text, fn, cls = '') => h('button', { class: `button ${cls}`, onclick: fn }, text);
  const pair = (...kids) => h('div', { class: 'pair' }, kids);
  const go = (label, value, fn, sub) => h('button', { class: 'row', onclick: fn }, h('span', null, label, sub && h('small', null, sub)), value && h('span', { class: 'value' }, value));
  const toggle = (label, on, fn, sub) => h('button', { class: 'row', role: 'switch', 'aria-checked': String(!!on), onclick: () => fn(!on) }, h('span', null, label, sub && h('small', null, sub)), h('span', { class: 'switch' }));
  const choice = (label, options, value, fn, sub) => h('div', { class: 'field' }, label, sub && h('div', { class: 'quiet' }, sub),
    h('div', { class: 'choice', role: 'group', 'aria-label': label }, options.map(([v, text]) => h('button', { 'aria-pressed': String(v === value), onclick: () => fn(v) }, text))));
  function number(label, value, fn, { min = 0, max = 9999, step = 1, show = String, redo, sub } = {}) {
    const set = (v) => fn(Math.min(max, Math.max(min, v)));
    return h('div', { class: 'row' }, h('span', null, label, sub && h('small', null, sub)),
      h('div', { class: 'stepper' },
        h('button', { 'aria-label': `${label}: less`, onclick: () => set(value - step) }, '−'),
        h('button', { class: 'number', 'aria-label': `${label}: ${show(value)}. Tap to type`, onclick: () => keypad({ title: label, value, negative: min < 0, back: redo, actions: [['Done', (v) => { set(v); }]] }) }, show(value)),
        h('button', { 'aria-label': `${label}: more`, onclick: () => set(value + step) }, '+')));
  }

  /* number pad. Our own, so it can face any player whichever way the phone is held. */
  function keypad({ title, value = '', negative, actions, back = null, angle = null, extra = null }) {
    let text = '', fresh = true;
    const out = h('div', { class: 'typed', 'aria-live': 'polite' }, String(value).replace('-', '−'));
    const paint = () => { out.textContent = (text || '0').replace('-', '−'); };
    const press = (k) => {
      if (k === 'sign') text = text.startsWith('-') ? text.slice(1) : `-${text}`;
      else if (k === 'del') text = text.slice(0, -1);
      else if (text.replace('-', '').length < 5) text = (text === '0' ? '' : text) + k;
      fresh = false; paint();
    };
    const read = () => { const n = parseInt(fresh ? value : text, 10); return Number.isFinite(n) ? n : 0; };
    const key = (k, label = k, name = label) => h('button', { onclick: () => press(k), 'aria-label': name }, label);
    sheet('keypad', title, back, [
      out,
      h('div', { class: 'keys' }, '123456789'.split('').map((k) => key(k)), negative ? key('sign', '±', 'Plus or minus') : h('span'), key('0'), key('del', '⌫', 'Delete')),
      pair(actions.map(([label, fn, cls], i) => button(label, () => fn(read()), cls ?? (i === 0 ? 'main' : '')))),
      extra,
    ], angle);
  }

  function typeScore(p, angle) {
    const now = store.state.scores[p];
    const put = (event, d) => { close(); if (d) app.act(event, p, d); };
    keypad({
      title: store.name(p), value: now, negative: store.state.config.negatives, angle,
      extra: button('Change name or colour', players),
      actions: [
        ['Set to', (v) => put({ t: 'set', p, v }, v - now)],
        ['Add', (v) => put({ t: 'add', p, d: v }, v)],
        ['Subtract', (v) => put({ t: 'add', p, d: -v }, -v)],
      ],
    });
  }

  /* first run */
  function intro() {
    const done = () => { store.settings.seenIntro = true; store.save('settings'); close(); };
    sheet('intro', 'Welcome to Flipside', null, [
      h('p', null, 'Tap the top half of a colour to add a point. Tap the bottom half to take one away.'),
      h('p', null, 'Names, colours and everything else are in the small round button in the middle.'),
      app.motionNeedsTap ? [
        h('p', null, 'Scores can turn to stay upright as you turn your phone. Your iPhone will ask for motion access.'),
        button('Turn on auto-rotate', async () => {
          const asked = app.askMotion(); // must run directly in the tap
          done();
          if (!await asked) app.toast('Auto-rotate is off. You can turn scores by hand in Menu, Rotation.');
        }, 'main'),
        button('Not now', done),
      ] : button('Start scoring', done, 'main'),
    ]);
    // Closing any other way also counts as "not now".
    store.settings.seenIntro = true; store.save('settings');
  }

  /* main menu */
  function open() {
    const { config } = store.state, b = store.board;
    const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    sheet('main', 'Menu', null, [
      pair(button('Undo', () => { app.undo(); if (store.state.over) resultScreen(); else open(); }), button('Flip', () => { app.setAngle(store.settings.angle + 180); open(); })),
      h('h3', null, 'New game'),
      h('div', { class: 'modes' }, Object.entries(MODES).map(([m, { label }]) => h('button', {
        class: 'mode', style: { background: MODE_COLOUR[m], color: textOn(MODE_COLOUR[m]) },
        onclick: () => (m === 'plain' ? begin(store.rulesFor('plain')) : setup(m)),
      }, label))),
      h('h3', null, 'This game'),
      h('div', { class: 'rows' },
        go('Names and colours', store.board.players.slice(0, config.count).some((p) => p.name.trim()) ? null : 'Add names', players),
        go('Layout', MODES[config.mode].two ? null : `${config.count} players`, layoutPage),
        go('Rules', MODES[config.mode].label, rules),
        go('Timer', store.timer.on ? 'On' : 'Off', timer),
        go('Who goes first?', null, pickFirst),
        go('Finish game', null, () => { if (store.state.n) { store.dispatch({ t: 'finish' }); resultScreen(); } else app.toast('No one has scored yet'); }),
        go('Reset scores', null, resetPage)),
      h('h3', null, 'App'),
      h('div', { class: 'rows' },
        go('Rotation', store.settings.lock ? 'Locked' : b.facing ? 'Facing players' : null, rotation),
        go('Presets', store.presets.length || null, presets),
        go('Match history', store.history.length || null, history),
        toggle('Tap sounds', store.settings.sound, (v) => { store.settings.sound = v; store.save('settings'); open(); }),
        !standalone && go('Add to home screen', null, install)),
    ]);
  }

  function begin(config, board = null) {
    const saved = store.state.n > 0;
    store.newGame(config, board);
    close();
    app.layout();
    if (saved) app.toast('New game. The last one is in your history.');
  }

  /* rules, shared by "new game" and "change this game" */
  function ruleFields(c, set, redo) {
    const num = (label, key, o) => number(label, c[key], (v) => set({ [key]: v }), { ...o, redo });
    const names = [store.name(0), store.name(1)];
    const first = (label) => choice(label, [[0, names[0]], [1, names[1]]], c.first, (v) => set({ first: v }));
    const off = (v) => (v ? String(v) : 'Off');
    switch (c.mode) {
      case 'padel': case 'tennis': return [
        choice('At 40-40', [['adv', 'Advantage'], ['golden', c.mode === 'padel' ? 'Golden point' : 'Deciding point'], ['star', 'Star point']], c.deuce, (v) => set({ deuce: v }),
          { adv: 'Win two points in a row to take the game.', golden: 'The next point wins the game.', star: 'Two chances at advantage, then one deciding point.' }[c.deuce]),
        choice('Best of', [[1, '1 set'], [3, '3 sets'], [5, '5 sets']], c.bestOf, (v) => set({ bestOf: v })),
        c.bestOf > 1 && choice('Final set', [['same', 'Same as the others'], ['matchtb', 'Match tie-break only'], ['tb10', 'Longer tie-break'], ['long', 'No tie-break']], c.finalSet, (v) => set({ finalSet: v })),
        first('Serves first'),
        num('Games to win a set', 'games', { min: 1, max: 20 }),
        num('Tie-break when games are level at', 'tbAt', { min: 1, max: 20 }),
        num('Tie-break points', 'tbPoints', { min: 1, max: 50 }),
        c.bestOf > 1 && ['matchtb', 'tb10'].includes(c.finalSet) && num('Final tie-break points', 'finalPoints', { min: 1, max: 50 }),
      ];
      case 'badminton': return [
        choice('Format', [[15, '15 points'], [21, '21 points']], c.points, (v) => set(badmintonFormat(v)), '15 is the international format from 4 January 2027. 21 is the one before it.'),
        choice('Best of', [[1, '1 game'], [3, '3 games'], [5, '5 games']], c.bestOf, (v) => set({ bestOf: v })),
        first('Serves first'),
        toggle('Win by 2', c.winBy2, (v) => set({ winBy2: v })),
        num('Points to win a game', 'points', { min: 1, max: 99 }),
        c.winBy2 && num('Points cap', 'cap', { min: 1, max: 199, sub: 'The first side to reach this wins, even by 1' }),
        num('Interval at', 'endsAt', { min: 1, max: 99, sub: 'Also the change of ends in the last game' }),
      ];
      case 'pool': return [
        num('Frames to win', 'target', { min: 0, max: 199, show: off }),
        choice('Who breaks', [['alternate', 'Take turns'], ['winner', 'Winner breaks']], c.breaks, (v) => set({ breaks: v })),
        first('Breaks first'),
      ];
      case 'magic': return [
        num('Players', 'count', { min: 2, max: 6 }),
        choice('Starting life', [[20, '20'], [30, '30'], [40, '40']], c.start, (v) => set({ start: v })),
        num('Exact starting life', 'start', { min: 1, max: 999 }),
        num('Out at poison counters', 'poison', { max: 99, show: off }),
        num('Out at damage from one commander', 'commander', { max: 99, show: off }),
      ];
      default: return [
        num('Players', 'count', { min: 2, max: 6 }),
        num('Winning score', 'target', { show: off, max: 99999 }),
        c.target > 0 && toggle('Win by 2', c.winBy2, (v) => set({ winBy2: v }), 'You must also be 2 ahead of everyone else'),
        num('Starting score', 'start', { min: -9999, max: 99999 }),
        num('Points per tap', 'step', { min: 1, max: 1000 }),
        toggle('Allow scores below zero', c.negatives, (v) => set({ negatives: v })),
      ];
    }
  }

  function setup(mode, draft = store.rulesFor(mode)) {
    const redo = () => setup(mode, draft);
    sheet('setup', `New ${mode === 'magic' ? 'Magic' : MODES[mode].label.toLowerCase()} game`, open, [
      button('Start', () => begin(draft), 'main'),
      h('div', { class: 'rows' }, ruleFields(draft, (patch) => { draft = { ...draft, ...patch }; redo(); }, redo)),
      button('Use the standard rules', () => { draft = defaultConfig(mode); redo(); }),
    ]);
  }

  function rules() {
    sheet('rules', `${MODES[store.state.config.mode].label} rules`, open, [
      h('p', { class: 'quiet' }, 'Changes apply from now on. Your scores stay as they are.'),
      h('div', { class: 'rows' }, ruleFields(store.state.config, (patch) => { store.configure(patch); app.layout(); rules(); }, rules)),
    ]);
  }

  /* players */
  let openPalette = null;
  function players() {
    const { count, mode } = store.state.config, two = MODES[mode].two;
    const playing = store.board.players.slice(0, count), used = playing.map((p) => p.name.trim().toLowerCase());
    const recent = store.settings.names.filter((n) => !used.includes(n.toLowerCase()));
    const rename = (p, name) => { p.name = name; store.save('board'); app.layout(); };
    const setColour = (i, c) => { store.board.players[i].color = c; store.save('board'); app.layout(); };
    sheet('players', 'Names and colours', () => { openPalette = null; open(); }, [
      two && h('p', { class: 'quiet' }, 'For doubles, name each side as a pair, such as Ana & Bo.'),
      Array.from({ length: count }, (_, i) => {
        const p = store.board.players[i];
        const custom = h('input', { type: 'color', value: p.color, 'aria-label': 'Choose any colour' });
        custom.addEventListener('input', () => setColour(i, custom.value));
        custom.addEventListener('change', players);
        const field = h('input', { type: 'text', value: p.name, maxlength: 40, placeholder: store.name(i), 'aria-label': `Name for ${store.name(i)}`, autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done' });
        field.addEventListener('input', () => rename(p, field.value));
        field.addEventListener('change', () => store.rememberName(field.value));
        field.addEventListener('keydown', (e) => { if (e.key === 'Enter') field.blur(); });
        return [
          h('div', { class: 'player' },
            h('button', { class: 'colour', style: { background: p.color, color: textOn(p.color) }, 'aria-label': `Colour for ${store.name(i)}`, onclick: () => { openPalette = openPalette === i ? null : i; players(); } }, String(i + 1)),
            field),
          openPalette === i && h('div', { class: 'palette' },
            PALETTE.map(([name, c]) => h('button', { style: { background: c, color: textOn(c) }, 'aria-label': name, onclick: () => { setColour(i, c); openPalette = null; players(); } }, c === p.color ? '✓' : '')),
            h('label', { class: 'custom' }, 'Custom', custom)),
        ];
      }),
      h('p', { class: 'quiet' }, 'Tap a square to change its colour.'),
      recent.length > 0 && used.includes('') && h('div', null, h('h3', null, 'Recent names'),
        h('p', { class: 'quiet' }, 'Tap one to give it to the next player without a name.'),
        h('div', { class: 'choice' }, recent.map((n) => h('button', { onclick: () => {
          const next = playing.find((p) => !p.name.trim());
          if (next) { rename(next, n); store.rememberName(n); }
          players();
        } }, n)))),
      used.some(Boolean) && button('Clear names', () => { playing.forEach((p) => { store.rememberName(p.name); p.name = ''; }); store.save('board'); app.layout(); players(); }),
      recent.length > 0 && button('Forget recent names', () => { store.settings.names = []; store.save('settings'); players(); }, 'bad'),
    ]);
  }

  /* layout */
  function preview(count, id, name) {
    const b = store.board, a = store.settings.angle;
    const mini = h('div', { class: 'mini', style: { transform: `rotate(${-a}deg)` } },
      panels({ count, layout: id, seats: b.seats, swap: b.swap }).map((r, i) => h('i', { style: {
        left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`,
        background: b.players[i].color, color: textOn(b.players[i].color),
      } }, h('span', { style: { transform: `rotate(${b.facing ? r.out : a}deg)` } }, String(i + 1)))));
    const on = store.state.config.count === count && b.layout[count] === id;
    return h('button', { class: 'preview', 'aria-pressed': String(on), onclick: () => {
      b.layout[count] = id; store.save('board');
      if (store.state.config.count !== count) store.configure({ count });
      app.layout(); layoutPage();
    } }, h('div', { class: 'mini-box' }, mini), name);
  }
  function layoutPage() {
    const { config } = store.state, b = store.board, two = MODES[config.mode].two;
    sheet('layout', 'Layout', open, [
      Object.keys(LAYOUTS).filter((n) => !two || n === '2').map((n) => [
        h('h3', null, `${n} players`),
        h('div', { class: 'previews' }, Object.entries(LAYOUTS[n]).map(([id, l]) => preview(+n, id, l.name))),
      ]),
      config.count === 2 && button('Swap sides', () => { b.swap = !b.swap; store.save('board'); app.layout(); layoutPage(); }),
      h('p', { class: 'quiet' }, 'Shown the way you are holding the phone. Changing layout keeps your scores.'),
    ]);
  }

  /* rotation */
  function rotation() {
    const b = store.board, state = app.motionState();
    const text = {
      on: 'Auto-rotate is on. Scores turn to stay upright. When the phone is flat, they keep the last direction.',
      refused: 'Motion access was refused. To be asked again, close Flipside fully, reopen it, then tap the button below. You can always flip by hand.',
      missing: "This device doesn't share its motion. Use the buttons below.",
    }[state] ?? 'Auto-rotate needs motion access to know which way up the phone is.';
    sheet('rotation', 'Rotation', open, [
      h('p', null, text),
      state !== 'on' && state !== 'missing' && button('Turn on auto-rotate', async () => {
        const ok = await app.askMotion();
        if (page === 'rotation') rotation();
        if (!ok) app.toast('Auto-rotate is still off');
      }, 'main'),
      pair(button('Flip upside down', () => { app.setAngle(store.settings.angle + 180); rotation(); }), button('Quarter turn', () => { app.setAngle(store.settings.angle + 90); rotation(); })),
      h('div', { class: 'rows' },
        toggle('Lock rotation', store.settings.lock, (v) => { store.settings.lock = v; store.save('settings'); rotation(); }, 'Keeps scores the way they are now'),
        toggle('Face each player', b.facing, (v) => { b.facing = v; store.save('board'); app.layout(); rotation(); }, 'For a phone flat on the table. Each score points to its own edge.'),
        b.facing && store.state.config.count === 4 && choice('Players sit along the', [['long', 'Long sides'], ['short', 'Short ends']], b.seats, (v) => { b.seats = v; store.save('board'); app.layout(); rotation(); })),
    ]);
  }

  /* timer */
  function timer() {
    const t = store.timer;
    const put = (patch) => { store.timer = { ...store.timer, ...patch }; store.save('timer'); app.layout(); timer(); };
    const min = Math.floor(t.length / 60), sec = t.length % 60;
    const readout = h('div', { class: 'typed' }, T.clock(t, Date.now()));
    sheet('timer', 'Timer', open, [
      h('div', { class: 'rows' }, toggle('Show timer', t.on, (v) => put(v ? { on: true } : { ...T.pause(t, Date.now()), on: false }), 'Tap it on the scoreboard to start or pause')),
      t.on && [
        readout,
        pair(button(T.running(t) ? 'Pause' : 'Start', () => { app.toggleClock(); timer(); }, 'main'), button('Restart', () => put(T.reset(t)))),
        h('div', { class: 'rows' },
          choice('Direction', [['down', 'Count down'], ['up', 'Count up']], t.dir, (v) => put({ dir: v, alerted: false, ...(v === 'down' && !t.length ? { length: 600 } : {}) })),
          number('Minutes', min, (v) => put({ length: Math.max(v * 60 + sec, t.dir === 'down' ? 5 : 0), alerted: false }), { max: 600, redo: timer }),
          number('Seconds', sec, (v) => put({ length: Math.max(min * 60 + v, t.dir === 'down' ? 5 : 0), alerted: false }), { max: 59, step: 5, redo: timer })),
        h('p', { class: 'quiet' }, t.dir === 'up' ? 'An alert sounds at this time. Set it to 0 for no alert.' : 'An alert sounds at the end.'),
        h('p', { class: 'quiet' }, "Keep Flipside open to hear the alert. If your phone is locked or on silent you may not hear it, but the time stays right."),
      ],
    ]);
    live = t.on ? () => { readout.textContent = T.clock(store.timer, Date.now()); } : null;
  }

  /* who goes first */
  async function pickFirst() {
    close();
    const { count, mode } = store.state.config;
    const chosen = crypto.getRandomValues(new Uint32Array(1))[0] % count;
    const els = [...document.querySelectorAll('.panel')];
    const laps = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 12 - (12 % count) + chosen;
    const start = laps ? 0 : chosen;
    for (let i = start; i <= start + laps; i++) {
      els.forEach((el, k) => el.classList.toggle('pick', k === i % count));
      await new Promise((r) => setTimeout(r, 60 + (laps ? (i / laps) ** 3 * 260 : 0)));
    }
    if (MODES[mode].two && store.state.n === 0) { store.configure({ first: chosen }); app.layout(); document.querySelectorAll('.panel')[chosen].classList.add('pick'); }
    app.toast(`${store.name(chosen)} ${count === 2 || !MODES[mode].two ? 'goes' : 'go'} first`);
    setTimeout(() => document.querySelectorAll('.pick').forEach((el) => el.classList.remove('pick')), 2200);
  }

  function resetPage() {
    sheet('reset', 'Reset scores?', open, [
      h('p', null, 'Every score goes back to the start. This game is not saved to your history. Undo can bring it back.'),
      button('Reset scores', () => { store.dispatch({ t: 'reset' }); close(); app.layout(); }, 'main'),
      button('Keep scores', open),
    ]);
  }

  /* presets */
  function presets() {
    const name = h('input', { type: 'text', maxlength: 40, placeholder: 'Name, such as Friday cards', 'aria-label': 'Preset name', autocomplete: 'off', enterkeyhint: 'done' });
    const add = () => { store.addPreset(name.value.trim() || `${MODES[store.state.config.mode].label}, ${store.state.config.count} players`); presets(); };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
    sheet('presets', 'Presets', open, [
      store.presets.length ? h('div', { class: 'rows' }, store.presets.map((p) => h('div', { class: 'row' },
        h('span', null, p.name, h('small', null, `${MODES[p.config.mode].label}, ${p.config.count} players`)),
        h('button', { class: 'link', onclick: () => begin({ ...p.config }, p.board) }, 'Start'),
        h('button', { class: 'link bad', 'aria-label': `Delete ${p.name}`, onclick: () => { store.presets = store.presets.filter((x) => x !== p); store.save('presets'); presets(); } }, 'Delete'))))
        : h('p', null, 'Save the game you have set up now, then start it again in two taps.'),
      h('h3', null, 'Save this setup'),
      h('p', { class: 'quiet' }, 'Keeps the rules, names, colours and layout. Scores are not included.'),
      name, button('Save preset', add, 'main'),
    ]);
  }

  /* history */
  const people = (e) => e.players.map((p, i) => h('div', { class: 'who' }, h('span', { class: 'dot', style: { background: p.color } }), h('span', null, p.name + (i === e.winner && e.over ? ' (winner)' : '')), h('span', null, String(p.score))));
  const sharer = (e) => ['text', 'image'].map((k) => [k, async () => { const msg = await share(e, k); if (msg) app.toast(msg); }]);
  let confirmAll = false;
  function history() {
    const all = store.history;
    sheet('history', 'Match history', () => { confirmAll = false; open(); }, all.length ? [
      all.map((e) => h('div', { class: 'entry' },
        h('div', { class: 'quiet' }, `${MODES[e.mode].label}, ${when(e.date)}${e.over ? '' : ', not finished'}`),
        people(e), e.detail && h('div', { class: 'quiet' }, e.detail),
        h('div', { class: 'acts' },
          sharer(e).map(([k, fn]) => h('button', { class: 'link', onclick: fn }, `Share ${k}`)),
          h('button', { class: 'link bad', onclick: () => { store.history = all.filter((x) => x !== e); store.save('history'); history(); } }, 'Delete')))),
      confirmAll
        ? pair(button('Delete everything', () => { store.history = []; store.save('history'); confirmAll = false; history(); }, 'bad'), button('Keep', () => { confirmAll = false; history(); }))
        : button('Delete all', () => { confirmAll = true; history(); }, 'bad'),
    ] : h('p', null, 'Games appear here when you finish them or start a new one.'));
  }

  function install() {
    sheet('install', 'Add to home screen', open, [
      h('p', null, 'In Safari, tap the Share button (a square with an arrow pointing up). On newer iPhones it may be behind the ••• button.'),
      h('p', null, 'Choose Add to Home Screen, then tap Add.'),
      h('p', null, 'Open Flipside from its new icon. It fills the whole screen and works without internet. Scores saved in Safari stay in Safari, so do this first.'),
    ]);
  }

  /* Magic counters */
  function counters(p, angle) {
    const s = store.state, c = s.config;
    const line = (label, value, fn) => h('div', { class: 'row' }, h('span', null, label),
      h('div', { class: 'stepper' }, h('button', { 'aria-label': `${label}: less`, onclick: () => fn(-1) }, '−'), h('span', { class: 'number', style: { 'text-align': 'center' } }, String(value)), h('button', { 'aria-label': `${label}: more`, onclick: () => fn(1) }, '+')));
    const send = (event) => { store.dispatch(event); app.layout(); if (store.state.over) resultScreen(); else counters(p, angle); };
    sheet('counters', store.name(p), null, [
      h('div', { class: 'rows' },
        line('Poison', s.poison[p], (d) => send({ t: 'poison', p, d }))),
      h('h3', null, 'Commander damage from'),
      h('div', { class: 'rows' },
        Array.from({ length: c.count }, (_, from) => from !== p && line(store.name(from), s.cmd[p][from], (d) => send({ t: 'cmd', to: p, from, d })))),
      h('p', { class: 'quiet' }, 'Commander damage also takes away life.'),
    ], angle);
  }

  /* end of a match */
  function resultScreen() {
    close();
    page = 'result';
    const e = store.entry(), s = store.state, bg = e.winner === null ? '#e9ecf3' : e.players[e.winner].color;
    const two = MODES[e.mode].two;
    const again = () => { store.newGame(s.config); close(); app.layout(); };
    const [text, image] = sharer(e);
    const buttons = h('div', { class: 'buttons' },
      button('Rematch', again, 'main'),
      // A finished tennis, padel or badminton match has nothing left to play.
      (!two || e.mode === 'pool' || lastWasFinish()) && button('Keep playing', () => { store.dispatch({ t: 'cont' }); close(); app.layout(); }),
      pair(button(lastWasFinish() ? 'Undo finish' : 'Undo last point', () => { app.undo(); close(); }), button('See board', close)),
      pair(button('Share text', text[1]), button('Share image', image[1])),
      button('Menu', open));
    root = h('div', { class: 'result', role: 'dialog', 'aria-modal': 'true', style: { background: bg, color: textOn(bg) } },
      h('div', null, h('h2', null, headline(e)),
        e.players.map((p) => h('div', { class: 'who' }, h('span', { class: 'dot', style: { background: p.color, 'border-color': 'currentColor' } }), h('span', null, p.name), h('span', null, String(p.score)))),
        e.detail && h('p', null, e.detail), buttons));
    ui.append(root);
    // Ignore taps for a moment, so a quick extra score tap can't press a button that just appeared.
    buttons.inert = true;
    setTimeout(() => { buttons.inert = false; }, 700);
  }
  const lastWasFinish = () => store.match.log.at(-1)?.t === 'finish';

  app.refreshMenu = (id) => { if (page === id) ({ rotation })[id]?.(); };
  return { open, close, intro, typeScore, counters, result: resultScreen, tick: () => live?.() };
}
