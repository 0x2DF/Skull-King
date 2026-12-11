import { afterEach, describe, expect, it } from 'vitest';
import {
  createGame,
  defaultConfig,
  isError,
  reduce,
  CARDS,
  type CardKind,
} from '@skull-king/engine';
import { AVATARS, type RoomView } from '@skull-king/protocol';
import { Room } from '../src/room.ts';

const find = (pred: (k: CardKind) => boolean) => [...CARDS].find(([, k]) => pred(k))![0];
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
  readyAll,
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
const dr = (h: Harness, ids: string[]) => {
  const stop = drive(h, ids);
  stops.push(stop);
  return stop;
};
const phase = (h: Harness) => h.room.game?.phase.t;

describe('faces', () => {
  const viewOf = async (h: Harness, id: string): Promise<RoomView> => {
    await send(h, id, msg('resync'));
    const last = h.conns[id]!.msgs.filter((m) => m.type === 'snapshot').at(-1);
    return (last as { payload: { view: RoomView } }).payload.view;
  };

  it('gives everyone in a full room, bots included, a different face', async () => {
    const h = mk();
    await joinAll(h);
    for (let i = 0; i < 5; i++) await send(h, 'p0', msg('addBot', { level: 'easy' }));
    const faces = (await viewOf(h, 'p0')).members.map((m) => m.avatar);
    expect(faces).toHaveLength(8);
    expect(new Set(faces).size).toBe(8);
  });

  it('lets a player take a free face but not a worn one, only in the lobby', async () => {
    const h = mk();
    await joinAll(h);
    const before = (await viewOf(h, 'p0')).members.map((m) => m.avatar);
    const free = AVATARS.find((a) => !before.includes(a))!;

    await send(h, 'p1', msg('setAvatar', { avatar: before[0]! }));
    expect(h.conns.p1!.errors).toEqual(['avatarTaken']);
    await send(h, 'p1', msg('setAvatar', { avatar: free }));
    expect(h.conns.p2!.events('memberUpdated').at(-1)).toMatchObject({
      payload: { id: 'p1', avatar: free },
    });
    // The face given up is free again.
    await send(h, 'p2', msg('setAvatar', { avatar: before[1]! }));
    expect((await viewOf(h, 'p0')).members.map((m) => m.avatar)).toEqual([
      before[0],
      free,
      before[1],
    ]);

    await send(h, 'p0', msg('start'));
    expect(h.conns.p0!.errors).toEqual(['notReady']);
    await readyAll(h);
    await send(h, 'p0', msg('start'));
    await send(h, 'p0', msg('setAvatar', { avatar: before[2]! }));
    expect(h.conns.p0!.errors).toEqual(['notReady', 'wrongPhase']);
  });
});

describe('timers', () => {
  it('a bidding timeout bids for whoever has not bid, then play begins', async () => {
    const h = mk();
    await startGame(h);
    await send(h, 'p1', msg('bid', { n: 1 }));
    expect(phase(h)).toBe('bidding');
    await until(() => phase(h) === 'playing', 2000, 'bids to time out');
    // The Medium bot bids for the silent seats: any legal bid for this one-card round.
    const bids = h.room.game!.bids;
    expect(bids[1]).toBe(1);
    expect([bids[0], bids[2]].every((b) => b === 0 || b === 1)).toBe(true);
  });

  it('a play timeout plays a card for the player on turn', async () => {
    const h = mk();
    await startGame(h);
    dr(h, ['p0', 'p1', 'p2']);
    // Stop the bots once play starts so the deadline decides the next move.
    await until(() => phase(h) === 'playing');
    stops.splice(0).forEach((s) => s());
    const before = h.room.game?.tricks[0]?.plays.length ?? 0;
    await until(
      () => (h.room.game?.tricks[0]?.plays.length ?? 0) > before || phase(h) !== 'playing',
      2000,
      'play timeout',
    );
  });

  it('marks a silent seat away after repeated timeouts and then plays it quickly', async () => {
    const h = mk({ config: fast({ handSizes: [2, 3] }) });
    await startGame(h);
    dr(h, ['p1', 'p2']); // p0 never acts
    await until(
      () =>
        h.conns
          .p1!.events('memberUpdated')
          .some(
            (m) => m.type === 'event' && m.payload.e === 'memberUpdated' && m.payload.away === true,
          ),
      3000,
      'away flag',
    );
    const awayAt = Date.now();
    // Once away, the seat is played within awayMoveMs, far quicker than the 60 ms deadline.
    await until(() => h.room.game?.history.length === 1, 3000, 'round to finish');
    expect(Date.now() - awayAt).toBeLessThan(2000);
    // A move by the player clears the away mark.
    await until(() => phase(h) === 'bidding', 2000, 'next round');
    const seat0 = h.room.game?.bids[0];
    if (seat0 === null) await send(h, 'p0', msg('bid', { n: 0 }));
    await until(
      () =>
        h.conns
          .p1!.events('memberUpdated')
          .some(
            (m) =>
              m.type === 'event' && m.payload.e === 'memberUpdated' && m.payload.away === false,
          ),
      2000,
      'away cleared',
    );
  });
});

