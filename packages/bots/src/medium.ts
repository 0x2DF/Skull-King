import {
  cardKind,
  enchanted,
  HIDDEN_CARD,
  legalPlaysFor,
  resolveTrick,
  tricksWonBy,
  type CardId,
  type GameView,
  type PlayedCard,
  type SeatIdx,
  type Trick,
} from '@skull-king/engine';
import { sensibleChoice, swapPartner } from './choices.ts';
import { knowledge, Memory, sampleHands, sampleTable, type Knowledge } from './knowledge.ts';
import { asked, handSizeOf, pick, type Bot, type BotMove, type Rng } from './types.ts';

/**
 * Rough chance that a card wins the trick it is played in, from the card alone. A fixed
 * ranking: the Medium bot uses it to guess how opponents order their cards, and to break ties.
 */
export function winChance(card: CardId, as?: 'pirate' | 'escape'): number {
  const k = cardKind(card);
  switch (k.kind) {
    case 'skullKing':
      return 0.9;
    case 'pirate':
      return 0.8;
    case 'tigress':
      return as === 'pirate' ? 0.8 : as === 'escape' ? 0 : 0.55;
    case 'mermaid':
      return 0.3;
    case 'whale':
      return 0.12;
    case 'kraken':
      return 0.05;
    case 'loot':
      return 0.02;
    case 'escape':
      return 0;
    case 'number':
      if (k.suit === 'roger') return 0.2 + (0.55 * (k.value - 1)) / 13;
      return k.value <= 8 ? (0.04 * k.value) / 8 : 0.05 + (0.35 * (k.value - 8)) / 6;
    case 'shipsRat':
      return 0.08; // it needs the Skull King, and no mermaid
    default:
      return 0; // the other Cursed Seas cards are as good as Escapes
  }
}

/** How many sampled tricks each estimate plays out. More is steadier and slower. */
export const MEDIUM_SAMPLES = { bid: 40, play: 32, value: 16 } as const;
/** How often a simulated opponent plays a random legal card instead of a sensible one. */
const OPPONENT_SLIP = 0.15;

export type As = 'pirate' | 'escape' | undefined;
/** The ways a card can be played: a Tigress either way, anything else as itself. */
export const asOptions = (card: CardId): As[] =>
  cardKind(card).kind === 'tigress' ? ['pirate', 'escape'] : [undefined];
export const played = (seat: SeatIdx, card: CardId, as: As): PlayedCard =>
  as ? { seat, card, as } : { seat, card };

/**
 * A quick, sensible card for a simulated player: take the trick cheaply if it wants tricks,
 * otherwise shed its most dangerous card that still loses. Now and then (`slip`) it just plays
 * anything. Null when the hand is empty.
 */
export function greedyPlay(
  seat: SeatIdx,
  hand: readonly CardId[],
  plays: readonly PlayedCard[],
  wants: boolean,
  n: number,
  rng: Rng,
  slip: number = OPPONENT_SLIP,
): PlayedCard | null {
  const legal = legalPlaysFor(hand, plays);
  if (legal.length === 0) return null; // a sampled hand can run dry when few cards are unseen
  // Whoever the Siren calls has no say in the matter.
  if (enchanted(plays) === seat || rng() < slip) {
    const card = pick(legal, rng);
    return played(seat, card, pick(asOptions(card), rng));
  }
  let best: PlayedCard | null = null;
  let bestKey = -Infinity;
  for (const card of legal) {
    for (const as of asOptions(card)) {
      const play = played(seat, card, as);
      const wins = resolveTrick([...plays, play], n) === plays.length;
      const s = winChance(card, as);
      // Wanting: winners first, the cheapest of them. Not wanting: losers first, the strongest.
      const key = wants ? (wins ? 2 - s : -s) : wins ? -1 - s : 1 + s;
      if (key > bestKey) {
        bestKey = key;
        best = play;
      }
    }
  }
  return best;
}

/** Tricks still to be won by `seat` to make its bid, or null before the bids are revealed. */
const needOf = (view: GameView, seat: SeatIdx): number | null => {
  const bid = view.bids[seat];
  if (bid === null || bid === undefined) return null;
  return bid - tricksWonBy(view.tricks, seat);
};

/** Whether a simulated opponent tries to win: from its bid if known, else a coin flip. */
const wantsOf = (view: GameView, seat: SeatIdx, rng: Rng): boolean => {
  const need = needOf(view, seat);
  return need === null ? rng() < 0.5 : need > 0;
};

