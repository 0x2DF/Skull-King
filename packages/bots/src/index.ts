import { heuristicBot } from './heuristic.ts';
import { randomBot } from './random.ts';
import type { Bot, BotLevel } from './types.ts';

export * from './types.ts';
export { trashTalk, type Taunt } from './chatter.ts';
export { randomBot } from './random.ts';
export { heuristicBot, winChance } from './heuristic.ts';

export function botFor(level: BotLevel): Bot {
  return level === 'random' ? randomBot : heuristicBot;
}
