// Runs the same store code against a real Postgres. Skipped unless DATABASE_URL is set:
//   docker compose up -d
//   DATABASE_URL=postgres://skullking:skullking@localhost:5432/skullking pnpm vitest run postgres
import { describe, expect, it } from 'vitest';
import { connectPostgres } from '../src/db/connect.ts';
import { PgGameStore } from '../src/db/store.ts';
import { fast } from './helpers.ts';

const url = process.env.DATABASE_URL;

describe.skipIf(!url)('real Postgres', () => {
  it('migrates, stores and loads a game and sessions', async () => {
    const conn = await connectPostgres(url as string);
    const store = new PgGameStore(conn.db);
    const id = crypto.randomUUID();
    const code = `T${Math.floor(Math.random() * 9999)}`.slice(0, 5);
    await store.createGame({
      id,
      roomCode: code,
      hostId: 'p0',
      roomConfig: fast(),
      config: { ...fast(), handSizes: [1] } as never,
      seed: 'pg',
      seats: [{ id: 'p0', name: 'A' }],
      at: Date.now(),
    });
    await store.appendAction(id, 1, { t: 'start', now: 1 }, 1);
    await store.saveSnapshot(id, 1, { ok: true } as never);
    await store.appendAction(id, 2, { t: 'advance', now: 2 }, 2);
    const mine = (await store.loadUnfinished()).find((g) => g.game.id === id);
    expect(mine?.snapshot?.seq).toBe(1);
    expect(mine?.actions.map((a) => a.seq)).toEqual([2]);
    await store.finishGame(
      id,
      code,
      'finished',
      [{ seat: 0, name: 'A', score: 1, rank: 1 }],
      Date.now(),
    );
    expect((await store.loadUnfinished()).find((g) => g.game.id === id)).toBeUndefined();
    const hash = `h${id}`;
    await store.saveSession({ hash, sessionId: 's', lastSeen: 1, expires: null });
    expect((await store.loadSessions()).some((r) => r.hash === hash)).toBe(true);
    await conn.close();
  });
});
