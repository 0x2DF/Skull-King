import {
  cardKind,
  resolveTrick,
  type CardId,
  type GameView,
  type PlayedCard,
  type Trick,
} from '@skull-king/engine';
import { asked, handSizeOf, pick, type Bot, type BotMove, type Rng } from './types.ts';

/**
 * Rough chance that a card wins the trick it is played in. These are judgement calls, tuned by
 * playing bots against each other (see tools/sim), not exact odds.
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
  }
}

const expectedTricks = (hand: readonly CardId[]): number =>
  hand.reduce((sum, c) => sum + winChance(c), 0);

const tricksWon = (view: GameView, seat: number): number =>
  view.tricks.filter((t) => t.done && t.winner === seat).length;

const current = (view: GameView): Trick | undefined => {
  const last = view.tricks[view.tricks.length - 1];
  return last && !last.done ? last : undefined;
};

interface Option {
  card: CardId;
  as?: 'pirate' | 'escape';
  strength: number;
  wins: boolean;
}

/**
 * The Medium bot. Bids the rounded expected number of tricks. Plays to hit the bid: win as cheaply as possible
 * while tricks are still needed, dump the most dangerous card that loses otherwise.
 */
export const mediumBot: Bot = {
  level: 'medium',
  move(view: GameView, rng: Rng): BotMove | null {
    const me = view.viewer;
    const ask = asked(view);
    if (ask === null || me === 'spectator') return null;
    const max = handSizeOf(view);
    const bid = view.bids[me] ?? 0;
    const need = bid - tricksWon(view, me);
    const expected = tricksWon(view, me) + expectedTricks(view.hand);
    switch (ask) {
      case 'bid':
        return { t: 'bid', n: Math.max(0, Math.min(max, Math.round(expectedTricks(view.hand)))) };
      case 'cannon':
        // Cannonball pays only on an exact bid, so take it when the hand clearly backs the bid.
        return {
          t: 'cannon',
          load: Math.abs(expectedTricks(view.hand) - bid) < 0.4 ? 'cannonball' : 'grapeshot',
        };
      case 'wager': {
        const gap = Math.abs(need - expectedTricks(view.hand));
        return { t: 'wager', amount: gap < 0.35 ? 20 : gap < 0.7 ? 10 : 0 };
      }
      case 'harry': {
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
            const over = tricksWon(view, s) - (view.bids[s] ?? 0);
            if (over > worst) {
              worst = over;
              leader = s;
            }
          });
        }
        return { t: 'ability', payload: { ability: 'rosie', leader } };
      }
      case 'bendt': {
        const sorted = view.hand.slice().sort((a, b) => winChance(a) - winChance(b));
        const discard = need > 0 ? sorted.slice(0, 2) : sorted.slice(-2);
        return {
          t: 'ability',
          payload: { ability: 'bendt', discard: [discard[0] as CardId, discard[1] as CardId] },
        };
      }
      case 'juanita':
        return { t: 'ability', payload: { ability: 'juanita' } };
      case 'play':
        return playMove(view, me, need, rng);
    }
  },
};

function playMove(view: GameView, me: number, need: number, rng: Rng): BotMove {
  const trick = current(view);
  const plays: PlayedCard[] = trick ? trick.plays : [];
  const n = view.seats.length;
  const wants = need > 0;

  const options: Option[] = view.legal.flatMap((card): Option[] => {
    const kinds: ('pirate' | 'escape' | undefined)[] =
      cardKind(card).kind === 'tigress' ? ['pirate', 'escape'] : [undefined];
    return kinds.map((as) => {
      const play: PlayedCard = as ? { seat: me, card, as } : { seat: me, card };
      const winner = resolveTrick([...plays, play], n);
      return {
        card,
        ...(as && { as }),
        strength: winChance(card, as),
        wins: winner === plays.length,
      };
    });
  });

  const leading = plays.length === 0;
  let pool: Option[];
  let order: 'low' | 'high';
  if (leading) {
    // Nothing to beat yet: lead strong when tricks are needed, weak otherwise.
    pool = options;
    order = wants ? 'high' : 'low';
  } else if (wants) {
    const winners = options.filter((o) => o.wins);
    pool = winners.length ? winners : options;
    order = 'low'; // win cheaply, or throw away the weakest card
  } else {
    const losers = options.filter((o) => !o.wins);
    pool = losers.length ? losers : options;
    order = losers.length ? 'high' : 'low'; // shed a dangerous card, or win as weakly as possible
  }
  const target = pool.reduce(
    (best, o) => (order === 'low' ? Math.min(best, o.strength) : Math.max(best, o.strength)),
    order === 'low' ? Infinity : -Infinity,
  );
  const chosen = pick(
    pool.filter((o) => Math.abs(o.strength - target) < 1e-9),
    rng,
  );
  return chosen.as
    ? { t: 'play', card: chosen.card, as: chosen.as }
    : { t: 'play', card: chosen.card };
}
