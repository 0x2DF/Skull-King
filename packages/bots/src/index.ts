import { createEasyBot } from './easy.ts';
import { createHardBot } from './hard.ts';
import { createMediumBot } from './medium.ts';
import { randomBot } from './random.ts';
import type { Bot, BotKind, BotLevel } from './types.ts';
import { createVeryHardBot } from './very-hard/bot.ts';

export * from './types.ts';
export { trashTalk, type Taunt } from './chatter.ts';
export {
  knowledge,
  knownVoids,
  Memory,
  sampleHands,
  sampleTable,
  type Knowledge,
} from './knowledge.ts';
export { sensibleChoice } from './choices.ts';
export { randomBot } from './random.ts';
export { createEasyBot, EASY_BID_SLIP, EASY_PLAY_SLIP } from './easy.ts';
export { createMediumBot, MEDIUM_SAMPLES, winChance } from './medium.ts';
export {
  createHardBot,
  HARD_BUDGET,
  HARD_OPTIONS,
  type HardBudget,
  type HardOptions,
} from './hard.ts';
export { createVeryHardBot, fitsNetwork } from './very-hard/bot.ts';
export { loadVeryHard } from './very-hard/weights.ts';
export { myScore, playOut, WIN_VALUE, type Deal, type Rollout } from './rollout.ts';

/**
 * A bot for one seat. Bots remember what they were shown (Juanita's look, Bendt's discards),
 * so give each seat its own, and a fresh one each game.
 */
export function createBot(level: BotKind): Bot {
  switch (level) {
    case 'random':
      return randomBot;
    case 'easy':
      return createEasyBot();
    case 'medium':
      return createMediumBot();
    case 'hard':
      return createHardBot();
    case 'veryHard':
      return createVeryHardBot();
  }
}

/**
 * The level a stored bot seat id (`bot:<level>:<hex>`) names. Seats saved before the lobby
 * had difficulties say `heuristic` (now Medium) or `random` (now Easy).
 */
export function storedBotLevel(stored: string | undefined): BotLevel | null {
  switch (stored) {
    case 'easy':
    case 'random':
      return 'easy';
    case 'medium':
    case 'heuristic':
      return 'medium';
    case 'hard':
      return 'hard';
    case 'veryHard':
      return 'veryHard';
    default:
      return null;
  }
}
