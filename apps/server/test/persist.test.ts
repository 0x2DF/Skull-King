import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { connectPglite, type Connection } from '../src/db/connect.ts';
import { MIGRATIONS, migrate } from '../src/db/migrate.ts';
import * as t from '../src/db/schema.ts';
import { PgGameStore, type GameStore } from '../src/db/store.ts';
import { Metrics } from '../src/metrics.ts';
import { QueuedPersistence, WriteQueue } from '../src/persistence.ts';
import { TokenBucket } from '../src/ratelimit.ts';
import { RoomRegistry } from '../src/registry.ts';
import { buildServer } from '../src/server.ts';
import { SessionStore } from '../src/sessions.ts';
import {
  FakeConn,
  drive,
  fast,
  makeRoom,
  msg,
  send,
  startGame,
  until,
  type Harness,
} from './helpers.ts';
import { TestClient } from './client.ts';

let conn: Connection;
let store: PgGameStore;
const stops: (() => void)[] = [];
const disposables: Harness[] = [];
beforeEach(async () => {
  conn = await connectPglite();
  store = new PgGameStore(conn.db);
});
afterEach(async () => {
  stops.splice(0).forEach((s) => s());
  disposables.splice(0).forEach((h) => h.room.dispose());
  await conn.close();
});

const instant = () => Promise.resolve();

describe('migrations', () => {
  it('apply once and are recorded', async () => {
    expect(await migrate(conn.db)).toEqual([]); // connectPglite already migrated
    expect((await conn.db.select().from(t.schemaMigrations)).map((r) => r.id)).toEqual(
      MIGRATIONS.map((m) => m.id),
    );
  });
});

describe('WriteQueue', () => {
  it('runs a lane in order and releases the caller after the first attempt', async () => {
    const q = new WriteQueue({ delay: instant });
    const order: number[] = [];
    await q.submit('g', 'a', async () => void order.push(1));
    await q.submit('g', 'b', async () => void order.push(2));
    expect(order).toEqual([1, 2]);
    expect(q.pending).toBe(0);
  });
  it('retries a failed write in order without blocking the caller, and counts failures', async () => {
    const metrics = new Metrics();
    const q = new WriteQueue({ delay: instant, metrics });
    const order: string[] = [];
    let fails = 3;
    const first = q.submit('g', 'a', async () => {
      if (fails-- > 0) throw new Error('db down');
      order.push('a');
    });
    const second = q.submit('g', 'b', async () => void order.push('b'));
    await first; // released after the first failed attempt
    await second; // behind a stuck write: released at once
    expect(q.pending).toBeGreaterThan(0);
    await q.idle();
    expect(order).toEqual(['a', 'b']); // order preserved
    expect(metrics.counters.dbWriteFailures).toBe(3);
    expect(metrics.counters.dbWritesOk).toBe(2);
  });
  it('lanes are independent', async () => {
    const q = new WriteQueue({ delay: () => new Promise((r) => setTimeout(r, 30)) });
    let stuck = true;
    void q.submit('a', 'x', async () => {
      if (stuck) throw new Error('fail');
    });
    const t0 = Date.now();
    await q.submit('b', 'y', async () => undefined);
    expect(Date.now() - t0).toBeLessThan(25);
    stuck = false;
    await q.idle();
  });
  it('idle resolves at once when nothing is queued', async () => {
    await new WriteQueue().idle();
  });
});

