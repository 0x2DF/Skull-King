import { createGame, isError, reduce, type GameState } from '@skull-king/engine';
import type { Replay } from '@skull-king/protocol';
import { describeEvent, logText } from './state/log.ts';

export interface Frame {
  state: GameState;
  /** What happened to get here. */
  lines: string[];
}

/**
 * Re-runs a finished game with the shared engine, one frame per action that did something.
 * Returns null if the log no longer fits the rules (for example after an engine change).
 */
export function buildFrames(replay: Replay): Frame[] | null {
  const created = createGame(replay.config, replay.seats, replay.seed);
  if (isError(created)) return null;
  let state = created;
  const frames: Frame[] = [];
  const names = { game: { seats: replay.seats }, members: [] };
  for (const action of replay.actions) {
    const r = reduce(state, action);
    if ('error' in r) return null;
    state = r.state;
    // Resuming a paused game only restarts the clock: there is nothing to see.
    if (action.t === 'resume') continue;
    const lines = r.events.flatMap((e) => {
      const entry = describeEvent(names, e);
      return entry ? [logText(entry)] : [];
    });
    frames.push({ state, lines });
  }
  return frames.length ? frames : null;
}