const current = (view: GameView): Trick | undefined => {
  const last = view.tricks[view.tricks.length - 1];
  return last && !last.done ? last : undefined;
};

/** Chance that playing `card` now wins the current trick, given what is already on the table. */
function chanceNow(view: GameView, k: Knowledge, card: CardId, as: As, rng: Rng): number {
  const plays = current(view)?.plays ?? [];
  const n = k.seats;
  const after = Array.from({ length: n - plays.length - 1 }, (_, j) => (k.me + 1 + j) % n);
  const mine = played(k.me, card, as);
  const fog = plays.some((p) => p.card === HIDDEN_CARD);
  if (after.length === 0 && !fog) return resolveTrick([...plays, mine], n) === plays.length ? 1 : 0;
  let wins = 0;
  for (let i = 0; i < MEDIUM_SAMPLES.play; i++) {
    const { hands, plays: shown } = sampleTable(k, after, view.handCounts, plays, rng);
    const trick = [...shown, mine];
    for (const seat of after) {
      const p = greedyPlay(seat, hands.get(seat) ?? [], trick, wantsOf(view, seat, rng), n, rng);
      if (p) trick.push(p);
    }
    if (resolveTrick(trick, n) === plays.length) wins++;
  }
  return wins / MEDIUM_SAMPLES.play;
}

/**
 * Chance that `card` wins a trick later in the round: played from a random place at the table,
 * against plausible hands dealt from the cards still unseen.
 */
function chanceLater(view: GameView, k: Knowledge, card: CardId, samples: number, rng: Rng) {
  const n = k.seats;
  const others = Array.from({ length: n - 1 }, (_, j) => (k.me + 1 + j) % n);
  const as: As = cardKind(card).kind === 'tigress' ? 'pirate' : undefined;
  let wins = 0;
  for (let i = 0; i < samples; i++) {
    const hands = sampleHands(k, others, view.handCounts, rng);
    const at = Math.floor(rng() * n);
    const trick: PlayedCard[] = [];
    let mine = -1;
    others.forEach((seat, j) => {
      if (j === at) mine = trick.push(played(k.me, card, as)) - 1;
      const p = greedyPlay(seat, hands.get(seat) ?? [], trick, wantsOf(view, seat, rng), n, rng);
      if (p) trick.push(p);
    });
    if (mine < 0) mine = trick.push(played(k.me, card, as)) - 1;
    if (resolveTrick(trick, n) === mine) wins++;
  }
  return wins / samples;
}

/** Expected tricks from the cards in hand, each judged against the cards still unseen. */
const expectedTricks = (view: GameView, k: Knowledge, samples: number, rng: Rng): number =>
  view.hand.reduce((sum, c) => sum + chanceLater(view, k, c, samples, rng), 0);

const wonBy = (view: GameView, seat: number): number => tricksWonBy(view.tricks, seat);

interface Option {
  card: CardId;
  as?: 'pirate' | 'escape';
  /** Chance it wins this trick. */
  now: number;
  /** What the card is worth later: its chance of winning a future trick. */
  later: number;
}

/**
 * The Medium bot. Counts the cards played and remembers what it was shown, then estimates by
 * sampling plausible opponent hands: its bid is the expected number of tricks, and each play
 * weighs the chance of taking this trick against the value of keeping the card for later.
 */
