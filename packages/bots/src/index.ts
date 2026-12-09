import { easyBot } from './easy.ts';
import { mediumBot } from './medium.ts';
import { randomBot } from './random.ts';
import type { Bot, BotKind, BotLevel } from './types.ts';

export * from './types.ts';
export { trashTalk, type Taunt } from './chatter.ts';
export { randomBot } from './random.ts';
export { easyBot, EASY_BID_SLIP, EASY_PLAY_SLIP } from './easy.ts';
export { mediumBot, winChance } from './medium.ts';

const BOTS: Record<BotKind, Bot> = { random: randomBot, easy: easyBot, medium: mediumBot };

export function botFor(level: BotKind): Bot {
  return BOTS[level];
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
    default:
      return null;
  }
}
