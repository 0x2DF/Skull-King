import { afterEach, describe, expect, it } from 'vitest';
import {
  createGame,
  cursedCard as c,
  cursedSeas,
  isError,
  legalPlays,
  reduce,
  viewFor,
  type GameState,
} from '@skull-king/engine';
import type { RoomConfig } from '@skull-king/protocol';
import { defaultRoomConfig } from '../src/room.ts';
import {
  FakeConn,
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

const slow = { bidMs: 60_000, playMs: 60_000, abilityMs: 60_000 };
const cursed = (over: Partial<RoomConfig> = {}): RoomConfig =>
  fast({ cursed: cursedSeas(true), timeouts: slow, ...over });

/** A room whose game stands in trick one of a two-card round, with these hands. */
async function dealt(hands: number[][], opts: Parameters<typeof makeRoom>[0] = {}) {
  const h = mk({ config: cursed({ handSizes: [2] }), ...opts });
  await startGame(h);
  const game = h.room.game as GameState;
  const state: GameState = {
    ...game,
    hands: hands.map((x) => [...x].sort((a, b) => a - b)),
    undealt: [],
    bids: hands.map(() => 1),
    tricks: [{ leader: 0, plays: [], done: false, winner: null }],
    phase: { t: 'playing', turn: 0, deadline: h.clock.t + 60_000 },
    turnId: game.turnId + 1,
  };
  h.room.game = state;
  return h;
}
const phase = (h: Harness) => h.room.game!.phase;
const text = (h: Harness, id: string) => JSON.stringify(h.conns[id]!.msgs);
const clear = (h: Harness) => Object.values(h.conns).forEach((x) => (x.msgs = []));
/** What a member who reloads the page is sent. */
async function reload(h: Harness, id: string) {
  const conn = new FakeConn();
  await h.room.enqueue(() => h.room.attach(id, conn));
  h.conns[id] = conn;
  const m = conn.msgs.find((x) => x.type === 'snapshot');
  return (m?.type === 'snapshot' && m.payload.view?.game) || null;
}

describe('Cursed Seas rooms', () => {
  it('start with every card off', () => {
    expect(Object.values(defaultRoomConfig().cursed ?? {})).toEqual(Array(13).fill(false));
  });

  it('let the host alone switch cards on, and start games with them', async () => {
    const h = mk();
    await joinAll(h);
    const config = { ...fast(), cursed: { hydra: true } };
    const payload = { config: { ...config, handSizes: undefined } } as never;
    await send(h, 'p1', msg('setConfig', payload));
    expect(h.conns.p1!.errors).toEqual(['notHost']);
    await send(h, 'p0', msg('setConfig', payload));
    const said = h.conns.p1!.events('configChanged').at(-1);
    expect(JSON.stringify(said)).toContain('"cursed":{"hydra":true}');
  });

  it('tell nobody else what is played face down, even after a reload', async () => {
    const h = await dealt([
      [c('fogBank'), 2],
      [14, 3],
      [28, 4],
    ]);
    clear(h);
    await send(h, 'p0', msg('play', { card: c('fogBank') }));
    await send(h, 'p1', msg('play', { card: 14 }));
    for (const id of ['p0', 'p2']) {
      expect(h.conns[id]!.events('cardHidden')).toHaveLength(1);
      expect(h.conns[id]!.events('ownCard')).toEqual([]);
      expect(text(h, id)).not.toContain('"card":14');
      expect((await reload(h, id))!.tricks[0]!.plays[1]).toEqual({ seat: 1, card: 0 });
    }
    expect(h.conns.p1!.events('ownCard')).toHaveLength(1);
    expect((await reload(h, 'p1'))!.tricks[0]!.plays[1]).toEqual({ seat: 1, card: 14 });

    await send(h, 'p2', msg('play', { card: 28 }));
    expect(JSON.stringify(h.conns.p0!.events('cardsRevealed'))).toContain('"card":14');
  });

  it('keep a peek and a swap between the players concerned', async () => {
    const h = await dealt([
      [c('lookout'), c('underTheTable')],
      [14, 3],
      [28, 4],
    ]);
    clear(h);
    await send(h, 'p0', msg('play', { card: c('lookout') }));
    await send(h, 'p1', msg('choose', { payload: { choice: 'lookout', target: 2 } }));
    expect(h.conns.p1!.errors).toEqual(['notYourTurn']);
    await send(h, 'p0', msg('choose', { payload: { choice: 'lookout', target: 1 } }));
    expect(h.conns.p0!.events('cardSeen')).toHaveLength(1);
    for (const id of ['p1', 'p2']) {
      expect(h.conns[id]!.events('cardSeen')).toEqual([]);
      expect((await reload(h, id))!.peeked ?? null).toBeNull();
    }
    expect([14, 3]).toContain((await reload(h, 'p0'))!.peeked);
    await send(h, 'p0', msg('choose', { payload: { choice: 'look' } }));

    const g = h.room.game!;
    h.room.game = { ...g, phase: { t: 'playing', turn: 0, deadline: 0 } };
    h.room.game.tricks = [{ leader: 0, plays: [], done: false, winner: null }];
    h.room.game.hands[0] = [c('underTheTable'), 2];
    clear(h);
    await send(h, 'p0', msg('play', { card: c('underTheTable') }));
    await send(h, 'p0', msg('choose', { payload: { choice: 'underTheTable', target: 1 } }));
    await send(h, 'p1', msg('choose', { payload: { choice: 'swap', card: 14 } }));
    // Only that there is a pick, not which.
    expect(h.conns.p0!.events('swapPicked')).toHaveLength(1);
    for (const id of ['p0', 'p2']) {
      expect(text(h, id)).not.toContain('14');
      const seen = (await reload(h, id))!;
      expect(seen.picked).toEqual([false, true, false]);
      expect(JSON.stringify(seen)).not.toContain('picks');
    }
    await send(h, 'p0', msg('choose', { payload: { choice: 'swap', card: 2 } }));
    expect(h.conns.p2!.events('ownSwap')).toEqual([]);
    expect(h.conns.p2!.events('cardsSwapped')).toHaveLength(1);
    expect(h.conns.p0!.events('ownSwap')).toHaveLength(1);
    expect(h.room.game!.hands[0]).toEqual([14]);
  });

  it('choose at random when the clock runs out, without a bot deciding', async () => {
    const h = await dealt(
      [
        [c('navigator'), 2],
        [14, 3],
        [28, 4],
      ],
      { config: cursed({ handSizes: [2], timeouts: { ...slow, abilityMs: 30 } }) },
    );
    await send(h, 'p0', msg('play', { card: c('navigator') }));
    expect(phase(h).t).toBe('choice');
    await until(() => phase(h).t === 'playing');
    expect(h.room.game!.tricks[0]!.plays[0]!.suit).toBeDefined();
  });

  it('do not rush a player whose swap partner is away, and wait out a pause', async () => {
    const h = await dealt([
      [c('underTheTable'), 2],
      [14, 3],
      [28, 4],
    ]);
    await send(h, 'p0', msg('play', { card: c('underTheTable') }));
    await send(h, 'p0', msg('choose', { payload: { choice: 'underTheTable', target: 1 } }));
    for (const id of h.ids) await h.room.enqueue(() => h.room.detach(id, h.conns[id]!));
    expect(h.room.paused).toBe(true);
    h.clock.t += 5000;
    await reload(h, 'p0');
    expect(h.room.paused).toBe(false);
    expect(phase(h)).toMatchObject({ t: 'swap', deadline: h.clock.t + 60_000 });
    await send(h, 'p0', msg('choose', { payload: { choice: 'swap', card: 2 } }));
    expect(phase(h).t).toBe('swap');
  });

  it('leave a trick the Siren ended on the table before the next turn starts', async () => {
    const h = await dealt(
      [
        [2, 3],
        [c('siren'), 14],
        [28, 27],
      ],
      { limits: { trickHoldMs: 60_000 } },
    );
    await send(h, 'p0', msg('play', { card: 2 }));
    await send(h, 'p1', msg('play', { card: c('siren') }));
    await send(h, 'p1', msg('choose', { payload: { choice: 'siren', target: 2 } }));
    expect(h.room.game!.tricks[0]!.done).toBe(true);
    expect(phase(h)).toMatchObject({ t: 'playing', deadline: h.clock.t + 120_000 });
    const next = (phase(h) as { turn: number }).turn;
    const card = legalPlays(h.room.game!, next)[0]!;
    await send(h, `p${next}`, msg('play', { card }));
    expect(h.conns[`p${next}`]!.errors).toEqual(['wrongPhase']);
  });

  it('play whole games with bots and an idle player, telling each only their own', async () => {
    const h = mk({
      n: 2,
      config: cursed({
        handSizes: [6, 8, 8],
        cards: { tigress: true, loot: true, kraken: true, whale: true },
        pirateAbilities: true,
        timeouts: { bidMs: 60_000, playMs: 60_000, abilityMs: 15 },
      }),
      limits: { botMoveMs: 1 },
    });
    await joinAll(h);
    for (const level of ['easy', 'medium'] as const) await send(h, 'p0', msg('addBot', { level }));
    await send(h, 'p1', msg('ready', { ready: true }));
    await send(h, 'p0', msg('start'));
    stops.push(drive(h, ['p0', 'p1']));
    await until(() => h.room.status === 'finished', 25_000, 'the game to finish');
    for (const id of ['p0', 'p1']) {
      const seat = h.room.game!.seats.findIndex((s) => s.id === id);
      for (const m of h.conns[id]!.msgs) {
        if (m.type !== 'event' || !('to' in m.payload)) continue;
        expect(m.payload.to).toBe(seat);
      }
    }
  }, 30_000);

  it('load games saved before the expansion existed', async () => {
    const seats = [0, 1, 2].map((i) => ({ id: `p${i}`, name: `P${i}` }));
    const old = createGame({ ...fast(), handSizes: [2] }, seats, 'old');
    if (isError(old)) throw new Error(old.message);
    expect('cursed' in old.config).toBe(false);
    const started = reduce(old, { t: 'start', now: 0 });
    if ('error' in started) throw new Error(started.error.message);
    const h = mk();
    await h.room.restoreGame({
      gameId: 'g',
      state: JSON.parse(JSON.stringify(started.state)) as GameState,
      actionSeq: 1,
      members: seats,
      hostId: 'p0',
    });
    const view = await reload(h, 'p0');
    expect(view!.phase.t).toBe('bidding');
    expect(viewFor(h.room.game!, 1).hand).toHaveLength(2);
  });
});
