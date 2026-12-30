import {
  cursedCard,
  HIDDEN_CARD,
  type CardId,
  type GameView,
  type Load,
  type PlayedCard,
  type SeatIdx,
  type Suit,
  type Trick,
} from '@skull-king/engine';
import { NAMED_SUITS, sensibleChoice, swapped, swapPartner, targetsFor } from './choices.ts';
import { knowledge, Memory, sampleTable, type Knowledge } from './knowledge.ts';
import { asOptions, played, winChance, type As } from './medium.ts';
import { myScore, playOut, type Deal, type Rollout } from './rollout.ts';
import { asked, handSizeOf, seededRng, type Bot, type BotMove, type Rng } from './types.ts';

/**
 * How hard the Hard bot thinks: `deals` sampled deals per decision, every option played out on
 * each, stopping early once `maxMs` has passed (after at least `minDeals`).
 */
export interface HardBudget {
  deals: number;
  minDeals: number;
  maxMs: number;
}
export const HARD_BUDGET: HardBudget = {
  deals: 128,
  minDeals: 8,
  maxMs: 200,
};

/** How the Hard bot plays: its budget, and which refinements are on. */
export interface HardOptions extends HardBudget {
  /** In the last round, value winning the game, not just the round's score. */
  playToWin: boolean;
}
export const HARD_OPTIONS: HardOptions = {
  ...HARD_BUDGET,
  playToWin: true,
};

/** How sharply a sampled hand is discounted for not matching its owner's bid (in tricks). */
const BID_SPREAD = 1.2;

interface Sample {
  deal: Deal;
  /** How well the deal explains the bids already made, relative to the others. */
  weight: number;
  /** Everyone's bid: the real ones once revealed, otherwise a guess from the sampled hand. */
  bids: number[];
}

const now = (): number => globalThis.performance?.now() ?? Date.now();

/** A hand's rough worth in tricks, from the fixed per-card ranking. Cheap, for weighting. */
const roughTricks = (cards: readonly CardId[]): number =>
  cards.reduce((sum, c) => sum + winChance(c), 0);

const current = (view: GameView): Trick | undefined => {
  const last = view.tricks[view.tricks.length - 1];
  return last && !last.done ? last : undefined;
};

/** Who leads the next card to be played: the trick in progress, or the one about to open. */
function nextLeader(view: GameView, me: SeatIdx): SeatIdx {
  const trick = current(view);
  if (trick) return trick.leader;
  // Before the first trick the player left of the dealer leads; after an ability the trick
  // winner (the bot itself) does.
  return view.tricks.length === 0 ? (view.dealer + 1) % view.seats.length : me;
}

const SHUFFLES: readonly CardId[] = [cursedCard('maelstrom'), cursedCard('ledger')];

/** Whether hands or bids have been passed round, so a bid says nothing about its owner's hand. */
const passedRound = (view: GameView): boolean =>
  view.tricks.some((t) => t.done && t.plays.some((p) => SHUFFLES.includes(p.card)));

/** Deal the unseen cards to the opponents, and weigh the deal by how well it fits their bids. */
function sample(view: GameView, k: Knowledge, leader: SeatIdx, rng: Rng): Sample {
  const n = view.seats.length;
  const others = Array.from({ length: n - 1 }, (_, j) => (k.me + 1 + j) % n);
  const trick = current(view);
  const { hands: dealt, plays } = sampleTable(
    k,
    others,
    view.handCounts,
    trick ? trick.plays : [],
    rng,
  );
  const hands = view.seats.map((_, s) => (s === k.me ? view.hand.slice() : (dealt.get(s) ?? [])));
  const done = view.tricks.filter((t) => t.done);
  const max = handSizeOf(view);
  const blind = passedRound(view);
  let weight = 1;
  const bids = view.seats.map((_, s) => {
    if (s === k.me) return view.bids[s] ?? 0;
    const bid = view.bids[s];
    if (blind && bid !== null && bid !== undefined) return bid;
    const playedBy = [...done.map((t) => t.plays), plays].flatMap((t) =>
      t.filter((p) => p.seat === s && p.card !== HIDDEN_CARD).map((p) => p.card),
    );
    const rough = roughTricks([...(hands[s] as CardId[]), ...playedBy]);
    if (bid === null || bid === undefined) return Math.max(0, Math.min(max, Math.round(rough)));
    weight *= Math.exp(-((rough - bid) ** 2) / (2 * BID_SPREAD ** 2));
    return bid;
  });
  return {
    deal: { me: k.me, hands, tricks: done, leader, plays: plays.slice() },
    weight,
    bids,
  };
}