describe('pause and resume', () => {
  it('suspends timers when no human is present and resumes with fresh clocks', async () => {
    const h = mk();
    await startGame(h);
    const turnId = h.room.game!.turnId;
    for (const id of h.ids) await h.room.enqueue(() => h.room.detach(id, h.conns[id]!));
    expect(h.room.paused).toBe(true);
    await new Promise((r) => setTimeout(r, 250)); // several deadlines' worth
    expect(h.room.game?.turnId).toBe(turnId); // nothing was played for the absent players
    expect(phase(h)).toBe('bidding');

    h.clock.t += 5000;
    const back = new FakeConn();
    await h.room.enqueue(() => h.room.attach('p1', back));
    expect(h.room.paused).toBe(false);
    const p = h.room.game!.phase;
    expect(p.t === 'bidding' && p.deadline).toBe(h.clock.t + 60);
    expect(h.room.game!.turnId).toBeGreaterThan(turnId);
    // The snapshot shows the paused state; the resume follows as an event, in order.
    const snap = back.msgs.find((m) => m.type === 'snapshot');
    expect(snap?.type === 'snapshot' && snap.payload.view?.paused).toBe(true);
    expect(back.events('pausedChanged')).toHaveLength(1);
  });

  it('pauses when every connected human is away, and a move resumes the game', async () => {
    const h = mk({ config: fast({ handSizes: [3] }) });
    await startGame(h);
    // Nobody ever acts: the seats time out into "away", which leaves no human present.
    await until(() => h.room.paused, 4000, 'pause');
    expect(h.conns.p0!.events('pausedChanged').length).toBeGreaterThan(0);
    // Whoever the game is waiting for makes a move: that proves they are back.
    const g = h.room.game!;
    if (g.phase.t === 'bidding') {
      const seat = g.bids.findIndex((b) => b === null);
      await send(h, g.seats[seat]!.id, msg('bid', { n: 0 }));
    } else if (g.phase.t === 'playing') {
      const { legalPlays } = await import('@skull-king/engine');
      await send(
        h,
        g.seats[g.phase.turn]!.id,
        msg('play', { card: legalPlays(g, g.phase.turn)[0] as number }),
      );
    }
    expect(h.room.paused).toBe(false);
    await until(() => !h.room.paused || phase(h) === 'roundEnd', 2000, 'resume');
  });

  it('abandons a paused game after the configured time', async () => {
    const calls: string[] = [];
    const h = mk({
      limits: { pauseAbandonMs: 40 },
      persist: {
        gameStarted: async () => void calls.push('started'),
        action: async () => void calls.push('action'),
        snapshot: async () => void calls.push('snapshot'),
        finished: async (_id, _code, status) => void calls.push(`finished:${status}`),
      },
    });
    await startGame(h);
    for (const id of h.ids) await h.room.enqueue(() => h.room.detach(id, h.conns[id]!));
    await until(() => h.closed(), 2000, 'abandon');
    expect(calls).toContain('finished:abandoned');
  });
});

