import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../../docs/js/game.js';

const play = (cfg, seq, s = G.init(cfg)) => [...seq].reduce((a, p) => G.reduce(a, { t: 'point', p: +p }), s);
const cfg = (mode, x = {}, now) => ({ ...G.defaultConfig(mode, now), ...x });
const big = (s) => [G.view(s, 0).big, G.view(s, 1).big];
const G0 = '0000', G1 = '1111';
const sixAll = (G0 + G1).repeat(6);

test('plain: add, set, negatives and floor', () => {
  let s = G.init(cfg('plain'));
  s = G.reduce(s, { t: 'add', p: 0, d: -1 });
  assert.equal(s.scores[0], -1);
  s = G.reduce(s, { t: 'set', p: 1, v: 250 });
  assert.equal(s.scores[1], 250);
  const f = G.init(cfg('plain', { negatives: false }));
  assert.equal(G.reduce(f, { t: 'add', p: 0, d: -1 }), f);
});
test('plain: target, win by 2, keep playing', () => {
  let s = G.init(cfg('plain', { target: 3, winBy2: true }));
  for (const p of [0, 0, 1, 1, 0]) s = G.reduce(s, { t: 'add', p, d: 1 });
  assert.equal(s.over, false);
  s = G.reduce(s, { t: 'add', p: 0, d: 1 });
  assert.deepEqual([s.over, s.winner], [true, 0]);
  assert.equal(G.reduce(s, { t: 'add', p: 1, d: 1 }), s, 'no scoring after the end');
  s = G.reduce(G.reduce(s, { t: 'cont' }), { t: 'add', p: 0, d: 1 });
  assert.equal(s.over, false);
});
test('plain: a hidden sixth player does not block a win; ties have no winner', () => {
  let s = G.init(cfg('plain', { count: 6 }));
  s = G.reduce(s, { t: 'set', p: 5, v: 50 });
  s = G.reduce(s, { t: 'config', config: cfg('plain', { target: 2 }) });
  assert.equal(G.reduce(s, { t: 'add', p: 5, d: 1 }), s, 'hidden players cannot score');
  s = G.reduce(s, { t: 'set', p: 0, v: 2 });
  assert.equal(s.winner, 0);
  assert.equal(G.reduce(G.init(cfg('plain')), { t: 'finish' }).winner, null);
  const ahead = G.reduce(G.init(cfg('plain')), { t: 'add', p: 1, d: 4 });
  assert.equal(G.reduce(ahead, { t: 'finish' }).winner, 1, 'finishing early picks the leader');
});
test('changing the number of players keeps scores', () => {
  let s = G.reduce(G.init(cfg('plain', { count: 4 })), { t: 'add', p: 3, d: 7 });
  s = G.reduce(s, { t: 'config', config: cfg('plain', { count: 2 }) });
  s = G.reduce(s, { t: 'config', config: cfg('plain', { count: 4 }) });
  assert.equal(s.scores[3], 7);
});

test('tennis: points, deuce, advantage', () => {
  const c = cfg('tennis');
  assert.deepEqual(big(play(c, '001')), ['30', '15']);
  assert.equal(G.status(play(c, '000111')), 'Deuce');
  assert.deepEqual(big(play(c, '0001110')), ['Ad', '40']);
  assert.deepEqual(big(play(c, '00011101')), ['40', '40']);
  assert.deepEqual(play(c, '00011100').games, [1, 0]);
});
test('padel: golden point and star point', () => {
  const g = cfg('padel', { deuce: 'golden' });
  assert.equal(G.status(play(g, '000111')), 'Golden point');
  assert.deepEqual(play(g, '0001111').games, [0, 1]);
  const s = cfg('padel', { deuce: 'star' });
  assert.equal(G.status(play(s, '00011101')), 'Deuce');
  assert.equal(G.status(play(s, '0001110101')), 'Star point');
  assert.deepEqual(play(s, '00011101011').games, [0, 1]);
  assert.deepEqual(play(s, '000111011').games, [0, 0], 'advantage after second deuce does not win');
});
test('tennis: sets need two clear games, 7-5 wins', () => {
  const c = cfg('tennis');
  const five = (G0 + G1).repeat(5);
  assert.deepEqual(play(c, five + G0).won, [0, 0]);
  const s = play(c, five + G0 + G0);
  assert.deepEqual([s.won, s.done], [[1, 0], [[7, 5]]]);
});
test('tennis: tie-break score, serve order and ends', () => {
  const c = cfg('tennis');
  let s = play(c, sixAll);
  assert.equal(G.status(s), 'Tie-break to 7');
  assert.equal(s.server, 0);
  const servers = [];
  for (const p of '010101') { servers.push(s.server); s = play(c, p, s); }
  assert.deepEqual(servers, [0, 1, 1, 0, 0, 1]);
  assert.equal(s.note.ends, true, 'change ends after six points');
  s = play(c, '0101', s); // 5-5
  s = play(c, '01', s);   // 6-6
  s = play(c, '0', s);
  assert.deepEqual(s.won, [0, 0], '7-6 is not enough');
  s = play(c, '0', s);
  assert.deepEqual([s.won, s.done], [[1, 0], [[7, 6, 6]]]);
  assert.equal(s.server, 1, 'receiver of the first tie-break point serves the next set');
  assert.equal(s.note.ends, true, '13 games is odd');
});
test('tennis: change ends after odd games; 6-4 waits one game', () => {
  const c = cfg('tennis');
  assert.equal(play(c, G0).note.ends, true);
  assert.equal(play(c, G0 + G0).note.ends, false);
  const s = play(c, (G0 + G1).repeat(4) + G0 + G0);
  assert.deepEqual([s.won, s.note.ends], [[1, 0], false]);
  assert.equal(play(c, G0, s).note.ends, true);
  assert.equal(play(c, G0.repeat(6)).note.ends, false, '6-0 is even');
  assert.equal(play(c, G0 + G1 + G0.repeat(5)).note.ends, true, '6-1 is odd');
});
test('tennis: final set options and match end', () => {
  const sets = G0.repeat(6) + G1.repeat(6);
  const m = cfg('tennis', { finalSet: 'matchtb' });
  let s = play(m, sets);
  assert.equal(G.status(s), 'Match tie-break to 10');
  s = play(m, '0'.repeat(10), s);
  assert.deepEqual([s.over, s.winner, s.done.at(-1)], [true, 0, [10, 0]]);
  const long = play(cfg('tennis', { finalSet: 'long' }), sets + sixAll);
  assert.equal(G.tieBreak(long), null);
  assert.equal(play(long.config, G0 + G0, long).winner, 0);
  assert.equal(G.tieBreak(play(cfg('tennis', { finalSet: 'tb10' }), sets + sixAll)).to, 10);
  assert.equal(play(cfg('tennis'), G0.repeat(12)).winner, 0);
  assert.equal(play(cfg('tennis', { bestOf: 1 }), G0.repeat(6)).winner, 0);
});

