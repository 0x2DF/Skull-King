import { buildDeck } from './cards.ts';
import { CURSED_CARDS, type CursedCard, type GameConfig, type RuleError } from './types.ts';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;

/** 10 rounds, round r deals r cards; with 8 players the hand size is capped at 8. */
export function defaultHandSizes(players: number): number[] {
  const cap = players >= 8 ? 8 : 10;
  return Array.from({ length: 10 }, (_, i) => Math.min(i + 1, cap));
}

const repeat = (counts: number[], times: number): number[] =>
  counts.flatMap((c) => Array<number>(times).fill(c));

/** Variable card counts from the rulebook (p.27). */
export const HAND_SIZE_PRESETS = {
  evenKeeled: repeat([2, 4, 6, 8, 10], 2),
  skipToTheBrawl: [6, 7, 8, 9, 10],
  swiftNSaltySkirmish: Array<number>(5).fill(5),
  broadsideBarrage: Array<number>(10).fill(10),
  whirlpool: repeat([9, 7, 5, 3, 1], 2),
  pastYourBedtime: [1],
} satisfies Record<string, readonly number[]>;

export type HandSizePreset = keyof typeof HAND_SIZE_PRESETS;

/** Every Cursed Seas card switched on, or off. */
export const cursedSeas = (on: boolean): Record<CursedCard, boolean> =>
  Object.fromEntries(CURSED_CARDS.map((kind) => [kind, on])) as Record<CursedCard, boolean>;

export function defaultConfig(players = 4): GameConfig {
  return {
    handSizes: defaultHandSizes(players),
    scoring: 'classic',
    cards: { tigress: false, loot: false, kraken: false, whale: false },
    cursed: cursedSeas(false),
    pirateAbilities: false,
    cannon: false,
    timeouts: { bidMs: 30_000, playMs: 20_000, abilityMs: 20_000 },
  };
}

/** Returns an error if the config can't be played with this many players. */
export function validateConfig(config: GameConfig, players: number): RuleError | null {
  const bad = (message: string): RuleError => ({ code: 'invalidConfig', message });
  if (players < MIN_PLAYERS || players > MAX_PLAYERS) {
    return bad(`Skull King needs ${MIN_PLAYERS}–${MAX_PLAYERS} players`);
  }
  if (config.handSizes.length === 0) return bad('at least one round is required');
  const deck = buildDeck(config).length;
  for (const h of config.handSizes) {
    if (!Number.isInteger(h) || h < 1) return bad('hand sizes must be positive integers');
    if (h * players > deck)
      return bad(`${h} cards x ${players} players exceeds the deck (${deck})`);
  }
  if (config.cannon && config.scoring !== 'rascal') {
    return bad('Cannonball/Grapeshot needs Rascal scoring');
  }
  return null;
}
