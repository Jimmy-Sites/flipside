import { createStore } from './store.js';
import { view, status, MODES } from './game.js';
import { panels, hub, hubEffect } from './layout.js';
import { createDetector, norm, isUpperHalf, turnInsets } from './rotation.js';
import { textOn } from './colour.js';
import * as T from './timer.js';
import { h, icon } from './dom.js';
import { sounds, unlock } from './sound.js';
import { createMenu } from './menu.js';

const $ = (id) => document.getElementById(id);
const screenEl = $('screen'), stage = $('stage'), ui = $('ui');
const LONG_PRESS = 550;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

let storage;
try { storage = window.localStorage; storage.getItem('x'); } catch { storage = { getItem: () => null, setItem() { throw 0; } }; }
const store = createStore(storage);
const detector = createDetector(store.settings.angle);
const app = { store, h, icon };

/* ---------- which way is up ---------- */
// How far the browser itself has turned the page. The board is turned back by the same amount, so the
// colours stay on the same part of the phone and nothing is ever rotated twice.
function pageAngle() {
  if (typeof window.orientation === 'number') return norm(window.orientation);
  if (matchMedia('(pointer: coarse)').matches && screen.orientation) return norm(screen.orientation.angle);
  return 0;
}
let page = pageAngle(), size = { w: 0, h: 0 }, insets = [0, 0, 0, 0];
let motionLive = false, lastReading = 0;

const angle = () => store.settings.angle;
app.setAngle = (a) => {
  a = norm(a);
  detector.set(a);
  if (a === store.settings.angle) return;
  store.settings.angle = a;
  store.save('settings');
  layout();
};
app.motionState = () => (motionLive ? 'on' : store.settings.motion);

function onTilt(e) {
  if (e.beta === null || e.gamma === null) return;
  lastReading = e.timeStamp || performance.now();
  if (!motionLive) {
    motionLive = true;
    if (store.settings.motion !== 'granted') { store.settings.motion = 'granted'; store.save('settings'); }
    app.refreshMenu?.('rotation');
  }
  if (store.settings.lock) return;
  const a = detector.feed(e.beta, e.gamma, lastReading);
  if (a !== null) app.setAngle(a);
}
const askable = typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function';
app.motionNeedsTap = askable;
const listen = () => { window.removeEventListener('deviceorientation', onTilt); window.addEventListener('deviceorientation', onTilt); };

// On iPhone this must be called from a tap. Returns true if allowed.
app.askMotion = async () => {
  if (typeof DeviceOrientationEvent === 'undefined') { store.settings.motion = 'missing'; store.save('settings'); return false; }
  if (!askable) { listen(); return true; }
  let answer = 'denied';
  try { answer = await DeviceOrientationEvent.requestPermission(); } catch (err) { if (err?.name === 'NotAllowedError') return false; }
  store.settings.motion = answer === 'granted' ? 'granted' : 'refused';
  store.save('settings');
  if (answer === 'granted') listen();
  return answer === 'granted';
};
let retryMotion = false;
if (!askable) listen();
else if (store.settings.motion === 'granted') {
  // Allowed last time. iPhones may still want a tap after reopening, so try now and again on the first touch.
  DeviceOrientationEvent.requestPermission().then((a) => { if (a === 'granted') listen(); else retryMotion = true; }, () => { retryMotion = true; });
}

