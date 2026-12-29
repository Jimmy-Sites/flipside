import { MODES } from './game.js';
import { textOn } from './colour.js';

export const headline = (e) => (e.winner === null ? (e.over ? "It's a draw" : 'No winner') : `${e.players[e.winner].name} ${e.over ? 'wins' : 'leads'}`);
export const when = (ms) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export function asText(e) {
  return [headline(e), ...e.players.map((p) => `${p.name}: ${p.score}`), e.detail, `${MODES[e.mode].label}, ${when(e.date)}`].filter(Boolean).join('\n');
}

export function draw(e) {
  const S = 1080, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = S;
  const font = (px, w = 800) => `${w} ${px}px ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif`;
  const fit = (text, px, max, w) => { do g.font = font(px, w); while (g.measureText(text).width > max && (px -= 4) > 20); };
  g.fillStyle = '#141a2b'; g.fillRect(0, 0, S, S);
  g.fillStyle = '#fff'; g.textBaseline = 'middle';
  fit(headline(e), 100, S - 120, 900); g.fillText(headline(e), 60, 115);
  const top = 220, bottom = e.detail ? 170 : 110, rowH = (S - top - bottom) / e.players.length;
  e.players.forEach((p, i) => {
    const y = top + i * rowH;
    g.fillStyle = p.color; g.fillRect(0, y, S, rowH - 6);
    g.fillStyle = textOn(p.color);
    const score = String(p.score);
    fit(score, Math.min(rowH * .8, 260), 420, 900);
    const w = g.measureText(score).width;
    g.fillText(score, S - 60 - w, y + rowH / 2);
    fit(p.name, Math.min(rowH * .5, 88), S - 160 - w); g.fillText(p.name, 60, y + rowH / 2);
  });
  g.fillStyle = '#fff';
  if (e.detail) { fit(e.detail, 48, S - 120); g.fillText(e.detail, 60, S - 118); }
  g.font = font(32, 600); g.fillText(`${MODES[e.mode].label}, ${when(e.date)}`, 60, S - 52);
  return c;
}

// Returns a message to show, or null when the phone's own share screen handled it.
export async function share(entry, kind) {
  try {
    if (kind === 'text') {
      const text = asText(entry);
      if (navigator.share) { await navigator.share({ text }); return null; }
      await navigator.clipboard.writeText(text);
      return 'Result copied';
    }
    const blob = await new Promise((ok) => draw(entry).toBlob(ok, 'image/png'));
    const file = new File([blob], 'flipside-result.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return null; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    return 'Image saved to your downloads';
  } catch (err) {
    return err?.name === 'AbortError' ? null : "Couldn't share. Try again, or take a screenshot.";
  }
}
