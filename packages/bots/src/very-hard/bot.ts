import { cursedSeasOn, type CardId, type GameConfig, type GameView } from '@skull-king/engine';
import { createHardBot } from '../hard.ts';
import { asOptions, type As } from '../medium.ts';
import { asked, type Bot, type BotMove, type Rng } from '../types.ts';
import { describer, encode, outputOf, type Choice } from './inputs.ts';
import { MAX_HAND, MAX_ROUNDS } from './layout.ts';
import { rate } from './net.ts';
import { Recall, type Position } from './position.ts';
import { veryHardWeights } from './weights.ts';

/** Whether the network has room for a game under these rules. It has never seen the Cursed Seas. */
export const fitsNetwork = (config: GameConfig): boolean =>
  !cursedSeasOn(config) &&
  config.handSizes.length <= MAX_ROUNDS &&
  config.handSizes.every((h) => h <= MAX_HAND);

/** The option the network rates highest, the first of equals. */
function best<T extends Choice>(position: Position, options: readonly T[]): T {
  if (options.length === 1) return options[0] as T;
  const facts = describer(position);
  const scores = rate(
    veryHardWeights(),
    encode(position),
    options.map((o) => ({ output: outputOf(o), facts: facts(o) })),
  );
  let at = 0;
  scores.forEach((s, i) => {
    if (s > (scores[at] as number)) at = i;
  });
  return options[at] as T;
}

/**
 * The Very hard bot: a neural network that learned from millions of games against itself. It
 * takes the move it rates most likely to win the game, one pass through the network per
 * decision. Games it has no room for, or with Cursed Seas cards, are left to the Hard bot.
 */
export function createVeryHardBot(): Bot {
  const recall = new Recall();
  const hard = createHardBot();

  return {
    level: 'veryHard',
    move(view: GameView, rng: Rng): BotMove | null {
      if (!fitsNetwork(view.config)) return hard.move(view, rng);
      const ask = asked(view);
      if (ask === null) return null;
      const position = recall.observe(view);
      const max = position.handSize;

      switch (ask) {
        case 'bid': {
          const options = Array.from({ length: max + 1 }, (_, n) => ({ t: 'bid' as const, n }));
          return { t: 'bid', n: best(position, options).n };
        }
        case 'cannon': {
          const options = [false, true].map((ball) => ({ t: 'cannon' as const, ball }));
          return { t: 'cannon', load: best(position, options).ball ? 'cannonball' : 'grapeshot' };
        }
        case 'play': {
          const legal = view.legal.slice().sort((a, b) => a - b);
          const options = legal.flatMap((card) =>
            asOptions(card).map((as: As) => ({ t: 'card' as const, card, ...(as && { as }) })),
          );
          const { card, as } = best(position, options);
          return as ? { t: 'play', card, as } : { t: 'play', card };
        }
        case 'wager': {
          const options = ([0, 10, 20] as const).map((amount) => ({
            t: 'wager' as const,
            amount,
          }));
          return { t: 'wager', amount: best(position, options).amount };
        }
        case 'harry': {
          const bid = position.bids[position.me] as number;
          const options = ([0, -1, 1] as const)
            .filter((d) => bid + d >= 0 && bid + d <= max)
            .map((delta) => ({ t: 'change' as const, delta }));
          const { delta } = best(position, options);
          return { t: 'ability', payload: { ability: 'harry', delta } };
        }
        case 'rosie': {
          const options = Array.from({ length: position.players }, (_, steps) => ({
            t: 'leader' as const,
            steps,
          }));
          const leader = (position.me + best(position, options).steps) % position.players;
          return { t: 'ability', payload: { ability: 'rosie', leader } };
        }
        case 'bendt': {
          // The network puts the two back one at a time, seeing the first gone for the second.
          let now = position;
          const discard = [0, 1].map(() => {
            const options = now.hand.map((card) => ({ t: 'discard' as const, card }));
            const { card } = best(now, options);
            now = recall.discard(now, card);
            return card;
          }) as [CardId, CardId];
          return { t: 'ability', payload: { ability: 'bendt', discard } };
        }
        case 'juanita':
          return { t: 'ability', payload: { ability: 'juanita' } };
        default:
          return hard.move(view, rng); // only Cursed Seas cards ask anything else
      }
    },
  };
}
