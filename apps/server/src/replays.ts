import type { Action, GameConfig, Seat } from '@skull-king/engine';
import type { Replay } from '@skull-king/protocol';

export function toReplay(
  config: GameConfig,
  seats: Seat[],
  seed: string,
  actions: Action[],
): Replay {
  return { config, seats: seats.map((s, i) => ({ id: String(i), name: s.name })), seed, actions };
}

/** Replays of recently finished games, for a server running without a database. */
export class ReplayArchive {
  private games = new Map<string, Replay>();
  private max: number;

  constructor(max = 100) {
    this.max = max;
  }

  add(gameId: string, replay: Replay): void {
    this.games.set(gameId, replay);
    // A Map iterates in insertion order, so the first key is the oldest game.
    if (this.games.size > this.max) this.games.delete(this.games.keys().next().value as string);
  }

  get(gameId: string): Replay | null {
    return this.games.get(gameId) ?? null;
  }
}
