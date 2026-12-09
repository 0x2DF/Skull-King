import { buildDeck } from './cards.ts';
import { scoreRound } from './scoring.ts';
import { decidingBeast } from './trick.ts';
import type { GameState } from './types.ts';

/** Returns a list of violated invariants (empty when the state is consistent). */
export function checkInvariants(state: GameState): string[] {
  const problems: string[] = [];
  if (state.phase.t === 'lobby') return problems;

  // Every card is in exactly one place: a hand, the undealt pile, or a trick.
  const seen = new Map<number, number>();
  const put = (c: number) => seen.set(c, (seen.get(c) ?? 0) + 1);
  state.hands.forEach((h) => h.forEach(put));
  state.undealt.forEach(put);
  state.tricks.forEach((t) => t.plays.forEach((p) => put(p.card)));
  const deck = buildDeck(state.config);
  for (const c of deck) if (seen.get(c) !== 1) problems.push(`card ${c} seen ${seen.get(c) ?? 0}x`);
  if (seen.size !== deck.length) problems.push('foreign card in play');

  // A finished trick has a winner, unless the Kraken or an all-special Whale trick cancelled it.
  state.tricks.forEach((t, i) => {
    if (t.done && t.winner === null && !decidingBeast(t.plays)) {
      problems.push(`trick ${i} finished without a winner`);
    }
    if (t.done && t.plays.length !== state.seats.length) problems.push(`trick ${i} is short`);
  });

  // Scores equal the sum of the recorded per-round results.
  state.scores.forEach((s, seat) => {
    const sum = state.history.reduce((a, r) => a + (r.seats[seat]?.total ?? 0), 0);
    if (s !== sum) problems.push(`score of seat ${seat} is ${s}, history says ${sum}`);
  });

  // The last recorded round matches the formula applied to the recorded bids and tricks.
  const last = state.history[state.history.length - 1];
  if (last && state.phase.t === 'roundEnd') {
    const again = scoreRound(last.round, last.handSize, state.bids as number[], state.tricks, {
      scoring: state.config.scoring,
      loads: state.loads,
      wagers: state.wagers,
    });
    if (JSON.stringify(again) !== JSON.stringify(last)) problems.push('round result mismatch');
  }
  return problems;
}
