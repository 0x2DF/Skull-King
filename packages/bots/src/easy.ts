import type { CardId, GameView } from '@skull-king/engine';
import { createMediumBot } from './medium.ts';
import { randomBot } from './random.ts';
import { asked, handSizeOf, type Bot, type BotMove, type Rng } from './types.ts';

/** How often the Easy bot misjudges its bid by one trick. */
export const EASY_BID_SLIP = 0.3;
/** How often the Easy bot plays a random legal card instead of a sensible one. */
export const EASY_PLAY_SLIP = 0.2;

/**
 * The Easy bot: the Medium bot's judgement with a careless streak. It misjudges some bids by
 * one, plays a random card now and then, and never takes a risk with a pirate's ability: it
 * wagers nothing, keeps its bid, keeps the lead and keeps what Bendt draws. It also forgets what
 * Juanita showed it (it never looks).
 */
export function createEasyBot(): Bot {
  const mediumBot = createMediumBot();
  return {
    level: 'easy',
    move(view: GameView, rng: Rng): BotMove | null {
      const me = view.viewer;
      const ask = asked(view);
      if (ask === null || me === 'spectator') return null;
      switch (ask) {
        case 'bid': {
          const move = mediumBot.move(view, rng);
          if (move?.t !== 'bid' || rng() >= EASY_BID_SLIP) return move;
          const n = move.n + (rng() < 0.5 ? -1 : 1);
          return { t: 'bid', n: Math.max(0, Math.min(handSizeOf(view), n)) };
        }
        case 'play':
        // As careless with what a card asks as with the card itself.
        case 'navigator':
        case 'lookout':
        case 'siren':
        case 'underTheTable':
        case 'look':
        case 'swap':
          return (rng() < EASY_PLAY_SLIP ? randomBot : mediumBot).move(view, rng);
        case 'cannon':
          return { t: 'cannon', load: 'grapeshot' };
        case 'wager':
          return { t: 'wager', amount: 0 };
        case 'harry':
          return { t: 'ability', payload: { ability: 'harry', delta: 0 } };
        case 'rosie':
          return { t: 'ability', payload: { ability: 'rosie', leader: me } };
        case 'bendt':
          return {
            t: 'ability',
            payload: {
              ability: 'bendt',
              discard: [view.drawn[0], view.drawn[1]] as [CardId, CardId],
            },
          };
        case 'juanita':
          return { t: 'ability', payload: { ability: 'juanita' } };
      }
    },
  };
}