describe('store', () => {
  it('stores games, actions, snapshots and results, and loads unfinished games', async () => {
    const game = {
      id: '11111111-1111-4111-8111-111111111111',
      roomCode: 'ABCDE',
      hostId: 'p0',
      roomConfig: fast(),
      config: {
        handSizes: [1],
        scoring: 'classic',
        cards: { tigress: false, loot: false, kraken: false, whale: false },
        pirateAbilities: false,
        cannon: false,
        timeouts: { bidMs: 1, playMs: 1, abilityMs: 1 },
      } as never,
      seed: 's',
      seats: [{ id: 'p0', name: 'A' }],
      at: 5,
    };
    await store.createGame(game);
    await store.createGame(game); // idempotent
    await store.appendAction(game.id, 1, { t: 'start', now: 1 }, 1);
    await store.appendAction(game.id, 1, { t: 'start', now: 1 }, 1); // idempotent
    await store.appendAction(game.id, 2, { t: 'advance', now: 2 }, 2);
    let u = await store.loadUnfinished();
    expect(u).toHaveLength(1);
    expect(u[0]?.snapshot).toBeNull();
    expect(u[0]?.actions.map((a) => a.seq)).toEqual([1, 2]);
    expect(u[0]?.game).toMatchObject({ id: game.id, roomCode: 'ABCDE', hostId: 'p0', seed: 's' });
    await store.saveSnapshot(game.id, 1, { marker: true } as never);
    u = await store.loadUnfinished();
    expect(u[0]?.snapshot?.seq).toBe(1);
    expect(u[0]?.actions.map((a) => a.seq)).toEqual([2]); // only what is after the snapshot
    await store.finishGame(
      game.id,
      'ABCDE',
      'finished',
      [{ seat: 0, name: 'A', score: 10, rank: 1 }],
      9,
    );
    expect(await store.loadUnfinished()).toEqual([]);
    expect((await conn.db.select().from(t.results)).map((r) => [r.name, r.score, r.rank])).toEqual([
      ['A', 10, 1],
    ]);
    expect((await conn.db.select().from(t.games).where(eq(t.games.id, game.id)))[0]).toMatchObject({
      status: 'finished',
      finishedAt: 9,
    });
  });
  it('stores sessions and drops expired ones', async () => {
    await store.saveSession({ hash: 'a', sessionId: 's1', lastSeen: 100, expires: null });
    await store.saveSession({ hash: 'b', sessionId: 's1', lastSeen: 100, expires: 50 });
    await store.saveSession({ hash: 'c', sessionId: 's2', lastSeen: 10, expires: null });
    await store.saveSession({ hash: 'a', sessionId: 's1', lastSeen: 200, expires: null }); // update
    await store.deleteExpiredSessions(60, 20);
    const rows = await store.loadSessions();
    expect(rows.map((r) => r.hash)).toEqual(['a']);
    expect(rows[0]?.lastSeen).toBe(200);
  });
});

describe('session persistence', () => {
  it('survives a restart, including a rotated token inside its grace period', async () => {
    const saved: { hash: string; sessionId: string; lastSeen: number; expires: number | null }[] =
      [];
    const a = new SessionStore({ backend: { save: (r) => void saved.push(r) }, graceMs: 60_000 });
    const first = a.create();
    const second = a.rotate(first.token)!;
    const b = new SessionStore({ graceMs: 60_000 });
    b.restore(
      saved.reduceRight<typeof saved>(
        (acc, r) => (acc.some((x) => x.hash === r.hash) ? acc : [r, ...acc]),
        [],
      ),
    );
    expect(b.authenticate(second.token)?.id).toBe(first.session.id);
    expect(b.authenticate(first.token)?.id).toBe(first.session.id);
    expect(b.size).toBe(2);
  });
});