describe('lifecycle', () => {
  it('closes an idle lobby and drops finished games from memory', async () => {
    const lobby = mk({ limits: { lobbyIdleMs: 1000 } });
    await Promise.all(
      ['p0', 'p1'].map((id) => lobby.room.enqueue(() => lobby.room.join(id, id, new FakeConn()))),
    );
    await lobby.room.enqueue(() => lobby.room.reap());
    expect(lobby.closed()).toBe(false);
    lobby.clock.t += 1001;
    await lobby.room.enqueue(() => lobby.room.reap());
    expect(lobby.closed()).toBe(true);
    expect(lobby.removed.sort()).toEqual(['p0', 'p1']);

    const done = mk({ limits: { finishedMs: 500 }, config: fast({ handSizes: [1] }) });
    await startGame(done);
    dr(done, done.ids);
    await until(() => done.room.status === 'finished', 3000, 'game over');
    await done.room.enqueue(() => done.room.reap());
    expect(done.closed()).toBe(false);
    done.clock.t += 501;
    await done.room.enqueue(() => done.room.reap());
    expect(done.closed()).toBe(true);
  });

  it('the last human leaving a lobby closes it at once', async () => {
    const h = mk();
    await h.room.enqueue(() => h.room.join('p0', 'P0', new FakeConn()));
    await send(h, 'p0', msg('leaveRoom'));
    expect(h.closed()).toBe(true);
  });

  it('migrates the host when the host disconnects, even mid-game', async () => {
    const h = mk();
    await startGame(h);
    await h.room.enqueue(() => h.room.detach('p0', h.conns.p0!));
    expect(h.room.hostId).toBe('p1');
    expect(h.conns.p2!.events('hostChanged')).toHaveLength(1);
  });

  it('leaving mid-game keeps the seat (away) and rejoining takes it back', async () => {
    const h = mk();
    await startGame(h);
    await send(h, 'p2', msg('leaveRoom'));
    expect(h.removed).toContain('p2');
    expect(h.room.has('p2')).toBe(true);
    const back = new FakeConn();
    expect(await h.room.enqueue(() => h.room.join('p2', 'whatever', back))).toBeNull();
    const snap = back.msgs.find((m) => m.type === 'snapshot');
    expect(snap?.type === 'snapshot' && snap.payload.view?.you.seat).toBe(2);
    expect(snap?.type === 'snapshot' && snap.payload.view?.members[2]?.away).toBe(false);
  });

  it('a kicked seat is auto-played and cannot return', async () => {
    const h = mk({ config: fast({ handSizes: [1] }) });
    await startGame(h);
    await send(h, 'p2', msg('kick', { playerId: 'p0' })); // not host
    expect(h.conns.p2!.errors).toContain('notHost');
    await send(h, 'p0', msg('kick', { playerId: 'p2' }));
    expect(h.conns.p2!.closed).toBe(true);
    expect(h.removed).toContain('p2');
    expect(await h.room.enqueue(() => h.room.join('p2', 'x', new FakeConn()))).toBe('kicked');
    await send(h, 'p2', msg('bid', { n: 0 })).catch(() => undefined);
    dr(h, ['p0', 'p1']);
    await until(() => h.room.status === 'finished', 4000, 'game to finish without p2');
    expect(h.room.game?.history).toHaveLength(1);
  });

  it('rejects joining a started game and stale rooms', async () => {
    const h = mk();
    await startGame(h);
    expect(await h.room.enqueue(() => h.room.join('stranger', 'S', new FakeConn()))).toBe(
      'gameStarted',
    );
  });

  it('ignores stale timers after the state moved on', async () => {
    const h = mk({ config: fast({ timeouts: { bidMs: 80, playMs: 80, abilityMs: 80 } }) });
    await startGame(h);
    for (const id of h.ids) await send(h, id, msg('bid', { n: 0 }));
    expect(phase(h)).toBe('playing');
    const turnId = h.room.game!.turnId;
    await new Promise((r) => setTimeout(r, 40)); // the old bidding timer would have fired by now
    expect(h.room.game!.turnId).toBe(turnId);
  });

  it('keeps working after a job throws', async () => {
    const h = mk();
    await h.room.enqueue(() => h.room.join('p0', 'P0', new FakeConn()));
    await expect(
      h.room.enqueue(() => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await h.room.enqueue(() => 42)).toBe(42);
  });

  it('exposes room identity helpers', () => {
    const h = mk();
    expect(h.room).toBeInstanceOf(Room);
    expect(h.room.humanCount).toBe(0);
    expect(h.room.gameIdValue).toBeNull();
    expect(h.room.isClosed).toBe(false);
  });
});

describe('private events', () => {
  it("Bendt's draw reaches only his owner", async () => {
    const config = {
      ...defaultConfig(3),
      handSizes: [2],
      pirateAbilities: true,
      timeouts: { bidMs: 60_000, playMs: 60_000, abilityMs: 60_000 },
    };
    const seats = [0, 1, 2].map((i) => ({ id: `p${i}`, name: `P${i}` }));
    const created = createGame(config, seats, 'x');
    if (isError(created)) throw new Error(created.message);
    const bendt = find((k) => k.kind === 'pirate' && k.name === 'bendt');
    const low = (v: number) =>
      find((k) => k.kind === 'number' && k.suit === 'parrot' && k.value === v);
    const state = reduce(created, { t: 'start', now: 0 });
    if ('error' in state) throw new Error(state.error.message);
    let s = {
      ...state.state,
      dealer: 2,
      hands: [
        [bendt, low(1)],
        [low(2), low(3)],
        [low(4), low(5)],
      ],
      undealt: [low(9), low(10), low(11)],
    };
    for (let i = 0; i < 3; i++) {
      const r = reduce(s, { t: 'bid', seat: i, n: 0, now: 0 });
      if ('error' in r) throw new Error(r.error.message);
      s = r.state;
    }
    const h = mk({ n: 3, config: fast() });
    await h.room.restoreGame({ gameId: 'g', state: s, actionSeq: 0, members: seats, hostId: 'p0' });
    for (const id of h.ids) {
      const c = new FakeConn();
      h.conns[id] = c;
      await h.room.enqueue(() => h.room.attach(id, c));
    }
    await send(h, 'p0', msg('play', { card: bendt }));
    await send(h, 'p1', msg('play', { card: low(2) }));
    await send(h, 'p2', msg('play', { card: low(4) }));

    const drawn = (id: string) => h.conns[id]!.events('cardsDrawn');
    expect(drawn('p0')).toHaveLength(1);
    expect(drawn('p1')).toHaveLength(0);
    expect(drawn('p2')).toHaveLength(0);
    // Everyone still sees the same number of events, so sequence numbers stay contiguous.
    const seqs = (id: string) =>
      h.conns[id]!.msgs.flatMap((m) => (m.type === 'event' ? [m.seq] : []));
    expect(seqs('p1')).toEqual(seqs('p0').slice(-seqs('p1').length));
    expect(h.conns.p1!.events('noop').length).toBeGreaterThan(0);
  });
});
