import { buildDeck } from './cards.ts';
import type { GameConfig, RuleError } from './types.ts';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;

/** 10 rounds, round r deals r cards; with 8 players the hand size is capped at 8. */
export function defaultHandSizes(players: number): number[] {
  const cap = players >= 8 ? 8 : 10;
  return Array.from({ length: 10 }, (_, i) => Math.min(i + 1, cap));
}

export function defaultConfig(players = 4): GameConfig {
  return {
    handSizes: defaultHandSizes(players),
    scoring: 'classic',
    cards: { tigress: false, loot: false, kraken: false, whale: false },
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
  // Optional cards and rules arrive with milestone M5; the shape is already complete.
  if (
    config.cards.tigress ||
    config.cards.loot ||
    config.cards.kraken ||
    config.cards.whale ||
    config.pirateAbilities ||
    config.cannon ||
    config.scoring !== 'classic'
  ) {
    return {
      code: 'unsupported',
      message: 'special cards and Rascal scoring are not implemented yet',
    };
  }
  return null;
}