describe('recovery', () => {
  const run = async (h: Harness) => {
    await startGame(h);
    stops.push(drive(h, h.ids));
  };

  it('stores a whole game: actions in order, snapshots per round, results at the end', async () => {
    const queue = new WriteQueue({ delay: instant });
    const h = makeRoom({
      persist: new QueuedPersistence(store, queue),
      config: fast({ handSizes: [1, 2] }),
    });
    disposables.push(h);
    await run(h);
    await until(() => h.room.status === 'finished', 5000, 'game over');
    await queue.idle();
    const id = h.room.gameIdValue!;
    const acts = await conn.db.select().from(t.actions).where(eq(t.actions.gameId, id));
    expect(acts.map((a) => a.seq).sort((x, y) => x - y)).toEqual(acts.map((_, i) => i + 1));
    expect(acts.length).toBeGreaterThan(10);
    expect(
      (await conn.db.select().from(t.snapshots).where(eq(t.snapshots.gameId, id))).length,
    ).toBe(2);
    const res = await conn.db.select().from(t.results).where(eq(t.results.gameId, id));
    expect(res).toHaveLength(3);
    expect(res.map((r) => r.score).sort()).toEqual([...h.room.game!.scores].sort());
    expect((await conn.db.select().from(t.games).where(eq(t.games.id, id)))[0]?.status).toBe(
      'finished',
    );
    expect(await store.loadUnfinished()).toEqual([]);
  });

  it('restores an unfinished game exactly, paused until a player returns, then plays on', async () => {
    const queue = new WriteQueue({ delay: instant });
    const h = makeRoom({
      persist: new QueuedPersistence(store, queue),
      config: fast({ handSizes: [1, 2, 3] }),
    });
    disposables.push(h);
    await run(h);
    await until(
      () => h.room.game!.round === 1 && h.room.game!.phase.t === 'playing',
      5000,
      'round 2',
    );
    stops.splice(0).forEach((s) => s());
    await h.room.enqueue(() => undefined); // let in-flight moves finish
    await queue.idle();
    const live = structuredClone(h.room.game!);
    const faces = (r: typeof h.room) => {
      const c = new FakeConn();
      return r.enqueue(async () => {
        await r.attach('p0', c);
        const m = c.msgs.find((x) => x.type === 'snapshot');
        return m?.type === 'snapshot' ? m.payload.view?.members.map((x) => x.avatar) : [];
      });
    };
    const worn = await faces(h.room);
    h.room.dispose(); // the "crash"

    const reg = new RoomRegistry({
      persist: new QueuedPersistence(store, queue),
      roundEndMs: 5,
      limits: { trickHoldMs: 0 },
    });
    const [u] = await store.loadUnfinished();
    const room = (await reg.restore(u!))!;
    expect(room.game).toEqual(live);
    expect(room.status).toBe('playing');
    expect(room.hostId).toBe('p0');
    expect(room.paused).toBe(true); // nobody is connected yet
    expect(reg.roomOf('p1')).toBe(room); // seats belong to sessions
    expect(reg.metrics.counters.gamesRecovered).toBe(1);

    // A returning player resumes it with a fresh clock; bots finish the game.
    const back = new FakeConn();
    await room.enqueue(() => room.attach('p1', back));
    expect(room.paused).toBe(false);
    const snap = back.msgs.find((m) => m.type === 'snapshot');
    expect(snap?.type === 'snapshot' && snap.payload.view?.you.seat).toBe(1);
    const hh = {
      room,
      ids: room.game!.seats.map((s) => s.id),
      conns: {},
      removed: [],
      closed: () => false,
      clock: { t: 0 },
      metrics: reg.metrics,
    } as Harness;
    for (const id of hh.ids.filter((i) => i !== 'p1'))
      await room.enqueue(() => room.attach(id, new FakeConn()));
    stops.push(drive(hh, hh.ids));
    await until(() => room.status === 'finished', 5000, 'recovered game to finish');
    expect(await faces(room)).toEqual(worn);
    await queue.idle();
    expect(await store.loadUnfinished()).toEqual([]);
    room.dispose();
  });

  it('restores from the action log alone when there is no snapshot', async () => {
    const queue = new WriteQueue({ delay: instant });
    const h = makeRoom({
      persist: new QueuedPersistence(store, queue),
      config: fast({ handSizes: [3] }),
    });
    disposables.push(h);
    await startGame(h);
    for (const id of h.ids) await send(h, id, msg('bid', { n: 1 }));
    await queue.idle();
    const live = structuredClone(h.room.game!);
    h.room.dispose();
    const reg = new RoomRegistry({});
    const [u] = await store.loadUnfinished();
    expect(u!.snapshot).toBeNull();
    const room = (await reg.restore(u!))!;
    expect(room.game).toEqual(live);
    room.dispose();
  });

  it('skips a game whose log cannot be replayed', async () => {
    const [u] = [
      {
        game: {
          id: 'x',
          roomCode: 'ZZZZZ',
          hostId: 'a',
          roomConfig: fast(),
          config: { ...fast(), handSizes: [1] } as never,
          seed: 's',
          seats: ['a', 'b', 'c'].map((id) => ({ id, name: id })),
          at: 0,
        },
        snapshot: null,
        actions: [{ seq: 1, action: { t: 'bid' as const, seat: 0, n: 0, now: 0 } }], // bid before start
      },
    ];
    const reg = new RoomRegistry({});
    expect(await reg.restore(u!)).toBeNull();
    expect(reg.size).toBe(0);
    const bad = { ...u!, game: { ...u!.game, seats: [] } };
    expect(await reg.restore(bad)).toBeNull(); // cannot even recreate the game
  });

  it('keeps the game running when the database is down, then catches up in order', async () => {
    let down = true;
    const flaky: GameStore = new Proxy(store, {
      get(target, prop, receiver) {
        const v = Reflect.get(target, prop, receiver);
        if (typeof v !== 'function') return v;
        return (...args: unknown[]) => {
          if (down && prop !== 'loadUnfinished') return Promise.reject(new Error('db down'));
          return (v as (...a: unknown[]) => unknown).apply(target, args);
        };
      },
    });
    const metrics = new Metrics();
    const queue = new WriteQueue({ delay: () => new Promise((r) => setTimeout(r, 5)), metrics });
    const h = makeRoom({
      persist: new QueuedPersistence(flaky, queue),
      config: fast({ handSizes: [1] }),
    });
    disposables.push(h);
    await run(h);
    await until(() => h.room.status === 'finished', 5000, 'game over while db is down');
    expect(queue.pending).toBeGreaterThan(0);
    expect(metrics.counters.dbWriteFailures).toBeGreaterThan(0);
    down = false;
    await queue.idle();
    const id = h.room.gameIdValue!;
    const acts = await conn.db.select().from(t.actions).where(eq(t.actions.gameId, id));
    expect(acts.map((a) => a.seq).sort((x, y) => x - y)).toEqual(acts.map((_, i) => i + 1));
    expect((await conn.db.select().from(t.games).where(eq(t.games.id, id)))[0]?.status).toBe(
      'finished',
    );
  });
});

