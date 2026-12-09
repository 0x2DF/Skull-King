/** Seats sit on an ellipse, the local player at the bottom, play order running clockwise. */
export function seatPosition(rel: number, n: number): { x: number; y: number } {
  const theta = (90 + (rel * 360) / n) * (Math.PI / 180);
  return { x: 50 + 40 * Math.cos(theta), y: 50 + 36 * Math.sin(theta) };
}

/** Pixel offset from the middle of the table towards a seat, for card fly-in animations. */
export function flyFrom(rel: number, n: number, radius = 120): { x: number; y: number } {
  const p = seatPosition(rel, n);
  const dx = p.x - 50;
  const dy = p.y - 50;
  const len = Math.hypot(dx, dy) || 1;
  return { x: (dx / len) * radius, y: (dy / len) * radius };
}
