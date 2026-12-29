export const PALETTE = [
  ['Red', '#d62f24'], ['Blue', '#1c5fe5'], ['Yellow', '#ffc21a'], ['Green', '#0b7f45'],
  ['Purple', '#7d32b8'], ['Orange', '#ff7d1f'], ['Pink', '#ff86b7'], ['Teal', '#00a3a3'],
  ['Sky', '#74caff'], ['Lime', '#b9dd35'], ['Navy', '#1b2a5c'], ['White', '#f3f4f0'],
];
export const LIGHT = '#ffffff', DARK = '#141a2b';

const channel = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
export function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  return .2126 * channel(n >> 16) + .7152 * channel((n >> 8) & 255) + .0722 * channel(n & 255);
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + .05) / (y + .05);
}
export const textOn = (hex) => (contrast(hex, LIGHT) >= contrast(hex, DARK) ? LIGHT : DARK);
export const isColour = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
export const colourName = (hex) => PALETTE.find(([, h]) => h === hex.toLowerCase())?.[0] ?? null;
