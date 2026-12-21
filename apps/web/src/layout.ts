/** Seats sit on an ellipse, the local player at the bottom, play order running clockwise. */
export function seatPosition(rel: number, n: number): { x: number; y: number } {
  const theta = (90 + (rel * 360) / n) * (Math.PI / 180);
  return { x: 50 + 40 * Math.cos(theta), y: 50 + 36 * Math.sin(theta) };
}

/**
 * Narrow screens (phones) swap the ring for rows: players across the top, the trick below. Keep in
 * step with the media query in styles.css.
 */
export const NARROW = '(max-width: 560px)';

/** Columns for the players across the top of a phone: one row up to four, then two. */
export const seatColumns = (n: number): number => (n <= 4 ? n : Math.ceil(n / 2));

/** The grid the played cards fill on a phone, chosen so they are as big as they can be. */
export const trickGrid = (n: number): { cols: number; rows: number } =>
  n <= 3 ? { cols: n, rows: 1 } : { cols: Math.ceil(n / 2), rows: 2 };

/**
 * How wide a played card is on a phone, from the room left for the trick: as wide as the columns
 * allow, unless the rows (each with a name under the card) run out of height first. Worked out here
 * rather than in CSS container units, which some mobile browsers (Firefox) resolve differently.
 * Keep in step with the formula in styles.css, which is the fallback before this is measured.
 */
export function trickCardWidth(
  room: { width: number; height: number },
  { cols, rows }: { cols: number; rows: number },
  gap = 8,
): number {
  const byWidth = (room.width - (cols + 1) * gap) / cols;
  const byHeight = (((room.height - (rows + 1) * gap) / rows - 20) * 300) / 430;
  return Math.max(0, Math.min(byWidth, byHeight, 150));
}

/** Where a card flies in from on a phone: up towards its player's column. */
export function flyFromTop(rel: number, n: number): { x: number; y: number } {
  const cols = seatColumns(n);
  return { x: ((rel % cols) - (cols - 1) / 2) * 80, y: -160 };
}

/** Pixel offset from the middle of the table towards a seat, for card fly-in animations. */
export function flyFrom(rel: number, n: number, radius = 120): { x: number; y: number } {
  const p = seatPosition(rel, n);
  const dx = p.x - 50;
  const dy = p.y - 50;
  const len = Math.hypot(dx, dy) || 1;
  return { x: (dx / len) * radius, y: (dy / len) * radius };
}
