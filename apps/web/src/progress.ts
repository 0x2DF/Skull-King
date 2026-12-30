import type { GameView } from '@skull-king/engine';

/** Tricks a seat has won so far this round. */
export const tricksWon = (g: GameView, seat: number): number => {
  let n = 0;
  for (const t of g.tricks) if (t.done && t.winner === seat) n++;
  return n;
};

export const cardsDealt = (g: GameView): number => g.config.handSizes[g.round] ?? 0;

/** Tricks still to be decided this round, counting the one on the table. */
export const tricksLeft = (g: GameView): number =>
  cardsDealt(g) - g.tricks.filter((t) => t.done).length;

/** How a bid is going, once there is something to say about it. */
export const tally = (bid: number | null, won: number): '' | 'met' | 'over' =>
  bid === null || won < bid ? '' : won === bid ? 'met' : 'over';