export function createMediumBot(): Bot {
  const memory = new Memory();
  return {
    level: 'medium',
    move(view: GameView, rng: Rng): BotMove | null {
      const me = view.viewer;
      const ask = asked(view);
      if (ask === null || me === 'spectator') return null;
      memory.observe(view);
      const k = knowledge(view, memory);
      const max = handSizeOf(view);
      const bid = view.bids[me] ?? 0;
      const need = bid - wonBy(view, me);
      switch (ask) {
        case 'bid': {
          const e = expectedTricks(view, k, MEDIUM_SAMPLES.bid, rng);
          return { t: 'bid', n: Math.max(0, Math.min(max, Math.round(e))) };
        }
        case 'cannon': {
          // Cannonball pays only on an exact bid, so take it when the hand clearly backs the bid.
          const e = expectedTricks(view, k, MEDIUM_SAMPLES.bid, rng);
          return { t: 'cannon', load: Math.abs(e - bid) < 0.4 ? 'cannonball' : 'grapeshot' };
        }
        case 'wager': {
          const gap = Math.abs(need - expectedTricks(view, k, MEDIUM_SAMPLES.value, rng));
          return { t: 'wager', amount: gap < 0.35 ? 20 : gap < 0.7 ? 10 : 0 };
        }
        case 'harry': {
          const expected = wonBy(view, me) + expectedTricks(view, k, MEDIUM_SAMPLES.value, rng);
          const options = ([-1, 0, 1] as const).filter((d) => bid + d >= 0 && bid + d <= max);
          let best: -1 | 0 | 1 = 0;
          let bestGap = Infinity;
          for (const d of options) {
            const gap = Math.abs(bid + d - expected);
            if (gap < bestGap - 1e-9) {
              best = d;
              bestGap = gap;
            }
          }
          return { t: 'ability', payload: { ability: 'harry', delta: best } };
        }
        case 'rosie': {
          // Lead yourself when tricks are still needed, otherwise hand the lead to whoever has
          // taken the most tricks beyond their bid (they want to lose, and so lead low).
          let leader: number = me;
          if (need <= 0) {
            let worst = -Infinity;
            view.seats.forEach((_, s) => {
              const over = wonBy(view, s) - (view.bids[s] ?? 0);
              if (over > worst) {
                worst = over;
                leader = s;
              }
            });
          }
          return { t: 'ability', payload: { ability: 'rosie', leader } };
        }
        case 'bendt': {
          const value = new Map(
            view.hand.map((c) => [c, chanceLater(view, k, c, MEDIUM_SAMPLES.value, rng)]),
          );
          const sorted = view.hand.slice().sort((a, b) => value.get(a)! - value.get(b)!);
          const discard = (need > 0 ? sorted.slice(0, 2) : sorted.slice(-2)) as [CardId, CardId];
          memory.discarded(view, discard);
          return { t: 'ability', payload: { ability: 'bendt', discard } };
        }
        case 'juanita':
          return { t: 'ability', payload: { ability: 'juanita' } };
        case 'navigator':
        case 'lookout':
        case 'siren':
        case 'underTheTable':
          return { t: 'choose', payload: sensibleChoice(view, k, ask, rng) };
        case 'look':
          return { t: 'choose', payload: { choice: 'look' } };
        case 'swap': {
          // Part with the card that fits the bid the least.
          const value = new Map(
            view.hand.map((c) => [c, chanceLater(view, k, c, MEDIUM_SAMPLES.value, rng)]),
          );
          const card = (
            lowest(view.hand, (c) => (need > 0 ? 1 : -1) * (value.get(c) as number)) as CardId[]
          )[0] as CardId;
          memory.gave(card, swapPartner(view) as SeatIdx);
          return { t: 'choose', payload: { choice: 'swap', card } };
        }
        case 'play':
          return playMove(view, k, need, rng);
      }
    },
  };
}

function playMove(view: GameView, k: Knowledge, need: number, rng: Rng): BotMove {
  const later = new Map<CardId, number>();
  const options: Option[] = view.legal.flatMap((card) => {
    if (!later.has(card)) later.set(card, chanceLater(view, k, card, MEDIUM_SAMPLES.value, rng));
    return asOptions(card).map((as) => ({
      card,
      ...(as && { as }),
      now: chanceNow(view, k, card, as, rng),
      // Kept as an Escape, a Tigress is not dead weight: don't count it as a card to shed.
      later: as === 'escape' ? 0 : (later.get(card) as number),
    }));
  });

  const tricksLeft = (handSizeOf(view) as number) - view.tricks.filter((t) => t.done).length;
  let chosen: Option[];
  if (need > 0) {
    // Take it with the cheapest card that is likely to hold. Short of that, go for the best
    // chance when every trick left is needed, or else save the strong cards and dump a weak one.
    const sure = options.filter((o) => o.now >= 0.6);
    if (sure.length) chosen = lowest(sure, (o) => o.later);
    else if (need >= tricksLeft) chosen = lowest(options, (o) => -o.now);
    else {
      const best = lowest(options, (o) => -o.now);
      chosen = (best[0] as Option).now >= 0.35 ? best : lowest(options, (o) => o.later);
    }
  } else {
    // Lose it, shedding the card most likely to win a trick later.
    const least = Math.min(...options.map((o) => o.now));
    chosen = lowest(
      options.filter((o) => o.now <= least + 0.05),
      (o) => -o.later,
    );
  }
  const o = pick(chosen, rng);
  return o.as ? { t: 'play', card: o.card, as: o.as } : { t: 'play', card: o.card };
}

/** The options with the lowest key (ties within a hair kept, to be picked at random). */
function lowest<T>(items: readonly T[], key: (t: T) => number): T[] {
  const min = Math.min(...items.map(key));
  return items.filter((t) => key(t) <= min + 1e-9);
}
