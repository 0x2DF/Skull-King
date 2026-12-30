import {
  afterTrick,
  isCursedId,
  scoreRound,
  trickOutcome,
  tricksWonBy,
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

/** A round played out: every finished trick, and the bids it is scored against. */
export interface Rollout {
  tricks: Trick[];
  bids: number[];
}

/**
 * Play the rest of the round out, everyone using the greedy policy towards their bid. `first`,
 * if given, is the viewer's next card. What Cursed Seas cards do after a trick is played out too,
 * but nobody makes the choices some ask for when played. Pirate abilities are not simulated: letting Harry move
 * bids in rollouts made no measurable difference (see PLAN.md, M9).
 */
export function playOut(
  deal: Deal,
  bids: readonly number[],
  handSize: number,
  first: PlayedCard | null,
  rng: Rng,
): Rollout {
  const n = deal.hands.length;
  let hands = deal.hands.map((h) => h.slice());
  let tricks = deal.tricks.slice();
  let goals = bids.slice();
  let won = bids.map((_, s) => tricksWonBy(tricks, s));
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
        const wants = (goals[seat] ?? 0) - (won[seat] ?? 0) > 0;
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
    if (plays.some((p) => isCursedId(p.card))) {
      ({ tricks, hands, bids: goals } = afterTrick(tricks, hands, goals));
      won = goals.map((_, s) => tricksWonBy(tricks, s));
    }
    leader = out.nextLeader ?? winner ?? leader;
    plays = [];
  }
  return { tricks, bids: goals };
}

/** What winning the game is worth, in round points, when the last round is played to win. */
export const WIN_VALUE = 500;

/**
 * How good a played-out round is for the viewer: its score for the round, under the game's
 * scoring and any load or wager. With `toWin`, in the last round of the game, winning the game
 * counts for `WIN_VALUE` points more (half that for a shared win).
 */
export function myScore(
  view: GameView,
  me: SeatIdx,
  { tricks, bids }: Rollout,
  over: { load?: 'cannonball' | 'grapeshot'; wager?: 0 | 10 | 20 } = {},
  toWin = false,
): number {
  const loads = view.loads.map((l, s) => (s === me && over.load ? over.load : (l ?? 'grapeshot')));
  const wagers = view.wagers.map((w, s) => (s === me && over.wager !== undefined ? over.wager : w));
  const handSize = view.config.handSizes[view.round] as number;
  const result = scoreRound(view.round, handSize, bids, tricks, {
    scoring: view.config.scoring,
    loads,
    wagers,
  });
  const mine = result.seats[me]?.total ?? 0;
  if (!toWin || view.round !== view.config.handSizes.length - 1) return mine;
  const final = view.scores.map((sc, s) => sc + (result.seats[s]?.total ?? 0));
  const top = Math.max(...final.filter((_, s) => s !== me));
  const total = final[me] as number;
  return mine + (total > top ? WIN_VALUE : total === top ? WIN_VALUE / 2 : 0);
}
