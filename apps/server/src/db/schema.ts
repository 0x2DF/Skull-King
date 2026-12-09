import { bigint, integer, jsonb, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';

const ms = (name: string) => bigint(name, { mode: 'number' });

export const rooms = pgTable('rooms', {
  code: text('code').primaryKey(),
  hostId: text('host_id').notNull(),
  config: jsonb('config').notNull(),
  status: text('status').notNull(),
  createdAt: ms('created_at').notNull(),
});

export const games = pgTable('games', {
  id: uuid('id').primaryKey(),
  roomCode: text('room_code').notNull(),
  config: jsonb('config').notNull(),
  seed: text('seed').notNull(),
  seats: jsonb('seats').notNull(),
  status: text('status').notNull(), // playing | finished | abandoned
  createdAt: ms('created_at').notNull(),
  finishedAt: ms('finished_at'),
});

export const actions = pgTable(
  'actions',
  {
    gameId: uuid('game_id').notNull(),
    seq: integer('seq').notNull(),
    action: jsonb('action').notNull(),
    at: ms('at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.seq] })],
);

export const snapshots = pgTable(
  'snapshots',
  {
    gameId: uuid('game_id').notNull(),
    seq: integer('seq').notNull(),
    state: jsonb('state').notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.seq] })],
);

export const results = pgTable(
  'results',
  {
    gameId: uuid('game_id').notNull(),
    seat: integer('seat').notNull(),
    name: text('name').notNull(),
    score: integer('score').notNull(),
    rank: integer('rank').notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.seat] })],
);

export const sessions = pgTable('sessions', {
  hash: text('hash').primaryKey(),
  sessionId: text('session_id').notNull(),
  lastSeen: ms('last_seen').notNull(),
  expires: ms('expires'),
});

export const schemaMigrations = pgTable('schema_migrations', { id: text('id').primaryKey() });
