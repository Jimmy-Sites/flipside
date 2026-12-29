// Works from clock times, so it stays right even if the phone slept.
export const newTimer = () => ({ on: false, dir: 'down', length: 600, elapsed: 0, startedAt: null, alerted: false });
export const running = (t) => t.startedAt !== null;
export const elapsed = (t, now) => t.elapsed + (running(t) ? Math.max(0, now - t.startedAt) / 1000 : 0);
export const start = (t, now) => (running(t) ? t : { ...t, startedAt: now });
export const pause = (t, now) => ({ ...t, elapsed: elapsed(t, now), startedAt: null });
export const reset = (t) => ({ ...t, elapsed: 0, startedAt: null, alerted: false });
// A count up timer with a length of 0 has no end.
export const ended = (t, now) => t.length > 0 && elapsed(t, now) >= t.length;
export function clock(t, now) {
  const e = elapsed(t, now);
  const s = t.dir === 'down' ? Math.max(0, Math.ceil(t.length - e)) : Math.floor(t.length ? Math.min(e, t.length) : e);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
}