describe('server recovery end to end', () => {
  it('a player with the same cookie gets their seat back after a restart', async () => {
    const opts = {
      secureCookies: false,
      roundEndMs: 5,
      limits: { trickHoldMs: 0 },
      store,
      retryDelay: instant,
      rateLimit: { burst: 5000, perSecond: 5000 },
    };
    const one = buildServer(opts);
    await one.init();
    const p1 = await one.listen(0);
    const cs = await Promise.all([0, 1, 2].map(() => TestClient.create(p1)));
    cs[0]!.send('createRoom', {
      name: 'A',
      config: fast({ timeouts: { bidMs: 30000, playMs: 30000, abilityMs: 30000 } }) as never,
    });
    const code = (await cs[0]!.waitFor(() => cs[0]!.view)).code;
    for (const [i, c] of [cs[1]!, cs[2]!].entries()) {
      c.send('joinRoom', { code, name: `P${i + 1}` });
      await c.waitFor(() => c.view);
    }
    await cs[0]!.waitFor(
      () =>
        cs[0]!.messages.filter((m) => m.type === 'event' && m.payload.e === 'memberJoined')
          .length === 2,
    );
    cs[1]!.send('ready', { ready: true });
    cs[2]!.send('ready', { ready: true });
    await cs[0]!.waitFor(
      () =>
        cs[0]!.messages.filter((m) => m.type === 'event' && m.payload.e === 'memberUpdated')
          .length >= 2,
    );
    cs[0]!.send('start', {});
    await cs[1]!.waitFor(() =>
      cs[1]!.messages.some((m) => m.type === 'event' && m.payload.e === 'roundStarted'),
    );
    cs[1]!.send('bid', { n: 1 });
    await cs[1]!.waitFor(() =>
      cs[1]!.messages.some((m) => m.type === 'event' && m.payload.e === 'bidPlaced'),
    );
    await one.queue.idle();
    const cookie = cs[1]!.cookie;
    const playerId = cs[1]!.playerId;
    await Promise.all(cs.map((c) => c.close()));
    await one.close(); // "restart"

    const two = buildServer(opts);
    await two.init();
    expect(two.registry.size).toBe(1);
    const p2 = await two.listen(0);
    const back = new TestClient(p2, cookie, playerId);
    await back.connect();
    const view = await back.waitFor(() => back.view);
    expect(view.code).toBe(code);
    expect(view.you.seat).toBe(1);
    expect(view.status).toBe('playing');
    expect(view.game?.hasBid).toEqual([false, true, false]);
    expect(view.game?.bids[1]).toBe(1); // own bid is visible again
    // The snapshot shows the pause; the resume follows as an event now that a human is back.
    expect(view.paused).toBe(true);
    await back.waitFor(() =>
      back.messages.some(
        (m) => m.type === 'event' && m.payload.e === 'pausedChanged' && !m.payload.paused,
      ),
    );
    await back.close();
    await two.close();
  });
});

describe('small pieces', () => {
  it('TokenBucket bursts, refills and caps', () => {
    let t = 0;
    const b = new TokenBucket(3, 2, () => t);
    expect([b.take(), b.take(), b.take(), b.take()]).toEqual([true, true, true, false]);
    t = 500; // +1 token
    expect(b.take()).toBe(true);
    expect(b.take()).toBe(false);
    t = 100_000;
    expect([b.take(3), b.take()]).toEqual([true, false]); // capped at the burst size
  });
  it('Metrics reports counters, gauges and a rolling rate', () => {
    let t = 0;
    const m = new Metrics(() => t);
    m.gauges.rooms = () => 7;
    for (let i = 0; i < 20; i++) m.inc('actionsApplied');
    expect(m.actionsPerSecond(10_000)).toBe(2);
    t = 20_000;
    expect(m.actionsPerSecond(10_000)).toBe(0);
    const text = m.render();
    expect(text).toContain('sk_rooms 7');
    expect(text).toContain('sk_actionsApplied_total 20');
  });
});
