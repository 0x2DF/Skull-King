import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomView, ServerMessage } from '@skull-king/protocol';
import { LocalGame } from '../src/solo/LocalGame.ts';
import { applyEvent } from '../src/state/events.ts';

/** A LocalGame and the view a page would build from what it sends. */
function play() {
  let view: RoomView | null = null;
  const game = new LocalGame(
    {
      onStatus: () => {},
      onMessage: (m: ServerMessage) => {
        if (m.type === 'snapshot') view = m.payload.view;
        else if (m.type === 'event' && view) view = applyEvent(view, m.payload);
        else if (m.type === 'error') throw new Error(m.payload.message);
      },
    },
    'Ann',
  );
  game.start();
  return { game, view: () => view as RoomView };
}

const wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

describe('single player', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('opens an empty lobby with the player as host', async () => {
    const { game, view } = play();
    await wait();
    expect(view().status).toBe('lobby');
    expect(view().members.map((m) => m.name)).toEqual(['Ann']);
    expect(view().hostId).toBe(view().you.id);
    game.stop();
  });

  it('plays a whole game against bots, then leaving gives a new empty lobby', async () => {
    const { game, view } = play();
    await wait();
    game.send('addBot', { level: 'easy' });
    game.send('addBot', { level: 'medium' });
    game.send('setConfig', { config: { ...view().config, handSizes: [1, 2] } });
    game.send('start', {});
    // Nobody touches the screen: the turn timers move for the player.
    for (let i = 0; i < 600 && view().status !== 'finished'; i++) await wait(1000);
    expect(view().status).toBe('finished');
    expect(view().game?.phase.t).toBe('gameOver');

    game.send('leaveRoom', {});
    await wait();
    expect(view().status).toBe('lobby');
    expect(view().members).toHaveLength(1);
    expect(view().game).toBeNull();
    game.stop();
  });
});