/* ---------- sizes ---------- */
function measure() {
  const box = screenEl.getBoundingClientRect(), pad = getComputedStyle($('insets'));
  const was = JSON.stringify([size, insets, page, angle()]);
  size = { w: box.width, h: box.height };
  insets = ['Top', 'Right', 'Bottom', 'Left'].map((s) => parseFloat(pad[`padding${s}`]) || 0);
  const next = pageAngle(), turned = next !== page;
  page = next;
  // Without motion access, follow the phone's own auto-rotate instead.
  if (turned && !motionLive && !store.settings.lock) { detector.set(page); store.settings.angle = page; store.save('settings'); }
  // Phones send many resize events. Redrawing for no reason could drop a finger that is mid-tap.
  if (JSON.stringify([size, insets, page, angle()]) !== was) layout();
}
// Sizes el so that, once turned by deg, it exactly covers the screen.
function orient(el, deg) {
  const side = norm(deg) % 180 === 90;
  const w = side ? size.h : size.w, t = side ? size.w : size.h;
  Object.assign(el.style, { width: `${w}px`, height: `${t}px`, transform: `translate(-50%, -50%) rotate(${deg}deg)` });
  const ins = turnInsets(insets, deg);
  ['t', 'r', 'b', 'l'].forEach((k, i) => el.style.setProperty(`--${k}`, `${ins[i]}px`));
  return { w, h: t, ins };
}
app.uiAngle = null; // set while a pop-up faces one particular player
app.orientUi = () => orient(ui, (app.uiAngle ?? angle()) - page);

/* ---------- board ---------- */
let cells = [];
const canvas = document.createElement('canvas').getContext('2d');
const FONT = getComputedStyle(document.documentElement).getPropertyValue('--font');
const textWidth = (text, weight) => { canvas.font = `${weight} 100px ${FONT}`; return canvas.measureText(text).width / 100; };

app.boardOptions = () => {
  const { count } = store.state.config, b = store.board;
  return { count, layout: b.layout[count], seats: b.seats, swap: b.swap };
};

function layout() {
  if (!size.w) return;
  const box = orient(stage, -page);
  const { count, mode } = store.state.config;
  const rects = panels({ ...app.boardOptions(), wide: box.w > box.h });
  const typing = mode === 'plain' || mode === 'magic';
  held.forEach(release);
  const wide = box.w > box.h, spot = hub({ ...app.boardOptions(), facing: store.board.facing, angle: wide ? angle() + 90 : angle() }), at = wide ? { x: spot.y, y: spot.x } : spot;
  const long = store.timer.on ? (store.timer.length >= 3600 ? 86 : 70) : 26, flat = angle() % 180 === 0;
  const half = { w: flat ? long : 26, h: flat ? 26 : long };
  cells = rects.map((q, p) => {
    const { color } = store.board.players[p], ink = textOn(color);
    const turn = store.board.facing ? q.out : angle();
    const W = q.w * box.w, H = q.h * box.h;
    const side = turn % 180 !== 0, fw = side ? H : W, fh = side ? W : H;
    // Keep text clear of the notch and rounded corners on the edges this panel touches.
    const button = hubEffect(q, at, half, turn);
    const near = [q.y < .01, q.x + q.w > .99, q.y + q.h > .99, q.x < .01].map((edge, i) => (edge ? box.ins[i] : 0) + (button.pad[i] || 8));
    const pad = turnInsets(near, turn);
    const c = { p, turn, mode, w: fw - pad[1] - pad[3], h: fh - pad[0] - pad[2] };
    if (button.beside) {
      const { along, reach, half: tall } = button.beside, middle = pad[0] + c.h / 2;
      c.beside = { gap: Math.max(0, Math.abs(along * fh - middle) - tall - 4), width: fw - 2 * reach - 8 };
    }
    // In wide, short panels the counters button moves to the corner away from the menu, leaving room for a big score.
    const mx = at.x - q.x - q.w / 2, my = at.y - q.y - q.h / 2;
    c.corner = mode === 'magic' && c.w > c.h * 1.4;
    const menuOnRight = { 0: mx, 90: my, 180: -mx, 270: -my }[turn] > 0;
    c.up = h('i', { class: 'half up' }); c.down = h('i', { class: 'half down' });
    c.name = h('div', { class: 'name' }); c.serve = h('div', { class: 'serve' });
    c.big = h('div', { class: 'big' }); c.small = h('div', { class: 'small' }); c.state = h('div', { class: 'small' });
    c.delta = h('div', { class: 'delta' });
    if (mode === 'magic') c.counters = h('button', { class: `counters${c.corner ? (menuOnRight ? ' corner left' : ' corner right') : ''}`, onclick: () => app.menu.counters(p, turn) });
    c.face = h('div', { class: 'face', style: { width: `${fw}px`, height: `${fh}px`, transform: `translate(-50%, -50%) rotate(${turn}deg)`, '--chip': ink === '#ffffff' ? 'rgb(255 255 255 / .2)' : 'rgb(20 26 43 / .13)' } },
      c.up, c.down,
      h('div', { class: 'inner', style: { inset: pad.map((v) => `${v}px`).join(' ') } },
        h('div', { class: 'top' }, h('span', { class: 'hint' }, icon('plus', 20)), c.name, c.serve),
        c.big,
        h('div', { class: 'bottom' }, c.state, c.small, c.counters, h('span', { class: 'hint' }, icon('minus', 20))),
        c.delta));
    c.el = h('section', {
      class: 'panel', tabindex: 0, 'data-p': p, role: 'group',
      style: { left: `${q.x * 100}%`, top: `${q.y * 100}%`, width: `${q.w * 100}%`, height: `${q.h * 100}%`, background: color, color: ink },
      onkeydown: (e) => { const up = e.key === 'ArrowUp'; if (e.target === c.el && (up || e.key === 'ArrowDown')) { e.preventDefault(); score(p, up); } },
    }, c.face);
    // A thin gap between neighbours, but nothing around the outside edge.
    c.el.style.boxShadow = 'inset 0 0 0 1.5px #141a2b';
    return c;
  });
  clockEl = null;
  hubEl = h('div', { class: 'hub', style: { left: `${at.x * 100}%`, top: `${at.y * 100}%`, transform: `translate(-50%, -50%) rotate(${angle()}deg)` } },
    h('button', { class: 'menu-button', 'aria-label': 'Menu', onclick: () => app.menu.open() }, icon('menu', 22)),
    store.timer.on && (clockEl = h('button', { class: 'clock', onclick: toggleClock })));
  stage.replaceChildren(...cells.map((c) => c.el), hubEl);
  app.orientUi();
  update();
  tick();
}
let hubEl = null, clockEl = null;