test('badminton: format follows the date', () => {
  assert.equal(G.defaultConfig('badminton', Date.UTC(2026, 11, 29)).points, 21);
  assert.equal(G.defaultConfig('badminton', Date.UTC(2027, 0, 4)).points, 15);
});
test('badminton 21: win by 2, cap at 30, winner serves', () => {
  const c = cfg('badminton', G.badmintonFormat(21));
  let s = play(c, '01'.repeat(20));
  s = play(c, '0', s);
  assert.deepEqual(s.won, [0, 0], '21-20 continues');
  s = play(c, '1' + '01'.repeat(8), s); // 29-29
  assert.deepEqual(s.pts, [29, 29]);
  s = play(c, '1', s);
  assert.deepEqual([s.won, s.done, s.server, s.note.ends], [[0, 1], [[29, 30]], 1, true]);
});
test('badminton 15: cap 21, ends at 8 only in the decider', () => {
  const c = cfg('badminton', G.badmintonFormat(15));
  const s = play(c, '01'.repeat(20) + '0');
  assert.deepEqual(s.done, [[21, 20]]);
  assert.equal(play(c, '0'.repeat(8)).note.ends, false);
  assert.equal(play(c, '0'.repeat(8)).note.interval, true);
  const d = play(c, '0'.repeat(15) + '1'.repeat(15) + '0'.repeat(8));
  assert.equal(d.note.ends, true);
  assert.equal(play(c, '0'.repeat(30)).winner, 0);
});

test('pool: race and break order', () => {
  const s = play(cfg('pool', { target: 3 }), '001');
  assert.deepEqual([s.scores, s.server], [[2, 1], 1]);
  assert.equal(play(s.config, '0', s).winner, 0);
  assert.equal(play(cfg('pool', { breaks: 'winner' }), '11').server, 1);
});

test('magic: life, poison, commander damage, last one standing', () => {
  let s = G.init(cfg('magic', { count: 3 }));
  s = G.reduce(s, { t: 'cmd', to: 0, from: 1, d: 5 });
  assert.deepEqual([s.scores[0], s.cmd[0][1]], [35, 5]);
  s = G.reduce(s, { t: 'cmd', to: 0, from: 2, d: 20 });
  assert.equal(G.isOut(s, 0), false, 'damage from different commanders is separate');
  s = G.reduce(s, { t: 'cmd', to: 0, from: 1, d: 16 });
  assert.equal(G.isOut(s, 0), true);
  assert.equal(s.over, false);
  s = G.reduce(s, { t: 'poison', p: 1, d: 10 });
  assert.deepEqual([s.over, s.winner], [true, 2]);
});

test('undo crosses games, sets and a finished match', () => {
  const c = cfg('tennis'), m = G.newLog(c);
  let s = m.base;
  const seen = [s];
  for (const p of G0.repeat(12)) { s = G.push(m, s, { t: 'point', p: +p }); seen.push(s); }
  assert.equal(s.over, true);
  while (seen.length > 1) { seen.pop(); G.undo(m); assert.deepEqual(G.replay(m), seen.at(-1)); }
  assert.equal(G.undo(m), null);
});
test('undo keeps rule changes and restores a reset', () => {
  const m = G.newLog(cfg('plain'));
  let s = G.push(m, m.base, { t: 'add', p: 0, d: 5 });
  s = G.push(m, s, { t: 'config', config: cfg('plain', { target: 50 }) });
  s = G.push(m, s, { t: 'reset' });
  assert.equal(s.scores[0], 0);
  G.undo(m);
  assert.deepEqual([G.replay(m).scores[0], G.replay(m).config.target], [5, 50]);
  G.undo(m);
  assert.deepEqual([G.replay(m).scores[0], G.replay(m).config.target], [0, 50]);
});
test('a very long log is shortened without changing the score', () => {
  const m = G.newLog(cfg('plain'));
  let s = m.base;
  for (let i = 0; i < 3000; i++) s = G.push(m, s, { t: 'add', p: i % 2, d: 1 });
  assert.ok(m.log.length <= 800);
  assert.deepEqual(G.replay(m), s);
  assert.equal(s.scores[0], 1500);
});
