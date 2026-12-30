import { buildDeck, cursedCard } from './cards.ts';
import { scoreRound } from './scoring.ts';
import { trickOwner, tricksWonBy } from './effects.ts';
import { decidingBeast } from './trick.ts';
import type { CursedCard, GameState, Trick } from './types.ts';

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

  // Every trick that was won counts for exactly one player, once: twice with the Hydra in it, and
  // for someone else than its winner only after a Ghost Ship in the next trick.
  const played = (t: Trick | undefined, kind: CursedCard) =>
    !!t?.done && t.plays.some((p) => p.card === cursedCard(kind));
  const total = state.seats.reduce((sum, _, seat) => sum + tricksWonBy(state.tricks, seat), 0);
  const taken = state.tricks.filter((t) => t.done && t.winner !== null);
  const doubled = taken.filter((t) => played(t, 'hydra')).length;
  if (total !== taken.length + doubled) {
    problems.push(`${total} tricks counted, ${taken.length} won and ${doubled} doubled`);
  }
  state.tricks.forEach((t, i) => {
    const thief = state.tricks[i + 1];
    if (trickOwner(t) === t.winner) {
      if (played(thief, 'ghostShip') && ![null, t.winner].includes(thief?.winner ?? null)) {
        if (t.winner !== null) problems.push(`trick ${i} was not taken by the Ghost Ship`);
      }
    } else if (!played(thief, 'ghostShip') || trickOwner(t) !== thief?.winner) {
      problems.push(`trick ${i} counts for the wrong player`);
    }
  });

  // Everyone has played the same number of cards, give or take the trick in progress.
  const handSize = state.config.handSizes[state.round] as number;
  state.hands.forEach((h, seat) => {
    const gone = state.tricks.filter((t) => t.plays.some((p) => p.seat === seat)).length;
    const extra =
      state.phase.t === 'ability' && state.phase.actor === seat ? state.drawn.length : 0;
    if (h.length + gone !== handSize + extra) problems.push(`seat ${seat} holds ${h.length} cards`);
  });

  // Whatever has been done to a bid, it is still one.
  state.bids.forEach((b, seat) => {
    if (b !== null && (!Number.isInteger(b) || b < 0 || b > handSize)) {
      problems.push(`seat ${seat} bids ${b}`);
    }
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