function update() {
  const s = store.state;
  for (const c of cells) {
    const v = view(s, c.p), typed = store.board.players[c.p].name.trim();
    const label = status(s), few = Math.min(c.w, c.h);
    const nameSize = Math.max(14, Math.min(30, few * .09)), smallSize = Math.max(13, Math.min(24, few * .06));
    c.name.textContent = typed; c.name.hidden = !typed; c.name.style.fontSize = `${nameSize}px`;
    c.serve.textContent = v.serving ? v.serveText : ''; c.serve.style.display = v.serving ? '' : 'none'; c.serve.style.fontSize = `${smallSize}px`;
    c.small.textContent = v.small; c.small.style.fontSize = `${smallSize}px`;
    c.state.textContent = label; c.state.style.fontSize = `${smallSize}px`;
    c.delta.style.fontSize = `${Math.max(18, nameSize)}px`;
    if (c.counters) {
      const bits = [v.poison && `Poison ${v.poison}`, v.cmd && `Commander ${v.cmd}`].filter(Boolean);
      c.counters.textContent = v.out ? 'Out' : bits.join(', ') || 'Counters';
    }
    c.el.classList.toggle('out', !!v.out);
    const two = !!MODES[c.mode].two;
    const topBlock = 20 + (typed ? nameSize * 1.2 : 0) + (two ? smallSize * 1.3 : 0);
    const bottomBlock = 20 + (v.small ? smallSize * 1.25 : 0) + (label ? smallSize * 1.25 : 0) + (c.counters && !c.corner ? 36 : c.corner ? 18 : 0);
    const room = c.h - 2 * Math.max(topBlock, bottomBlock) - 10;
    const widest = Math.max(textWidth(v.big.replace(/\d/g, '0'), 900), textWidth('00', 900));
    let px = Math.min(room / .74, (c.w * .92) / widest);
    // Next to the menu button, stay either clear above and below it or narrow enough to fit beside it.
    if (c.beside) px = Math.min(px, Math.max((2 * c.beside.gap) / .74, c.beside.width / widest));
    c.big.style.fontSize = `${Math.floor(Math.max(24, px))}px`;
    c.big.textContent = v.big;
    c.el.setAttribute('aria-label', `${store.name(c.p)}: ${v.big}${v.serving ? `, ${v.serveText}` : ''}. ${v.small}`);
  }
  $('say').textContent = cells.map((c) => `${store.name(c.p)} ${c.big.textContent}`).join(', ');
}
app.layout = layout;

