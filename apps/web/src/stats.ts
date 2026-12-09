import type { RoundResult } from '@skull-king/engine';

export interface SeatStats {
  /** Rounds where the bid was hit exactly. */
  exact: number;
  rounds: number;
  zeroMade: number;
  zeroBids: number;
  tricks: number;
  bonus: number;
  best: number;
  worst: number;
}

/** Per-seat figures for a game, from the round results the engine recorded. */
export function gameStats(history: RoundResult[], seats: number): SeatStats[] {
  return Array.from({ length: seats }, (_, seat) => {
    const mine = history.flatMap((r) => r.seats[seat] ?? []);
    const zero = mine.filter((r) => r.bid === 0);
    const totals = mine.map((r) => r.total);
    return {
      exact: mine.filter((r) => r.bid === r.won).length,
      rounds: mine.length,
      zeroMade: zero.filter((r) => r.won === 0).length,
      zeroBids: zero.length,
      tricks: mine.reduce((n, r) => n + r.won, 0),
      bonus: mine.reduce((n, r) => n + r.bonus, 0),
      best: totals.length ? Math.max(...totals) : 0,
      worst: totals.length ? Math.min(...totals) : 0,
    };
  });
}
