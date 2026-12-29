import test from 'node:test';
import assert from 'node:assert/strict';
import { LAYOUTS, panels, hub } from '../../docs/js/layout.js';
import { createDetector, isUpperHalf, turnInsets } from '../../docs/js/rotation.js';
import { PALETTE, textOn, contrast } from '../../docs/js/colour.js';
import * as T from '../../docs/js/timer.js';
import { createStore } from '../../docs/js/store.js';
import { defaultConfig } from '../../docs/js/game.js';

const memory = (d = {}) => ({ d, getItem: (k) => d[k] ?? null, setItem(k, v) { d[k] = v; } });

test('every layout fills the screen exactly with no overlap', () => {
  for (const n in LAYOUTS) for (const id in LAYOUTS[n]) for (const wide of [false, true]) {
    const p = panels({ count: +n, layout: id, wide });
    assert.equal(p.length, +n);
    assert.ok(Math.abs(p.reduce((a, r) => a + r.w * r.h, 0) - 1) < 1e-9);
    for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) {
      const x = (i + .37) / 40, y = (j + .41) / 40;
      assert.equal(p.filter((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h).length, 1);
    }
  }
});
test('facing panels point outwards', () => {
  assert.deepEqual(panels({ count: 2, layout: 'rows' }).map((r) => r.out), [180, 0]);
  assert.deepEqual(panels({ count: 6, layout: 'six' }).map((r) => r.out), [90, 90, 90, 270, 270, 270]);
  assert.deepEqual(panels({ count: 4, layout: 'grid', seats: 'short' }).map((r) => r.out), [180, 180, 0, 0]);
  assert.deepEqual(hub({ count: 6 }), { x: .5, y: 1 / 3 });
  assert.deepEqual(hub({ count: 2, layout: 'rows', angle: 90 }), { x: .22, y: .5 });
});

const hold = (d, b, g, from, ms = 800) => { let out = null; for (let t = from; t <= from + ms; t += 16) out = d.feed(b, g, t) ?? out; return out; };
test('detects all four directions', () => {
  const d = createDetector(0);
  assert.equal(hold(d, 80, 0, 0), null);
  assert.equal(hold(d, 5, -75, 1000), 90);
  assert.equal(hold(d, -80, 0, 2000), 180);
  assert.equal(hold(d, 5, 75, 3000), 270);
  assert.equal(hold(d, 60, 0, 4000), 0);
});
test('keeps the last direction when flat', () => {
  const d = createDetector(0);
  hold(d, 5, -75, 0);
  assert.equal(hold(d, 3, 2, 1000, 3000), null);
  assert.equal(hold(d, 15, 10, 5000, 3000), null);
  assert.equal(d.angle, 90);
});
test('does not flicker on the diagonal or on a quick shake', () => {
  const d = createDetector(0);
  hold(d, 80, 0, 0);
  let changes = 0;
  for (let t = 1000; t < 6000; t += 16) if (d.feed(40 + 8 * Math.sin(t / 90), -48 + 8 * Math.cos(t / 70), t) !== null) changes++;
  assert.ok(changes <= 1);
  const e = createDetector(0);
  hold(e, 80, 0, 0);
  assert.equal(hold(e, 5, -75, 1000, 120), null);
  assert.equal(hold(e, 80, 0, 1150), null);
});
test('a manual flip survives until the phone really turns', () => {
  const d = createDetector(0);
  hold(d, 80, 0, 0);
  d.set(180);
  // Same physical direction: must not snap straight back.
  assert.equal(hold(d, 80, 0, 1000, 3000), null);
  assert.equal(d.angle, 180);
  assert.equal(hold(d, 5, -75, 5000), 90);
});
test('tap halves turn with the text', () => {
  assert.equal(isUpperHalf(0, -5, 0), true);
  assert.equal(isUpperHalf(5, 0, 90), true);
  assert.equal(isUpperHalf(0, 5, 180), true);
  assert.equal(isUpperHalf(-5, 0, 270), true);
  assert.equal(isUpperHalf(5, 0, -90), false);
});
test('safe areas follow the turned box', () => {
  assert.deepEqual(turnInsets([1, 2, 3, 4], 0), [1, 2, 3, 4]);
  assert.deepEqual(turnInsets([1, 2, 3, 4], -90), [4, 1, 2, 3]);
});
test('text is readable on every palette colour and awkward custom ones', () => {
  for (const c of [...PALETTE.map((p) => p[1]), '#777777', '#000000', '#ffffff', '#ff0000']) assert.ok(contrast(c, textOn(c)) >= 4, c);
});
test('timer', () => {
  let t = { ...T.newTimer(), length: 90 };
  assert.equal(T.clock(t, 0), '1:30');
  t = T.start(t, 1000);
  assert.equal(T.clock(t, 11000), '1:20');
  t = T.pause(t, 11000);
  assert.equal(T.clock(t, 99000), '1:20');
  t = T.start(t, 100000);
  assert.equal(T.ended(t, 180000), true);
  assert.equal(T.clock(t, 999000), '0:00');
  assert.equal(T.clock({ ...T.newTimer(), dir: 'up', length: 0, elapsed: 3725 }, 0), '1:02:05');
});
test('store: everything survives reopening', () => {
  const mem = memory(), a = createStore(mem);
  a.dispatch({ t: 'add', p: 0, d: 7 });
  a.board.players[0].name = 'Ana'; a.save('board');
  const b = createStore(mem);
  assert.equal(b.state.scores[0], 7);
  assert.equal(b.name(0), 'Ana');
  b.undo();
  assert.equal(createStore(mem).state.scores[0], 0);
});
test('store: damaged data falls back safely', () => {
  for (const bad of ['{', 'null', '[]', '{"base":{}}', '5']) {
    const s = createStore(memory({ 'flipside.v1.match': bad, 'flipside.v1.board': bad, 'flipside.v1.history': bad, 'flipside.v1.settings': bad, 'flipside.v1.timer': bad }));
    assert.equal(s.state.scores[0], 0);
    assert.equal(s.board.players.length, 6);
  }
});
test('store: a new game archives the old one and undo brings it back', () => {
  const s = createStore(memory());
  s.dispatch({ t: 'add', p: 1, d: 3 });
  s.board.players[1].name = 'Bo';
  s.newGame(defaultConfig('padel'));
  assert.equal(s.history.length, 1);
  assert.deepEqual([s.history[0].winner, s.history[0].players[1].name], [1, 'Bo']);
  s.newGame(defaultConfig('pool'));
  assert.equal(s.history.length, 1, 'an untouched game is not saved');
  s.undo(); s.undo();
  assert.deepEqual([s.state.config.mode, s.state.scores[1], s.history.length], ['plain', 3, 0]);
});
test('store: full storage does not crash', () => {
  const s = createStore({ getItem: () => null, setItem() { throw new Error('full'); } });
  assert.equal(s.dispatch({ t: 'add', p: 0, d: 1 }), true);
  assert.equal(s.saved, false);
});
