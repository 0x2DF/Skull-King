import { sql } from 'drizzle-orm';
import type { Db } from './connect.ts';
import { schemaMigrations } from './schema.ts';

/** Ordered, append-only list. Never edit a migration that has shipped; add a new one. */
export const MIGRATIONS: { id: string; sql: string[] }[] = [
  {
    id: '001_init',
    sql: [
      `CREATE TABLE rooms (
        code text PRIMARY KEY, host_id text NOT NULL, config jsonb NOT NULL,
        status text NOT NULL, created_at bigint NOT NULL)`,
      `CREATE TABLE games (
        id uuid PRIMARY KEY, room_code text NOT NULL, config jsonb NOT NULL, seed text NOT NULL,
        seats jsonb NOT NULL, status text NOT NULL, created_at bigint NOT NULL, finished_at bigint)`,
      `CREATE INDEX games_status_idx ON games (status)`,
      `CREATE TABLE actions (
        game_id uuid NOT NULL, seq integer NOT NULL, action jsonb NOT NULL, at bigint NOT NULL,
        PRIMARY KEY (game_id, seq))`,
      `CREATE TABLE snapshots (
        game_id uuid NOT NULL, seq integer NOT NULL, state jsonb NOT NULL,
        PRIMARY KEY (game_id, seq))`,
      `CREATE TABLE results (
        game_id uuid NOT NULL, seat integer NOT NULL, name text NOT NULL, score integer NOT NULL,
        rank integer NOT NULL, PRIMARY KEY (game_id, seat))`,
      `CREATE TABLE sessions (
        hash text PRIMARY KEY, session_id text NOT NULL, last_seen bigint NOT NULL, expires bigint)`,
    ],
  },
];

export async function migrate(db: Db): Promise<string[]> {
  await db.execute(sql`CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY)`);
  const done = new Set((await db.select().from(schemaMigrations)).map((r) => r.id));
  const applied: string[] = [];
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    await db.transaction(async (tx) => {
      for (const stmt of m.sql) await tx.execute(sql.raw(stmt));
      await tx.execute(sql`INSERT INTO schema_migrations (id) VALUES (${m.id})`);
    });
    applied.push(m.id);
  }
  return applied;
}
