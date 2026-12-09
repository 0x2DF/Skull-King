import type { PgDatabase } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { migrate } from './migrate.ts';
import * as schema from './schema.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = PgDatabase<any, typeof schema>;

export interface Connection {
  db: Db;
  close(): Promise<void>;
}

export async function connectPostgres(url: string): Promise<Connection> {
  const client = postgres(url, { max: 5, onnotice: () => {} });
  const db = drizzlePostgres(client, { schema });
  await migrate(db);
  return { db, close: () => client.end() };
}

/** In-process Postgres (WASM), for tests and tinkering without Docker. */
export async function connectPglite(): Promise<Connection> {
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const client = new PGlite();
  const db = drizzle(client, { schema }) as unknown as Db;
  await migrate(db);
  return { db, close: () => client.close() };
}
