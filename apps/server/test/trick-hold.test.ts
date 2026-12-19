import { afterEach, describe, expect, it } from 'vitest';
import { legalPlays } from '@skull-king/engine';
import {
  drive,
  fast,
  joinAll,
  makeRoom,
  msg,
  send,
  startGame,
  until,
  type Harness,
} from './helpers.ts';

const rooms: Harness[] = [];
const stops: (() => void)[] = [];
afterEach(() => {
  stops.splice(0).forEach((s) => s());
  rooms.splice(0).forEach((h) => h.room.dispose());
});
const mk = (...a: Parameters<typeof makeRoom>) => {
  const h = makeRoom(...a);
  rooms.push(h);
  return h;
};

const config = fast({
  handSizes: [2],
  timeouts: { bidMs: 60_000, playMs: 20_000, abilityMs: 20_000 },
});

describe('trick hold', () => {
  it('takes no card until the finished trick has been seen, then starts the turn clock', async () => {
    const h = mk({ config, limits: { trickHoldMs: 60_000 } });
    await startGame(h);
    for (const id of h.ids) await send(h, id, msg('bid', { n: 0 }));
    const playOne = async () => {
      const g = h.room.game!;
      if (g.phase.t !== 'playing') throw new Error(g.phase.t);
      const id = g.seats[g.phase.turn]!.id;
      await send(h, id, msg('play', { card: legalPlays(g, g.phase.turn)[0]! }));
      return id;
    };
    for (let i = 0; i < h.ids.length; i++) await playOne();
    const next = h.room.game!.phase;
    expect(next.t === 'playing' && next.deadline).toBe(h.clock.t + 80_000);

    const early = await playOne();
    expect(h.conns[early]!.errors).toEqual(['wrongPhase']);
    expect(h.room.game!.tricks.at(-1)!.plays).toEqual([]);

    h.clock.t += 60_000;
    await playOne();
    expect(h.room.game!.tricks.at(-1)!.plays).toHaveLength(1);
  });

  it('keeps bots waiting while the trick is on the table', async () => {
    const h = mk({ n: 1, config, limits: { trickHoldMs: 400, botMoveMs: 2 } });
    await joinAll(h);
    for (let i = 0; i < 2; i++) await send(h, 'p0', msg('addBot', { level: 'easy' }));
    await send(h, 'p0', msg('start'));
    stops.push(drive(h, ['p0']));
    const conn = h.conns.p0!;
    await until(() => conn.events('trickWon').length === 1);
    const played = conn.events('cardPlayed').length;
    await new Promise((r) => setTimeout(r, 150));
    expect(conn.events('cardPlayed')).toHaveLength(played);
    h.clock.t += 400;
    await until(() => conn.events('cardPlayed').length > played);
  });
});