/* ---------- scoring ---------- */
const deltas = new Map();
function showDelta(p, d) {
  const el = cells[p]?.delta, was = deltas.get(p);
  if (!el) return;
  clearTimeout(was?.timer);
  const total = (was?.total ?? 0) + d;
  deltas.set(p, { total, timer: setTimeout(() => { deltas.delete(p); cells[p]?.delta.classList.remove('show'); }, 1500) });
  el.textContent = total > 0 ? `+${total}` : String(total).replace('-', '−');
  el.classList.toggle('show', total !== 0);
}
function feedback(p, up) {
  const c = cells[p];
  if (!c) return;
  if (store.settings.sound) sounds[up ? 'up' : 'down']();
  if (calm.matches || !c.big.animate) return;
  (up ? c.up : c.down).animate([{ opacity: .38 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' });
  c.big.animate([{ transform: `scale(${up ? 1.08 : .93})` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
}

function score(p, up) {
  const { config, over } = store.state;
  if (over) { app.menu.result(); return; }
  if (MODES[config.mode].two) {
    if (up) { store.dispatch({ t: 'point', p }); feedback(p, true); after(); return; }
    // Minus takes back the last point if this side won it. Anything older needs Undo.
    if (store.canTakeBack(p)) { store.undo(); feedback(p, false); closeToast(); update(); } else app.toast(`${store.name(p)} didn't win the last point. Use Undo in the menu.`);
    return;
  }
  app.act({ t: 'add', p, d: up ? config.step : -config.step }, p, up ? config.step : -config.step);
}
// Applies a score change and shows it.
app.act = (event, p, d) => {
  const changed = store.dispatch(event);
  if (changed && d) showDelta(p, d);
  feedback(p, d >= 0);
  if (changed) after();
  return changed;
};
function after() {
  update();
  const { state: s } = store;
  if (!store.saved) app.toast("This phone's storage is full or blocked, so scores won't be kept after you close the app.");
  if (s.over) { closeToast(); if (store.settings.sound) sounds.win(); app.menu.result(); return; }
  const n = s.note;
  if (!n) { closeToast('note'); return; }
  const text = [
    n.won && `${n.won} to ${store.name(n.by)}.`,
    n.interval && 'Interval, 60 seconds.',
    n.tieBreak && 'Tie-break next.',
    n.ends && 'Change ends.',
  ].filter(Boolean).join(' ');
  if (text) app.toast(text, { kind: 'note', stay: n.ends, action: n.ends && ['Swap sides on screen', () => { store.board.swap = !store.board.swap; store.save('board'); layout(); }] });
}
app.undo = () => {
  const e = store.undo();
  closeToast();
  layout();
  if (!e) app.toast('Nothing to undo');
  return e;
};

/* ---------- touches ---------- */
const held = new Map();
function release(t, id) { clearTimeout(t.timer); t.half?.classList.remove('held'); held.delete(id); }

stage.addEventListener('pointerdown', (e) => {
  unlock();
  if (e.button > 0 || e.target.closest('button')) return;
  const el = e.target.closest('.panel');
  if (!el) return;
  const c = cells[+el.dataset.p], box = el.getBoundingClientRect();
  const up = isUpperHalf(e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2, c.turn - page);
  const t = { p: c.p, up, half: up ? c.up : c.down, x: e.clientX, y: e.clientY };
  t.half.classList.add('held');
  if ((c.mode === 'plain' || c.mode === 'magic') && !store.state.over) {
    t.timer = setTimeout(() => { release(t, e.pointerId); app.menu.typeScore(c.p, c.turn); }, LONG_PRESS);
  }
  held.set(e.pointerId, t);
});
window.addEventListener('pointerup', (e) => {
  const t = held.get(e.pointerId);
  if (!t) return;
  release(t, e.pointerId);
  // A swipe is not a tap.
  if (Math.hypot(e.clientX - t.x, e.clientY - t.y) < 45) score(t.p, t.up);
});
window.addEventListener('pointercancel', (e) => { const t = held.get(e.pointerId); if (t) release(t, e.pointerId); });
// Stops Safari zooming, showing the text magnifier or sending a second click.
for (const type of ['touchstart', 'touchend', 'touchmove']) {
  stage.addEventListener(type, (e) => { if (e.cancelable && !e.target.closest('button')) e.preventDefault(); }, { passive: false });
}
for (const type of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu', 'selectstart', 'dragstart']) {
  document.addEventListener(type, (e) => { if (!e.target.closest?.('input')) e.preventDefault(); }, { passive: false });
}
document.addEventListener('touchend', () => {
  unlock(); wake();
  if (retryMotion) {
    retryMotion = false;
    app.askMotion().then((ok) => { if (!ok) app.toast('Auto-rotate is off. Turn it on in Menu, Rotation.'); });
  }
}, { passive: true });

/* ---------- messages ---------- */
let toast = null;
function closeToast(kind) { if (toast && (!kind || toast.kind === kind)) { clearTimeout(toast.timer); toast.el.remove(); toast = null; } }
app.closeToast = () => closeToast();
app.toast = (text, { kind = 'info', stay = false, action = null } = {}) => {
  closeToast();
  const el = h('div', { class: `toast${action ? '' : ' pass'}`, role: 'status' }, h('span', null, text),
    action && h('button', { onclick: () => { closeToast(); action[1](); } }, action[0]));
  ui.append(el);
  toast = { el, kind, timer: setTimeout(() => closeToast(), stay ? 12000 : 3500) };
};

/* ---------- timer ---------- */
function toggleClock() {
  const now = Date.now(), t = store.timer;
  if (T.ended(t, now)) store.timer = T.reset(t);
  else store.timer = T.running(t) ? T.pause(t, now) : T.start(t, now);
  store.save('timer'); tick();
}
app.toggleClock = toggleClock;
function tick() {
  const t = store.timer, now = Date.now();
  if (clockEl) {
    const text = T.clock(t, now);
    if (clockEl.textContent !== text) clockEl.textContent = text;
    clockEl.classList.toggle('paused', !T.running(t));
    clockEl.setAttribute('aria-label', `Timer ${text}, ${T.running(t) ? 'running. Tap to pause' : 'paused. Tap to start'}`);
  }
  if (t.on && T.running(t) && !t.alerted && T.ended(t, now)) {
    store.timer = { ...T.pause(t, now), alerted: true };
    store.save('timer');
    sounds.alarm();
    app.toast("Time's up", { stay: true });
    hubEl?.classList.add('alarm');
    clockEl?.classList.add('paused');
  }
  app.menu?.tick?.();
}
app.tick = tick;
setInterval(tick, 250);

/* ---------- keep the screen on ---------- */
let lock = null, asking = false;
async function wake() {
  if (lock || asking || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
  asking = true;
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { /* not allowed right now; the next touch tries again */ }
  asking = false;
}

/* ---------- start ---------- */
app.menu = createMenu(app, ui);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { wake(); measure(); tick(); } });
new ResizeObserver(measure).observe(screenEl);
for (const type of ['orientationchange', 'resize']) window.addEventListener(type, () => { measure(); setTimeout(measure, 300); });
screen.orientation?.addEventListener?.('change', measure);
// First run or a different way up since last time: start from the direction the page is showing.
if (!store.settings.lock && store.settings.motion !== 'granted') { store.settings.angle = page; detector.set(page); }
measure();
wake();
if (store.state.over) app.menu.result();
else if (!store.settings.seenIntro) app.menu.intro();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch(() => {});
}
