// Panel positions, as fractions of the phone held upright. "out" is the way a panel's text turns
// (degrees clockwise) so that it reads correctly from the nearest edge of the phone.
const r = (x, y, w, h, out) => ({ x, y, w, h, out });
const T = 180, B = 0, L = 90, R = 270;

export const LAYOUTS = {
  2: {
    rows: { name: 'Top and bottom', rects: [r(0, 0, 1, .5, T), r(0, .5, 1, .5, B)] },
    cols: { name: 'Left and right', rects: [r(0, 0, .5, 1, L), r(.5, 0, .5, 1, R)] },
  },
  3: {
    top: { name: 'Big panel on top', rects: [r(0, 0, 1, .5, T), r(0, .5, .5, .5, B), r(.5, .5, .5, .5, B)] },
    bottom: { name: 'Big panel at the bottom', rects: [r(0, .5, 1, .5, B), r(0, 0, .5, .5, T), r(.5, 0, .5, .5, T)] },
    left: { name: 'Big panel on the left', rects: [r(0, 0, .5, 1, L), r(.5, 0, .5, .5, R), r(.5, .5, .5, .5, R)] },
    right: { name: 'Big panel on the right', rects: [r(.5, 0, .5, 1, R), r(0, 0, .5, .5, L), r(0, .5, .5, .5, L)] },
  },
  4: { grid: { name: 'Four quarters', rects: [r(0, 0, .5, .5, L), r(.5, 0, .5, .5, R), r(0, .5, .5, .5, L), r(.5, .5, .5, .5, R)] } },
  5: {
    right2: { name: 'Two big panels on the right', rects: [...col(0, 3, L), ...col(.5, 2, R)] },
    left2: { name: 'Two big panels on the left', rects: [...col(0, 2, L), ...col(.5, 3, R)] },
  },
  6: { six: { name: 'Two rows of three', rects: [...col(0, 3, L), ...col(.5, 3, R)] } },
};

function col(x, n, out) { return Array.from({ length: n }, (_, i) => r(x, i / n, .5, 1 / n, out)); }

export const DEFAULT_LAYOUT = { 2: 'rows', 3: 'top', 4: 'grid', 5: 'right2', 6: 'six' };

// The menu button sits where panels meet, never on top of a score.
// When two scores sit side by side for the reader, it slides down so it isn't squeezed between them.
export function hub({ count, layout, facing = false, angle = 0 }) {
  if (count >= 5) return { x: .5, y: 1 / 3 };
  const side = angle % 180 !== 0, [down, up] = count === 2 ? [.78, .22] : [.62, .38];
  const low = angle === 0 || angle === 270 ? down : up;
  const splitsAcross = ['cols', 'left', 'right'].includes(layout);
  if (count <= 3 && !facing && splitsAcross !== side) return side ? { x: low, y: .5 } : { x: .5, y: low };
  return { x: .5, y: .5 };
}

// How the menu button affects one panel. half is the button's half width and height, turn the panel's text direction.
// pad: extra space needed per edge [top, right, bottom, left], when the button sits above or below the text.
// beside: when it sits at the left or right of the text, where it is along the text's height (0 top, 1 bottom)
// and how far it reaches in.
export function hubEffect(q, at, half, turn) {
  const on = (a, b) => Math.abs(a - b) < .001;
  const res = { pad: [0, 0, 0, 0], beside: null };
  if (at.x < q.x - .001 || at.x > q.x + q.w + .001 || at.y < q.y - .001 || at.y > q.y + q.h + .001) return res;
  const edges = [on(at.y, q.y), on(at.x, q.x + q.w), on(at.y, q.y + q.h), on(at.x, q.x)];
  const upright = turn % 180 === 0;
  edges.forEach((hit, i) => {
    if (!hit) return;
    if ((i % 2 === 0) === upright) { res.pad[i] = i % 2 ? half.w : half.h; return; }
    const along = upright ? (at.y - q.y) / q.h : (at.x - q.x) / q.w;
    res.beside = { along: turn === 0 || turn === 270 ? along : 1 - along, reach: upright ? half.w : half.h, half: upright ? half.h : half.w };
  });
  return res;
}

export function panels({ count, layout, seats = 'long', swap = false, wide = false }) {
  const set = LAYOUTS[count];
  let rects = (set[layout] ?? set[DEFAULT_LAYOUT[count]]).rects;
  if (count === 4 && seats === 'short') rects = rects.map((q) => ({ ...q, out: q.y < .5 ? T : B }));
  if (swap && count === 2) rects = [rects[1], rects[0]];
  // A computer window has no "upright", so turn the design on its side there.
  if (wide) rects = rects.map((q) => ({ x: q.y, y: q.x, w: q.h, h: q.w, out: { [T]: L, [B]: R, [L]: T, [R]: B }[q.out] }));
  return rects;
}
