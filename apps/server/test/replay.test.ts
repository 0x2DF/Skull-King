import { afterEach, describe, expect, it } from 'vitest';
import type { Replay } from '@skull-king/protocol';
import { connectPglite } from '../src/db/connect.ts';
import { PgGameStore } from '../src/db/store.ts';
import { QueuedPersistence, WriteQueue } from '../src/persistence.ts';
import { ReplayArchive, toReplay } from '../src/replays.ts';
import { buildServer } from '../src/server.ts';
import { drive, makeRoom, startGame, until, type Harness } from './helpers.ts';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
});

async function finishedGame(h: Harness): Promise<string> {
  cleanups.push(() => h.room.dispose());
  await startGame(h);
  cleanups.push(drive(h, h.ids));
  await until(() => h.conns.p0?.events('replayReady').length);
  return h.room.gameIdValue as string;
}

const sample = toReplay({} as never, [{ id: 'secret-session', name: 'Ann' }], 'seed', []);

describe('replays', () => {
  it('never carry session ids', () => {
    expect(sample.seats).toEqual([{ id: '0', name: 'Ann' }]);
  });

  it('keep only the newest games in memory', () => {
    const archive = new ReplayArchive(2);
    for (const id of ['a', 'b', 'c']) archive.add(id, sample);
    expect([archive.get('a'), archive.get('c')]).toEqual([null, sample]);
  });

  it('are stored in the database once a game has finished, and not before', async () => {
    const conn = await connectPglite();
    cleanups.push(() => conn.close());
    const store = new PgGameStore(conn.db);
    const persist = new QueuedPersistence(store, new WriteQueue());
    const live = makeRoom({ persist, code: 'LIVE2' });
    cleanups.push(() => live.room.dispose());
    await startGame(live);
    expect(await store.loadReplay(live.room.gameIdValue as string)).toBeNull();

    const id = await finishedGame(makeRoom({ persist }));
    const replay = await store.loadReplay(id);
    expect(replay?.seed).toBe('fixed-seed');
    expect(replay?.seats.map((s) => s.id)).toEqual(['0', '1', '2']);
    expect(replay?.actions[0]?.t).toBe('start');
    expect(replay?.actions.at(-1)?.t).toBe('advance');
  });

  it('are archived in memory, and unknown ids are 404, without a database', async () => {
    const server = buildServer({ secureCookies: false });
    cleanups.push(() => server.close());
    const port = await server.listen(0);
    const url = (id: string) => `http://127.0.0.1:${port}/api/replays/${id}`;
    expect((await fetch(url('nope'))).status).toBe(404);
    expect((await fetch(url(crypto.randomUUID()))).status).toBe(404);

    const archive = new ReplayArchive();
    const h = makeRoom({ archive });
    const id = await finishedGame(h);
    const replay = archive.get(id) as Replay;
    expect(replay.actions[0]?.t).toBe('start');
    expect(h.room.snapshot({ id: 'p0', seat: 0 } as never).replayId).toBe(id);
  });
});
