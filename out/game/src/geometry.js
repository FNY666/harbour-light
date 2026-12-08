// Small vector and geometry helpers, shared by the ball, the players and the drawing code.

export const TAU = Math.PI * 2;

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** The distance between two points. */
export function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

/** The distance from a point to a segment, and where on the segment the foot lands. */
export function pointSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  return { dist: Math.hypot(px - cx, py - cy), t, x: cx, y: cy };
}

/** The unit vector of a direction given in degrees, 0 pointing up the screen and 90 to the right. */
export function fromAngle(deg) {
  const rad = (deg * Math.PI) / 180;
  return { x: Math.sin(rad), y: -Math.cos(rad) };
}

/** The angle of a vector in degrees, 0 pointing up the screen and 90 to the right. */
export function angleOf(x, y) {
  return (Math.atan2(x, -y) * 180) / Math.PI;
}

/** The angle of a vector in degrees, measured the other way round (0 to the right). */
export function angleOfRight(x, y) {
  return (Math.atan2(y, x) * 180) / Math.PI;
}

/** The shorter way from one angle to another, in degrees. */
export function angleDelta(from, to) {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

/** True when a point lies inside a rectangle of the given half-width and half-height about a centre. */
export function insideRect(px, py, cx, cy, halfW, halfH) {
  return Math.abs(px - cx) <= halfW && Math.abs(py - cy) <= halfH;
}
