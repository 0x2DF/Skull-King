import { cardKind, HIDDEN_CARD, isCursed } from './cards.ts';
import type { CardId, GameEvent, SeatIdx, Trick } from './types.ts';

/** How many of the round's tricks this one counts as: none until somebody has won it. */
export const trickWorth = (t: Trick): number => (t.done && t.winner !== null ? (t.worth ?? 1) : 0);

/** Who this trick counts for: its winner, unless a Ghost Ship has taken it since. */
export const trickOwner = (t: Trick): SeatIdx | null => t.owner ?? t.winner;

/**
 * Tricks won by a seat so far. The only right way to count them: the Hydra makes a trick count
 * twice and the Ghost Ship moves one, so counting winners is not enough.
 */
export const tricksWonBy = (tricks: readonly Trick[], seat: SeatIdx): number => {
  let n = 0;
  for (const t of tricks) if (trickOwner(t) === seat) n += trickWorth(t);
  return n;
};

/** Everything a finished trick's cards can still change. */
export interface Aftermath {
  tricks: Trick[];
  hands: CardId[][];
  bids: number[];
  events: GameEvent[];
}

/**
 * The after-trick effects of the last (finished) trick, in the order their cards were played.
 * Shared with the bots, so that what they imagine is what happens.
 */
export function afterTrick(
  tricks: readonly Trick[],
  hands: readonly CardId[][],
  bids: readonly number[],
): Aftermath {
  const now: Aftermath = {
    tricks: tricks.slice(),
    hands: hands.slice(),
    bids: bids.slice(),
    events: [],
  };
  const n = hands.length;
  const at = tricks.length - 1;
  const last = tricks[at] as Trick;
  for (const { card } of last.plays) {
    if (card === HIDDEN_CARD) continue;
    const { kind } = cardKind(card);
    if (!isCursed(kind)) continue;
    switch (kind) {
      case 'hydra':
        if (last.winner === null) break;
        now.tricks[at] = { ...(now.tricks[at] as Trick), worth: 2 };
        now.events.push({ e: 'trickDoubled', trick: at, seat: last.winner });
        break;
      case 'ghostShip': {
        const before = now.tricks[at - 1];
        const from = before && trickOwner(before);
        if (last.winner === null || !before || from == null || from === last.winner) break;
        now.tricks[at - 1] = { ...before, owner: last.winner };
        now.events.push({ e: 'trickStolen', trick: at - 1, from, seat: last.winner });
        break;
      }
      case 'maelstrom':
        if (now.hands.every((h) => h.length === 0)) break;
        now.hands = now.hands.map((_, seat) => now.hands[(seat + n - 1) % n] as CardId[]);
        now.events.push({ e: 'handsPassed' });
        now.hands.forEach((cards, seat) =>
          now.events.push({ e: 'handReceived', seat, cards, to: seat }),
        );
        break;
      case 'ledger':
        now.bids = now.bids.map((_, seat) => now.bids[(seat + 1) % n] as number);
        now.events.push({ e: 'bidsPassed', bids: now.bids });
        break;
    }
  }
  return now;
}
