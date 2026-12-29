// Working out which way is up. Angles are degrees clockwise relative to the phone held upright.
export const norm = (a) => ((Math.round(a) % 360) + 360) % 360;
const gap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const rad = Math.PI / 180;

// Direction of "up" in the phone's own frame, from the browser's beta and gamma tilt angles.
// Unlike raw acceleration, these have the same signs on iPhone and Android.
export function upVector(beta, gamma) {
  return { x: -Math.cos(beta * rad) * Math.sin(gamma * rad), y: Math.sin(beta * rad) };
}

export const FLAT = 0.38;    // below this the phone is within about 22 degrees of flat
export const WINDOW = 32;    // how close to a direction the phone must be before switching to it
export const HOLD_MS = 220;  // and for how long

export function createDetector(angle = 0) {
  let v = null, candidate = null, since = 0, last = 0, settled = false;
  return {
    get angle() { return angle; },
    set(a) { angle = norm(a); }, // keeps the current reading, so a manual flip sticks until the phone is turned
    // Feed a reading. Returns the new angle when the direction changes, otherwise null.
    feed(beta, gamma, now) {
      if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return null;
      const u = upVector(beta, gamma);
      const k = v ? 1 - Math.exp(-Math.max(0, now - last) / 80) : 1;
      v = v ? { x: v.x + (u.x - v.x) * k, y: v.y + (u.y - v.y) * k } : u;
      last = now;
      if (Math.hypot(v.x, v.y) < FLAT) { candidate = null; return null; }
      const a = norm(Math.atan2(v.x, v.y) / rad);
      const near = norm(Math.round(a / 90) * 90);
      if (gap(a, near) > WINDOW) { candidate = null; return null; }
      if (near !== candidate) { candidate = near; since = now; settled = false; }
      if (settled || now - since < HOLD_MS) return null;
      settled = true; // report each direction once, so a manual flip is not undone straight away
      if (near === angle) return null;
      angle = near;
      return angle;
    },
  };
}

// Is a touch on the "add" half? dx and dy run from the panel centre; angle is how far its text is turned on screen.
export function isUpperHalf(dx, dy, angle) {
  switch (norm(angle)) {
    case 90: return dx > 0;
    case 180: return dy > 0;
    case 270: return dx < 0;
    default: return dy < 0;
  }
}

// Which screen edge each side of a turned box touches: returns insets [top, right, bottom, left] for the box.
export function turnInsets(screen, angle) {
  const k = norm(angle) / 90;
  return [0, 1, 2, 3].map((i) => screen[(i + k) % 4]);
}
