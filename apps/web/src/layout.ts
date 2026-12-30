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

/** Where the side panel is a sheet over the table. Keep in step with styles.css. */
export const SHEET = '(max-width: 860px)';

/** Where a chat bubble finds room beside its seat; on anything narrower a line shows instead. */
export const BUBBLES = '(min-width: 1101px)';

/**
 * Where a seat's chat bubble goes so that it stays off the other seats: `up`, `down` or `beside`
 * the seat, and lined up with its `left`, `right` or `mid`dle.
 */
export function bubbleSpot(rel: number, n: number): { side: string; align: string } {
  const { x, y } = seatPosition(rel, n);
  const outer = x < 49 ? 'left' : x > 51 ? 'right' : 'mid';
  const inner = x < 49 ? 'inner-left' : x > 51 ? 'inner-right' : 'mid';
  if (y < 28) return { side: 'down', align: inner };
  if (y > 55) return { side: 'down', align: n >= 6 ? 'mid' : outer };
  return n >= 7 ? { side: 'beside', align: outer } : { side: 'up', align: outer };
}

/** Where the lobby is a single column. Keep in step with styles.css. */
export const LOBBY_NARROW = '(max-width: 640px)';

/** Columns for the players across the top of a phone: one row up to four, then two. */
export const seatColumns = (n: number): number => (n <= 4 ? n : Math.ceil(n / 2));

/** The grid the played cards fill on a phone, chosen so they are as big as they can be. */
export const trickGrid = (n: number): { cols: number; rows: number } =>
  n <= 3 ? { cols: n, rows: 1 } : { cols: Math.ceil(n / 2), rows: 2 };

/** Space between played cards on a phone, in px. Keep in step with `--gap` in styles.css. */
export const TRICK_GAP = 8;

/**
 * How wide a played card is on a phone, from the room left for the trick: as wide as the columns
 * allow, unless the rows run out of height first. Worked out here rather than in CSS container
 * units, which some mobile browsers (Firefox) resolve differently. Keep in step with the formula in
 * styles.css, which is the fallback before this is measured.
 */
export function trickCardWidth(
  room: { width: number; height: number },
  { cols, rows }: { cols: number; rows: number },
  gap = TRICK_GAP,
): number {
  const byWidth = (room.width - (cols + 1) * gap) / cols;
  const byHeight = (((room.height - (rows + 1) * gap) / rows) * 300) / 430;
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

/**
 * Whether a hand lies side by side, or has to be swiped through. Five cards or fewer always lie
 * side by side; more do when over half of each stays in sight, as on a computer.
 */
export const handFits = (n: number, width: number, card: number): boolean =>
  n <= 5 || (width - card - 28) / (n - 1) >= card * 0.55;

/**
 * Where a card sits in the swiped fan, `d` cards from the middle one. `aside` is how far the cards
 * to the right step away, so that the middle card is never covered.
 */
export function fanPose(d: number, aside: number): { x: number; y: number; tilt: number } {
  const near = Math.max(0, 1 - Math.abs(d));
  return {
    x: Math.min(1, Math.max(0, d)) * aside,
    y: Math.min(16, d * d * 0.7) - near * 12,
    tilt: Math.max(-7, Math.min(7, d * 1.2)),
  };
}