/**
 * The Hard bot. For every decision it samples deals of the unseen cards that fit what it has
 * seen (cards played, voids, Juanita's look, Bendt's discards), weighs each by how well it
 * explains the bids, plays the rest of the round out under every option, and takes the option
 * with the best expected score for the round. Pirate abilities are judged the same way.
 *
 * Skull King hides most of the cards, so no bot can play perfectly; this is the strongest
 * practical approach, limited by its budget and by how well its simulated players play.
 */
export function createHardBot(options: Partial<HardOptions> = {}): Bot {
  const budget: HardOptions = { ...HARD_OPTIONS, ...options };
  const memory = new Memory();

  /**
   * The option with the best weighted mean score. Every option is played out on the same deals
   * with the same random stream, so the comparison is fair even with few samples.
   */
  function best<T>(
    view: GameView,
    k: Knowledge,
    leader: SeatIdx,
    options: readonly T[],
    score: (s: Sample, option: T, rng: Rng) => number,
    rng: Rng,
  ): T {
    if (options.length === 1) return options[0] as T;
    const totals = options.map(() => 0);
    const start = now();
    for (let d = 0; d < budget.deals; d++) {
      if (d >= budget.minDeals && now() - start > budget.maxMs) break;
      const s = sample(view, k, leader, rng);
      if (s.weight === 0) continue;
      const seed = Math.floor(rng() * 2 ** 32);
      options.forEach((o, i) => {
        totals[i] = (totals[i] as number) + s.weight * score(s, o, seededRng(seed));
      });
    }
    let at = 0;
    totals.forEach((t, i) => {
      if (t > (totals[at] as number)) at = i;
    });
    return options[at] as T;
  }

  return {
    level: 'hard',
    move(view: GameView, rng: Rng): BotMove | null {
      const me = view.viewer;
      const ask = asked(view);
      if (ask === null || me === 'spectator') return null;
      memory.observe(view);
      const k = knowledge(view, memory);
      const max = handSizeOf(view);
      const leader = nextLeader(view, me);
      const bid = view.bids[me] ?? 0;
      const value = (r: Rollout, over: { load?: Load; wager?: 0 | 10 | 20 } = {}): number =>
        myScore(view, me, r, over, budget.playToWin);
      const outcome = (
        s: Sample,
        bids: readonly number[],
        rng: Rng,
        first: PlayedCard | null = null,
      ) => playOut(s.deal, bids, max, first, rng);
      const withBid = (bids: readonly number[], b: number) =>
        bids.map((x, s) => (s === me ? b : x));

      switch (ask) {
        case 'bid': {
          const n = best(
            view,
            k,
            leader,
            Array.from({ length: max + 1 }, (_, b) => b),
            (s, b, r) => {
              const bids = withBid(s.bids, b);
              return value(outcome(s, bids, r));
            },
            rng,
          );
          return { t: 'bid', n };
        }
        case 'play': {
          const options = view.legal.flatMap((card) =>
            asOptions(card).map((as): PlayedCard => played(me, card, as)),
          );
          const o = best(
            view,
            k,
            leader,
            options,
            (s, first, r) => value(outcome(s, s.bids, r, first)),
            rng,
          );
          return o.as
            ? { t: 'play', card: o.card, as: o.as as Exclude<As, undefined> }
            : { t: 'play', card: o.card };
        }
        case 'cannon': {
          const load = best<Load>(
            view,
            k,
            leader,
            ['cannonball', 'grapeshot'],
            (s, l, r) => value(outcome(s, s.bids, r), { load: l }),
            rng,
          );
          return { t: 'cannon', load };
        }
        case 'wager': {
          const amount = best<0 | 10 | 20>(
            view,
            k,
            leader,
            [0, 10, 20],
            (s, w, r) => value(outcome(s, s.bids, r), { wager: w }),
            rng,
          );
          return { t: 'wager', amount };
        }
        case 'harry': {
          const options = ([0, -1, 1] as const).filter((d) => bid + d >= 0 && bid + d <= max);
          const delta = best(
            view,
            k,
            leader,
            options,
            (s, d, r) => {
              const bids = withBid(s.bids, bid + d);
              return value(outcome(s, bids, r));
            },
            rng,
          );
          return { t: 'ability', payload: { ability: 'harry', delta } };
        }
        case 'rosie': {
          const seats = view.seats.map((_, s) => s);
          const chosen = best(
            view,
            k,
            leader,
            [me, ...seats.filter((s) => s !== me)],
            (s, l, r) => value(playOut({ ...s.deal, leader: l }, s.bids, max, null, r)),
            rng,
          );
          return { t: 'ability', payload: { ability: 'rosie', leader: chosen } };
        }
        case 'bendt': {
          const discard = best(
            view,
            k,
            leader,
            discardPairs(view.hand),
            (s, pair, r) => {
              const hands = s.deal.hands.map((h, seat) =>
                seat === me ? h.filter((c) => c !== pair[0] && c !== pair[1]) : h,
              );
              return value(playOut({ ...s.deal, hands }, s.bids, max, null, r));
            },
            rng,
          );
          memory.discarded(view, discard);
          return { t: 'ability', payload: { ability: 'bendt', discard } };
        }
        case 'juanita':
          return { t: 'ability', payload: { ability: 'juanita' } };
        case 'navigator': {
          const suit = best<Suit>(
            view,
            k,
            leader,
            NAMED_SUITS,
            (s, suit, r) => value(playOut(marked(s.deal, { suit }), s.bids, max, null, r)),
            rng,
          );
          return { t: 'choose', payload: { choice: ask, suit } };
        }
        case 'siren': {
          const target = best(
            view,
            k,
            leader,
            targetsFor(view, ask),
            (s, target, r) => value(playOut(marked(s.deal, { target }), s.bids, max, null, r)),
            rng,
          );
          return { t: 'choose', payload: { choice: ask, target } };
        }
        case 'lookout':
        case 'underTheTable':
          return { t: 'choose', payload: sensibleChoice(view, k, ask, rng) };
        case 'look':
          return { t: 'choose', payload: { choice: 'look' } };
        case 'swap': {
          const other = swapPartner(view) as SeatIdx;
          const card = best(
            view,
            k,
            leader,
            view.hand,
            (s, card, r) => {
              // Whatever comes back could be any card of theirs.
              const theirs = s.deal.hands[other] as CardId[];
              const got = theirs[Math.floor(r() * theirs.length)];
              const hands = swapped(s.deal.hands, me, other, card, got);
              return value(playOut({ ...s.deal, hands }, s.bids, max, null, r));
            },
            rng,
          );
          memory.gave(card, other);
          return { t: 'choose', payload: { choice: 'swap', card } };
        }
      }
    },
  };
}

/** The deal with a choice written on the last card played, the one that asked for it. */
const marked = (deal: Deal, mark: { suit: Suit } | { target: SeatIdx }): Deal => ({
  ...deal,
  plays: deal.plays.map((p, i) => (i === deal.plays.length - 1 ? { ...p, ...mark } : p)),
});

/**
 * Pairs worth considering for Bendt's discard: among the four weakest and four strongest cards,
 * since keeping or shedding strength is what the choice is about. At most 28 pairs.
 */
function discardPairs(hand: readonly CardId[]): [CardId, CardId][] {
  const sorted = hand.slice().sort((a, b) => winChance(a) - winChance(b));
  const pool = [...new Set([...sorted.slice(0, 4), ...sorted.slice(-4)])];
  const pairs: [CardId, CardId][] = [];
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) pairs.push([pool[i] as CardId, pool[j] as CardId]);
  }
  return pairs;
}
