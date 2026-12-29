let ctx = null;
// Safari only allows sound after a touch, so this runs on every touch until it works.
export function unlock() {
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { /* no sound available */ }
}
function note(freq, at, length, volume = .16) {
  if (!ctx) return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle'; o.frequency.value = freq;
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(.0001, t + length);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + length);
}
export const sounds = {
  up: () => note(740, 0, .08), down: () => note(370, 0, .1),
  win: () => [523, 659, 784, 1047].forEach((f, i) => note(f, i * .13, .3)),
  alarm: () => { for (let i = 0; i < 9; i++) note(i % 3 === 2 ? 1175 : 880, i * .22 + Math.floor(i / 3) * .3, .2, .4); },
};
