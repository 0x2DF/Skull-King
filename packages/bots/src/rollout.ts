import {
  scoreRound,
  trickOutcome,
  type CardId,
  type GameView,
  type PlayedCard,
  type SeatIdx,
  type Trick,
} from '@skull-king/engine';
import { greedyPlay } from './medium.ts';
import type { Rng } from './types.ts';

/** One complete guess at the round: every hand, and where play stands. */
export interface Deal {
  me: SeatIdx;
  /** By seat, the cards still held. */
  hands: CardId[][];
  /** Finished tricks of this round. */
  tricks: Trick[];
  /** Leader of the trick in progress (or about to start), and what has been played to it. */
  leader: SeatIdx;
  plays: PlayedCard[];
}

/** How often a simulated player plays a random card: a little noise keeps rollouts honest. */
const ROLLOUT_SLIP = 0.1;

/**
 * Play the rest of the round out, everyone using the greedy policy towards their bid. `first`,
 * if given, is the viewer's next card. Pirate abilities are not simulated. Returns every
 * finished trick of the round.
 */
export function playOut(
  deal: Deal,
  bids: readonly number[],
  handSize: number,
  first: PlayedCard | null,
  rng: Rng,
): Trick[] {
  const n = deal.hands.length;
  const hands = deal.hands.map((h) => h.slice());
  const tricks = deal.tricks.slice();
  const won = bids.map((_, s) => tricks.filter((t) => t.winner === s).length);
  let leader = deal.leader;
  let plays = deal.plays.slice();
  let pending = first;
  while (tricks.length < handSize) {
    for (let j = plays.length; j < n; j++) {
      const seat = (leader + j) % n;
      const hand = hands[seat] as CardId[];
      let play: PlayedCard | null;
      if (seat === deal.me && pending) {
        play = pending;
        pending = null;
      } else {
        const wants = (bids[seat] ?? 0) - (won[seat] ?? 0) > 0;
        play = greedyPlay(seat, hand, plays, wants, n, rng, ROLLOUT_SLIP);
      }
      if (!play) continue;
      const at = hand.indexOf(play.card);
      if (at >= 0) hand.splice(at, 1);
      plays.push(play);
    }
    if (plays.length === 0) break; // every hand ran dry (only in an inconsistent sample)
    const out = trickOutcome(plays, n);
    const winner = out.winner === null ? null : (plays[out.winner] as PlayedCard).seat;
    tricks.push({ leader, plays, done: true, winner });
    if (winner !== null) won[winner] = (won[winner] ?? 0) + 1;
    leader = out.nextLeader ?? winner ?? leader;
    plays = [];
  }
  return tricks;
}

/** The viewer's score for a finished round, under the game's scoring and any load or wager. */
export function myScore(
  view: GameView,
  me: SeatIdx,
  bids: readonly number[],
  tricks: readonly Trick[],
  over: { load?: 'cannonball' | 'grapeshot'; wager?: 0 | 10 | 20 } = {},
): number {
  const loads = view.loads.map((l, s) => (s === me && over.load ? over.load : (l ?? 'grapeshot')));
  const wagers = view.wagers.map((w, s) => (s === me && over.wager !== undefined ? over.wager : w));
  const handSize = view.config.handSizes[view.round] as number;
  const result = scoreRound(view.round, handSize, bids, tricks, {
    scoring: view.config.scoring,
    loads,
    wagers,
  });
  return result.seats[me]?.total ?? 0;
}
