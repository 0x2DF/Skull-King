import { cardKind, type CardId } from '@skull-king/engine';
import { NAMED_SUITS, targetsFor } from './choices.ts';
import { asked, handSizeOf, pick, type Bot, type BotMove, type Rng } from './types.ts';
import type { GameView } from '@skull-king/engine';

/** Picks uniformly among the legal moves. A useful baseline and a way to stress the engine. */
export const randomBot: Bot = {
  level: 'random',
  move(view: GameView, rng: Rng): BotMove | null {
    const me = view.viewer;
    const ask = asked(view);
    if (ask === null || me === 'spectator') return null;
    switch (ask) {
      case 'bid':
        return { t: 'bid', n: Math.floor(rng() * (handSizeOf(view) + 1)) };
      case 'cannon':
        return { t: 'cannon', load: rng() < 0.5 ? 'cannonball' : 'grapeshot' };
      case 'wager':
        return { t: 'wager', amount: pick([0, 10, 20] as const, rng) };
      case 'play': {
        const card = pick(view.legal, rng);
        return cardKind(card).kind === 'tigress'
          ? { t: 'play', card, as: rng() < 0.5 ? 'pirate' : 'escape' }
          : { t: 'play', card };
      }
      case 'harry': {
        const bid = view.bids[me] as number;
        const options = ([-1, 0, 1] as const).filter(
          (d) => bid + d >= 0 && bid + d <= handSizeOf(view),
        );
        return { t: 'ability', payload: { ability: 'harry', delta: pick(options, rng) } };
      }
      case 'rosie':
        return {
          t: 'ability',
          payload: { ability: 'rosie', leader: Math.floor(rng() * view.seats.length) },
        };
      case 'bendt': {
        const hand: CardId[] = view.hand.slice();
        const a = hand.splice(Math.floor(rng() * hand.length), 1)[0] as CardId;
        const b = pick(hand, rng);
        return { t: 'ability', payload: { ability: 'bendt', discard: [a, b] } };
      }
      case 'juanita':
        return { t: 'ability', payload: { ability: 'juanita' } };
      case 'navigator':
        return { t: 'choose', payload: { choice: ask, suit: pick(NAMED_SUITS, rng) } };
      case 'lookout':
      case 'siren':
      case 'underTheTable':
        return { t: 'choose', payload: { choice: ask, target: pick(targetsFor(view, ask), rng) } };
      case 'look':
        return { t: 'choose', payload: { choice: 'look' } };
      case 'swap':
        return { t: 'choose', payload: { choice: 'swap', card: pick(view.hand, rng) } };
    }
  },
};
