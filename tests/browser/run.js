// Real-browser tests. Usage: node tests/browser/run.js [webkit|chromium] [--url=https://...] [--only=words]
// Tests are independent (each has its own browser profile), so several run at once.
import { webkit, chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { spawnSync } from 'node:child_process';
import { serve } from '../../tools/serve.js';
import { LAYOUTS } from '../../docs/js/layout.js';
import { defaultConfig, init } from '../../docs/js/game.js';

const arg = process.argv.slice(2), urlArg = arg.find((a) => a.startsWith('--url='))?.slice(6);
const engines = Object.entries({ webkit, chromium }).filter(([n]) => !arg.some((a) => a === 'webkit' || a === 'chromium') || arg.includes(n));
const only = arg.find((a) => a.startsWith('--only='))?.slice(7);
// WebKit's taps are slower, so it gets more workers.
const atOnce = (engine) => Math.max(2, Math.min(engine === 'webkit' ? 4 : 3, Math.floor(availableParallelism() / 4) + (engine === 'webkit' ? 1 : -1)));
const server = urlArg ? null : await serve(0);
const URL_ = urlArg ?? `http://localhost:${server.address().port}/flipside/`;
const shots = new URL('../screenshots/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1').replaceAll('%20', ' ');
mkdirSync(shots, { recursive: true });
let failed = 0, passed = 0;
const SIZES = { small: [320, 568], se: [375, 667], iphone: [393, 852], max: [440, 956] };

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const started = Date.now();
for (const [engine, type] of engines) {
  // Opens the app. page: how far the browser has turned the page. motion: what the permission request answers.
  async function launchPage(browser, { size = 'iphone', page: turned = 0, motion = null, data = {}, intro = false, sw = false, light = false, url = URL_ } = {}) {
    const [w, h] = SIZES[size], side = turned % 180 !== 0;
    // Profiles are shared, because WebKit on Windows leaves a helper process behind for each one.
    // Each check still gets a new page, and starts by wiping everything the last one saved.
    const key = sw ? 'offline' : light ? 'light' : 'full';
    const pool = browser.profiles ??= {};
    const ctx = await (pool[key] ??= browser.newContext({ hasTouch: true, isMobile: true, deviceScaleFactor: light ? 1 : 2, reducedMotion: light ? 'reduce' : 'no-preference', serviceWorkers: sw ? 'allow' : 'block' }));
    const p = await ctx.newPage();
    await p.setViewportSize(side ? { width: h, height: w } : { width: w, height: h });
    await p.addInitScript(({ turned, motion, data, intro }) => {
      window.__turn = turned;
      Object.defineProperty(window, 'orientation', { configurable: true, get: () => window.__turn });
      if (motion) {
        window.DeviceOrientationEvent = class extends Event {};
        window.__asked = 0;
        window.DeviceOrientationEvent.requestPermission = () => { window.__asked++; return Promise.resolve(motion); };
      }
      if (!sessionStorage.getItem('test')) {
        sessionStorage.setItem('test', '1');
        localStorage.clear();
        if (!intro) data = { ...data, settings: { seenIntro: true, ...data.settings } };
        for (const k in data) localStorage.setItem(`flipside.v1.${k}`, JSON.stringify(data[k]));
      }
    }, { turned, motion, data, intro });
    p.errors = [];
    p.on('pageerror', (e) => p.errors.push(String(e)));
    p.on('console', (m) => { if (m.type() === 'error') p.errors.push(m.text()); });
    await p.goto(url);
    await p.waitForSelector('.panel');
    // The screenshot tool adds its own style, which the app's security policy rightly blocks in WebKit. Ignore only that.
    p.shot = async (name) => { const n = p.errors.length; await p.screenshot({ path: `${shots}${engine}-${name}.png` }); await p.waitForTimeout(30); p.errors = [...p.errors.slice(0, n), ...p.errors.slice(n).filter((e) => !/Refused to apply a stylesheet/.test(e))]; };
    return p;
  }
  const done = async (p) => { assert.deepEqual(p.errors, []); await p.close(); };
  const match = (mode, x = {}, s = {}) => ({ base: { ...init({ ...defaultConfig(mode), ...x }), ...s }, log: [] });
  const scores = (p) => p.$$eval('.big', (e) => e.map((x) => x.textContent));
  const tapMid = async (p, loc) => { const b = await loc.boundingBox(); await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
  const hint = (p, i, sign) => p.locator(`.panel[data-p="${i}"] .${sign > 0 ? 'top' : 'bottom'} .hint`);
  const btn = (p, name, exact = true) => p.getByRole('button', { name, exact });
  const menu = async (p) => { await btn(p, 'Menu').tap(); await p.waitForSelector('.sheet'); };
  const tilt = (p, beta, gamma, ms = 700) => p.evaluate(async ([beta, gamma, ms]) => {
    const end = performance.now() + ms;
    while (performance.now() < end) { const e = new Event('deviceorientation'); e.beta = beta; e.gamma = gamma; window.dispatchEvent(e); await new Promise((r) => setTimeout(r, 16)); }
  }, [beta, gamma, ms]);
  const turnOf = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('flipside.v1.settings')).angle);
  // How far something is turned on screen, worked out from the page itself.
  const onScreen = (p, sel) => p.$eval(sel, (el) => { let a = 0; for (let e = el; e; e = e.parentElement) { const t = getComputedStyle(e).transform; if (t !== 'none') { const m = new DOMMatrix(t); a += Math.atan2(m.b, m.a) * 180 / Math.PI; } } return ((Math.round(a) % 360) + 360) % 360; });

  const queue = [];
  const test = (name, fn) => { if (!only || new RegExp(only).test(name)) queue.push([name, fn]); };
  const runOne = async (browser, [name, fn]) => {
    const t0 = Date.now(), took = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
    try { await Promise.race([fn((o) => launchPage(browser, o)), pause(60000).then(() => { throw new Error('Took longer than 60 seconds'); })]); passed++; console.log(`  ok   ${engine}: ${name} (${took()})`); } catch (e) { failed++; console.log(`  FAIL ${engine}: ${name}\n       ${String(e.stack).split('\n').slice(0, 6).join('\n       ')}`); }
  };

  for (const turned of [0, 90, 180, -90]) for (const n in LAYOUTS) for (const id in LAYOUTS[n]) test(`tap zones: ${n} players, ${id} layout, every direction, page turned ${turned}`, async (open) => {
    let checks = 0;
    {
      {
        for (const facing of [false, true]) for (const angle of facing ? [0] : [0, 90, 180, 270]) {
          const p = await open({ light: true, page: turned, data: { settings: { lock: true, angle }, match: match('plain', { count: +n }), board: { facing, layout: { [n]: id } } } });
          if (!facing) assert.equal(await onScreen(p, '.big'), ((angle - turned) % 360 + 360) % 360);
          for (let i = 0; i < +n; i++) {
            const before = +(await scores(p))[i];
            await tapMid(p, hint(p, i, 1)); await tapMid(p, hint(p, i, 1));
            assert.equal(+(await scores(p))[i], before + 2, `+ n${n} ${id} angle${angle} page${turned} facing${facing} p${i}`);
            await tapMid(p, hint(p, i, -1)); await tapMid(p, hint(p, i, -1)); await tapMid(p, hint(p, i, -1));
            assert.equal(+(await scores(p))[i], before - 1, `- n${n} ${id} angle${angle} page${turned}`);
            await tapMid(p, hint(p, i, 1));
            checks++;
          }
          await done(p);
        }
      }
    }
    assert.equal(checks, 5 * n);
  });

  for (const size in SIZES) for (const kind of ['plain', 'magic', 'padel']) test(`scores fit with 3 digits, minus signs and long names: ${size} ${kind}`, async (open) => {
    for (const n in LAYOUTS) for (const id in LAYOUTS[n]) for (const angle of [0, 90]) {
      if (kind === 'padel' && n !== '2') continue;
      const players = Array.from({ length: 6 }, () => ({ name: 'Alexandra & Benjamin' }));
      const data = { settings: { lock: true, angle }, board: { players, layout: { [n]: id } }, timer: { on: true }, match: kind === 'padel' ? match('padel', { deuce: 'golden' }, { pts: [3, 3], games: [5, 4], n: 9 }) : match(kind, { count: +n }, { scores: [-888, 888, -100, 200, 777, -999] }) };
      const p = await open({ light: true, size, data });
      const bad = await p.evaluate(() => {
        const out = [], hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        const box = (e) => e.getBoundingClientRect(), hub = box(document.querySelector('.hub'));
        for (const el of document.querySelectorAll('.panel')) {
          const r = box(el), big = box(el.querySelector('.big'));
          if (big.left < r.left || big.right > r.right || big.top < r.top || big.bottom > r.bottom) out.push('score leaves panel');
          if (hit(big, hub)) out.push('hub covers score ' + el.dataset.p);
          for (const s of ['.name', '.hint', '.small', '.serve', '.counters']) for (const x of el.querySelectorAll(s)) if (x.textContent + (s === '.hint' ? 'x' : '') && box(x).width) {
            if (hit(box(x), big)) out.push(`${s} touches score`);
            if (hit(box(x), hub)) out.push(`hub covers ${s} ${el.dataset.p}`);
            const q = box(x); if (q.left < r.left - 1 || q.right > r.right + 1 || q.top < r.top - 1 || q.bottom > r.bottom + 1) out.push(`${s} leaves panel`);
          }
        }
        return out;
      });
      assert.deepEqual(bad, [], `${size} ${kind} n${n} ${id} angle${angle}`);
      await done(p);
    }
  });

  test('fast taps, many fingers, swipes and cancelled touches', async (open) => {
    const p = await open({ data: { match: match('plain', { count: 4 }) } });
    const b = await hint(p, 0, 1).boundingBox();
    for (let i = 0; i < 40; i++) await p.touchscreen.tap(b.x + 5, b.y + 5);
    assert.equal((await scores(p))[0], '40');
    await p.evaluate(() => {
      const send = (type, el, id, dy = 0, dx = 0) => { const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: 'touch', clientX: r.x + r.width * .4 + dx, clientY: r.y + r.height * .2 + dy })); };
      const els = [...document.querySelectorAll('.panel')];
      els.forEach((e, i) => send('pointerdown', e, 10 + i)); els.forEach((e, i) => send('pointerup', e, 10 + i)); // four at once
      send('pointerdown', els[1], 20); send('pointerdown', els[1], 21); send('pointerup', els[1], 20); send('pointerup', els[1], 21); // two fingers
      send('pointerdown', els[2], 30); send('pointerup', els[2], 30, 120); // swipe
      send('pointerdown', els[3], 40); send('pointercancel', els[3], 40);
      send('pointerup', els[3], 40);
    });
    assert.deepEqual(await scores(p), ['41', '3', '1', '1']);
    await done(p);
  });

  test('first open: two taps to score, and it stays saved', async (open) => {
    const p = await open({ intro: true });
    await p.shot(`intro`);
    await p.getByRole('button', { name: 'Close' }).tap();
    await tapMid(p, hint(p, 1, 1));
    assert.deepEqual(await scores(p), ['0', '1']);
    await p.reload(); await p.waitForSelector('.panel');
    assert.deepEqual(await scores(p), ['0', '1']);
    assert.equal(await p.locator('.sheet').count(), 0);
    await done(p);
  });

  test('motion: allow, turn four ways, flat, lock, flip', async (open) => {
    const p = await open({ intro: true, motion: 'granted' });
    assert.equal(await p.evaluate(() => window.__asked), 0, 'never asks without a tap');
    await btn(p, 'Turn on auto-rotate').tap();
    await tilt(p, 80, 0); assert.equal(await turnOf(p), 0);
    for (const [b, g, a] of [[5, -75, 90], [-80, 0, 180], [5, 75, 270], [2, 1, 270], [70, 0, 0]]) { await tilt(p, b, g); assert.equal(await turnOf(p), a, `${b},${g}`); }
    await menu(p); await btn(p, 'Flip').tap();
    assert.equal(await turnOf(p), 180);
    await tilt(p, 70, 0, 900); assert.equal(await turnOf(p), 180, 'flip sticks');
    await tilt(p, 5, -75); assert.equal(await turnOf(p), 90, 'until the phone turns');
    await p.locator('.row', { hasText: 'Rotation' }).tap();
    await p.getByRole('switch', { name: /Lock/ }).tap();
    await tilt(p, 70, 0); assert.equal(await turnOf(p), 90, 'locked');
    await done(p);
  });

  await test("no double rotation when the phone's own auto-rotate is on", async (open) => {
    const p = await open({ motion: 'granted', data: { settings: { motion: 'granted' } } });
    await tilt(p, 5, -75);
    assert.equal(await onScreen(p, '.big'), 90);
    const red = await p.locator('.panel[data-p="0"]').boundingBox();
    assert.ok(red.y === 0 && red.width === 393);
    await p.evaluate(() => { window.__turn = 90; });
    await p.setViewportSize({ width: 852, height: 393 });
    await p.waitForTimeout(500);
    assert.equal(await turnOf(p), 90);
    assert.equal(await onScreen(p, '.big'), 0, 'upright to the reader');
    const r2 = await p.locator('.panel[data-p="0"]').boundingBox();
    assert.ok(Math.abs(r2.x) < 1 && Math.abs(r2.width - 426) < 1 && Math.abs(r2.height - 393) < 1, 'red stays at the top end of the phone');
    await done(p);
  });

  test('motion refused: still works and follows the page', async (open) => {
    const p = await open({ intro: true, motion: 'denied' });
    await btn(p, 'Turn on auto-rotate').tap();
    await p.waitForSelector('.toast');
    await tapMid(p, hint(p, 0, 1));
    assert.equal((await scores(p))[0], '1');
    await p.evaluate(() => { window.__turn = -90; });
    await p.setViewportSize({ width: 852, height: 393 });
    await p.waitForTimeout(500);
    assert.equal(await turnOf(p), 270);
    assert.equal(await onScreen(p, '.big'), 0);
    await menu(p); await p.locator('.row', { hasText: 'Rotation' }).tap();
    assert.match(await p.locator('.sheet').innerText(), /refused/);
    await done(p);
  });

  test('long press, winning score, rematch, undo, history', async (open) => {
    const p = await open({ data: { match: match('plain', { target: 10, winBy2: true }) } });
    const press = async (i) => { await p.evaluate((i) => { const e = document.querySelectorAll('.panel')[i], r = e.getBoundingClientRect(); e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7, clientX: r.x + 100, clientY: r.y + 100 })); }, i); await p.waitForSelector('.keys'); await p.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }))); };
    await press(0); await p.shot(`keypad`);
    await btn(p, '9').tap(); await btn(p, 'Set to').tap();
    assert.deepEqual(await scores(p), ['9', '0']);
    await press(1); await btn(p, '9').tap(); await btn(p, 'Add').tap();
    await tapMid(p, hint(p, 0, 1));
    assert.equal(await p.locator('.result').count(), 0, '10-9 is not a win by 2');
    await tapMid(p, hint(p, 0, 1));
    await p.waitForSelector('.result');
    assert.match(await p.locator('.result h2').innerText(), /Red wins/);
    await p.waitForTimeout(750);
    await p.shot(`win`);
    await btn(p, 'Undo last point').tap();
    assert.deepEqual(await scores(p), ['10', '9']);
    await tapMid(p, hint(p, 0, 1)); await p.waitForTimeout(800);
    await btn(p, 'Rematch').tap();
    assert.deepEqual(await scores(p), ['0', '0']);
    await menu(p); await p.locator('.row', { hasText: 'Match history' }).tap();
    assert.match(await p.locator('.entry').innerText(), /Red \(winner\)\s+11\s+Blue\s+9/);
    await p.shot(`history`);
    await btn(p, 'Delete').tap();
    assert.equal(await p.locator('.entry').count(), 0);
    await done(p);
  });

  test('sports: padel to a win, minus, change of ends, swap, undo', async (open) => {
    const p = await open({ data: { match: match('padel', {}, { games: [5, 0], won: [1, 0], done: [[6, 0]], n: 40 }) } });
    for (let i = 0; i < 3; i++) await tapMid(p, hint(p, 0, 1));
    assert.deepEqual(await scores(p), ['40', '0']);
    await tapMid(p, hint(p, 1, -1));
    assert.match(await p.locator('.toast').innerText(), /didn't win the last point/);
    await tapMid(p, hint(p, 0, -1));
    assert.deepEqual(await scores(p), ['30', '0']);
    for (let i = 0; i < 4; i++) await tapMid(p, hint(p, 1, 1));
    assert.deepEqual((await p.locator('.panel .small').allInnerTexts()).filter(Boolean).length, 2);
    for (let i = 0; i < 4; i++) await tapMid(p, hint(p, 1, 1));
    assert.match(await p.locator('.toast').innerText(), /Change ends/);
    await p.shot(`ends`);
    await btn(p, 'Swap sides on screen').tap();
    assert.ok((await p.locator('.panel[data-p="0"]').boundingBox()).y > 100);
    for (let i = 0; i < 4; i++) await tapMid(p, hint(p, 0, 1));
    await p.waitForSelector('.result'); await p.waitForTimeout(750);
    assert.match(await p.locator('.result').innerText(), /6-0, 6-2/);
    await btn(p, 'Undo last point').tap();
    assert.deepEqual(await scores(p), ['40', '0']);
    await done(p);
  });

  test('menus: new games, layouts, names, colours, presets, timer, picker, reset, finish', async (open) => {
    const p = await open(), row = (t) => p.locator('.row', { hasText: t }).first();
    await tapMid(p, hint(p, 0, 1));
    await menu(p); await p.shot(`menu`);
    await row('Layout').tap(); await p.shot(`layout`);
    await btn(p, '1 2 3 4 Four quarters', false).or(p.locator('.preview', { hasText: 'Four quarters' })).first().tap();
    assert.deepEqual(await scores(p), ['1', '0', '0', '0'], 'layout keeps scores');
    await btn(p, 'Back').tap(); await row('Names and colours').tap();
    await p.locator('input[type=text]').first().fill('Zoë <b>');
    await btn(p, 'Colour for Zoë <b>').or(p.locator('.colour').first()).first().tap();
    await p.shot(`players`);
    await btn(p, 'Lime').tap();
    assert.deepEqual(await scores(p), ['1', '0', '0', '0'], 'colours keep scores');
    assert.equal(await p.locator('.name').first().textContent(), 'Zoë <b>');
    await btn(p, 'Back').tap(); await row('Presets').tap();
    await p.locator('input[type=text]').fill('Friday'); await btn(p, 'Save preset').tap();
    await btn(p, 'Back').tap(); await btn(p, 'Badminton').tap(); await p.shot(`setup`);
    await btn(p, 'Start').tap();
    assert.equal(await p.locator('.panel').count(), 2);
    await menu(p); await row('Presets').tap(); await btn(p, 'Start').tap();
    assert.equal(await p.locator('.panel').count(), 4);
    await menu(p); await btn(p, 'Magic').tap(); await btn(p, 'Start').tap();
    assert.deepEqual(await scores(p), ['40', '40', '40', '40']);
    await p.locator('.counters').first().tap();
    await btn(p, 'Poison: more').tap(); await btn(p, 'Blue: more').tap();
    await p.shot(`counters`);
    await btn(p, 'Close').tap();
    assert.equal((await scores(p))[0], '39');
    assert.equal(await p.locator('.counters').first().innerText(), 'Poison 1, Commander 1');
    await menu(p); await row('Timer').tap(); await p.getByRole('switch').tap();
    await p.shot(`timer`);
    await btn(p, 'Close').tap(); await p.locator('.clock').tap(); await p.waitForTimeout(1300);
    assert.match(await p.locator('.clock').innerText(), /^9:5\d$/);
    await p.evaluate(() => { const k = 'flipside.v1.timer', t = JSON.parse(localStorage.getItem(k)); t.startedAt -= 598000; localStorage.setItem(k, JSON.stringify(t)); });
    await p.reload(); await p.waitForSelector('.toast', { timeout: 4000 });
    assert.match(await p.locator('.toast').innerText(), /Time's up/);
    await menu(p); await row('Who goes first').tap(); await p.waitForFunction(() => /first/.test(document.querySelector('.toast')?.textContent), null, { timeout: 8000 });
    await menu(p); await row('Reset scores').tap(); await p.locator('.button.main').tap();
    assert.equal((await scores(p))[0], '40');
    await menu(p); await btn(p, 'Undo').tap(); await btn(p, 'Close').tap();
    assert.equal((await scores(p))[0], '39');
    await menu(p); await row('Finish game').tap(); await p.waitForSelector('.result'); await p.waitForTimeout(750);
    await btn(p, 'Keep playing').tap();
    assert.equal((await scores(p))[0], '39');
    await menu(p); await btn(p, 'Plain').tap();
    assert.equal(await p.locator('.sheet').count(), 0, 'plain starts at once');
    for (const mode of ['Tennis', 'Pool', 'Padel']) { await menu(p); await btn(p, mode).tap(); await btn(p, 'Start').tap(); await tapMid(p, hint(p, 0, 1)); await menu(p); await row('Rules').tap(); await btn(p, 'Close').tap(); }
    await done(p);
  });

  test('names: add, reuse, clear, long press shortcut, reopen', async (open) => {
    const p = await open(), row = (t) => p.locator('.row', { hasText: t }).first(), fields = p.locator('input[type=text]');
    const board = () => p.$$eval('.name', (e) => e.map((x) => x.textContent));
    await menu(p); await row('Names and colours').tap();
    await fields.nth(0).fill('Ana'); await fields.nth(1).fill('Bo & Cy');
    await btn(p, 'Close').tap();
    assert.deepEqual(await board(), ['Ana', 'Bo & Cy']);
    await p.reload(); await p.waitForSelector('.panel');
    assert.deepEqual(await board(), ['Ana', 'Bo & Cy']);
    await menu(p); await row('Names and colours').tap(); await btn(p, 'Clear names').tap();
    assert.deepEqual(await board(), ['', '']);
    await p.shot('names');
    await btn(p, 'Ana').tap(); await btn(p, 'Bo & Cy').tap();
    assert.deepEqual(await board(), ['Ana', 'Bo & Cy']);
    assert.equal(await p.getByText('Recent names', { exact: true }).count(), 0, 'nothing left to offer');
    await btn(p, 'Close').tap();
    await p.evaluate(() => { const e = document.querySelector('.panel'), r = e.getBoundingClientRect(); e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7, clientX: r.x + 100, clientY: r.y + 100 })); });
    await p.waitForSelector('.keys'); await p.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 })));
    await btn(p, 'Change name or colour').tap(); await fields.nth(0).fill('Dee'); await btn(p, 'Close').tap();
    assert.deepEqual(await board(), ['Dee', 'Bo & Cy']);
    assert.deepEqual(await scores(p), ['0', '0']);
    await done(p);
  });

  test('sharing text and an image', async (open) => {
    const p = await open({ data: { match: match('plain', {}, { scores: [12, 30, 0, 0, 0, 0], n: 5 }) } });
    await p.evaluate(() => { window.__shared = []; navigator.canShare = () => true; navigator.share = async (d) => { window.__shared.push(d.text ?? [d.files[0].type, d.files[0].size]); }; });
    await menu(p); await p.locator('.row', { hasText: 'Finish game' }).tap(); await p.waitForTimeout(750);
    await btn(p, 'Share text').tap(); await btn(p, 'Share image').tap(); await p.waitForFunction(() => window.__shared.length === 2);
    const [text, [mime, bytes]] = await p.evaluate(() => window.__shared);
    assert.match(text, /^Blue wins\nRed: 12\nBlue: 30/);
    assert.ok(mime === 'image/png' && bytes > 5000);
    const img = await p.evaluate(async () => { const s = await import('./js/share.js'); return s.draw({ mode: 'padel', date: 1e12, over: true, winner: 0, detail: '6-4, 3-6, 7-6 (5)', players: [{ name: 'Alexandra & Benjamin', color: '#ffc21a', score: 2 }, { name: 'Bo', color: '#7d32b8', score: 1 }] }).toDataURL(); });
    (await import('node:fs')).writeFileSync(`${shots}${engine}-share.png`, Buffer.from(img.split(',')[1], 'base64'));
    await done(p);
  });

  const names = ['Ana', 'Bo', 'Cy', 'Dee', 'Eli', 'Fay'].map((name) => ({ name }));
  for (const n in LAYOUTS) test(`screenshots: ${n} players`, async (open) => {
    for (const id in LAYOUTS[n]) for (const turned of [0, 90]) for (const facing of [false, true]) {
      const p = await open({ page: turned, data: { settings: { angle: turned }, board: { players: names, facing, layout: { [n]: id } }, match: match('plain', { count: +n }, { scores: [7, 128, -42, 15, 9, 100] }) } });
      await p.shot(`${n}-${id}-${turned ? 'side' : 'up'}${facing ? '-facing' : ''}`);
      await done(p);
    }
  });
  test('screenshots: game modes', async (open) => {
    for (const mode of ['padel', 'badminton', 'pool', 'magic']) for (const turned of [0, 90]) {
      const s = { padel: { pts: [3, 3], games: [4, 3], won: [1, 0], n: 9 }, badminton: { pts: [14, 12], won: [0, 1], n: 9 }, pool: { scores: [3, 2], n: 5 }, magic: { scores: [32, 0, 40, 17, 40, 40], poison: [3, 0, 0, 0, 0, 0], n: 5 } }[mode];
      const p = await open({ page: turned, data: { settings: { angle: turned }, timer: { on: true }, board: { players: names }, match: match(mode, {}, s) } });
      await p.shot(`${mode}-${turned ? 'side' : 'up'}`);
      await done(p);
    }
  });

  if (engine === 'chromium') test('offline: opens, scores and saves with no internet', async (open) => {
    const own = urlArg ? null : await serve(0);
    const p = await open({ sw: true, url: own ? `http://localhost:${own.address().port}/flipside/` : URL_ });
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.waitForFunction(async () => { const [k] = await caches.keys(); return k && (await (await caches.open(k)).keys()).length > 12; });
    await p.context().setOffline(true);
    own?.close(); own?.closeAllConnections();
    await p.reload(); await p.waitForSelector('.panel');
    await tapMid(p, hint(p, 0, 1));
    await p.reload(); await p.waitForSelector('.panel');
    assert.equal((await scores(p))[0], '1');
    assert.equal(await p.evaluate(async () => (await fetch('./icons/icon-512.png')).ok), true);
    await done(p);
  });
  await Promise.all(Array.from({ length: atOnce(engine) }, async () => {
    const host = await type.launchServer({ host: '127.0.0.1' }), browser = await type.connect(host.wsEndpoint());
    while (queue.length) await runOne(browser, queue.shift());
// WebKit on Windows leaves helper processes behind, which slow the computer down. Stop this browser's whole family.
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(host.process().pid), '/T', '/F']);
    else await host.close();
  }));
}
server?.close();
console.log(`${passed} passed, ${failed} failed, ${Math.round((Date.now() - started) / 1000)}s`);
process.exit(failed ? 1 : 0);
