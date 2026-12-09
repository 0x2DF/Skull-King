import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';
import type { Action, GameConfig, GameState, Seat } from '@skull-king/engine';
import type { Replay, RoomConfig } from '@skull-king/protocol';
import type { Db } from './connect.ts';
import * as t from './schema.ts';
import { toReplay } from '../replays.ts';

export interface NewGame {
  id: string;
  roomCode: string;
  hostId: string;
  roomConfig: RoomConfig;
  config: GameConfig;
  seed: string;
  seats: Seat[];
  at: number;
}

export interface FinalResult {
  seat: number;
  name: string;
  score: number;
  rank: number;
}

export interface UnfinishedGame {
  game: NewGame;
  snapshot: { seq: number; state: GameState } | null;
  actions: { seq: number; action: Action }[];
}

export interface SessionRow {
  hash: string;
  sessionId: string;
  lastSeen: number;
  expires: number | null;
}

/** Everything the server needs from the database. Writes are idempotent so they can be retried. */
export interface GameStore {
  createGame(g: NewGame): Promise<void>;
  appendAction(gameId: string, seq: number, action: Action, at: number): Promise<void>;
  saveSnapshot(gameId: string, seq: number, state: GameState): Promise<void>;
  finishGame(
    gameId: string,
    roomCode: string,
    status: 'finished' | 'abandoned',
    results: FinalResult[],
    at: number,
  ): Promise<void>;
  loadUnfinished(): Promise<UnfinishedGame[]>;
  /** The full action log of a finished game; null for unknown or unfinished games. */
  loadReplay(gameId: string): Promise<Replay | null>;
  saveSession(row: SessionRow): Promise<void>;
  loadSessions(): Promise<SessionRow[]>;
  deleteExpiredSessions(now: number, idleBefore: number): Promise<void>;
}

export class PgGameStore implements GameStore {
  private db: Db;
  constructor(db: Db) {
    this.db = db;
  }

  async createGame(g: NewGame): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .insert(t.rooms)
        .values({
          code: g.roomCode,
          hostId: g.hostId,
          config: g.roomConfig,
          status: 'playing',
          createdAt: g.at,
        })
        .onConflictDoUpdate({
          target: t.rooms.code,
          set: { hostId: g.hostId, config: g.roomConfig, status: 'playing', createdAt: g.at },
        });
      await tx
        .insert(t.games)
        .values({
          id: g.id,
          roomCode: g.roomCode,
          config: g.config,
          seed: g.seed,
          seats: g.seats,
          status: 'playing',
          createdAt: g.at,
        })
        .onConflictDoNothing();
    });
  }

  async appendAction(gameId: string, seq: number, action: Action, at: number): Promise<void> {
    await this.db.insert(t.actions).values({ gameId, seq, action, at }).onConflictDoNothing();
  }

  async saveSnapshot(gameId: string, seq: number, state: GameState): Promise<void> {
    await this.db.insert(t.snapshots).values({ gameId, seq, state }).onConflictDoNothing();
  }

  async finishGame(
    gameId: string,
    roomCode: string,
    status: 'finished' | 'abandoned',
    results: FinalResult[],
    at: number,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.update(t.games).set({ status, finishedAt: at }).where(eq(t.games.id, gameId));
      await tx.update(t.rooms).set({ status }).where(eq(t.rooms.code, roomCode));
      if (results.length) {
        await tx
          .insert(t.results)
          .values(results.map((r) => ({ gameId, ...r })))
          .onConflictDoNothing();
      }
    });
  }

  async loadUnfinished(): Promise<UnfinishedGame[]> {
    const rows = await this.db.select().from(t.games).where(eq(t.games.status, 'playing'));
    const out: UnfinishedGame[] = [];
    for (const g of rows) {
      const room = (await this.db.select().from(t.rooms).where(eq(t.rooms.code, g.roomCode)))[0];
      const snap = (
        await this.db
          .select()
          .from(t.snapshots)
          .where(eq(t.snapshots.gameId, g.id))
          .orderBy(desc(t.snapshots.seq))
          .limit(1)
      )[0];
      const after = await this.db
        .select()
        .from(t.actions)
        .where(and(eq(t.actions.gameId, g.id), gt(t.actions.seq, snap?.seq ?? 0)))
        .orderBy(asc(t.actions.seq));
      out.push({
        game: {
          id: g.id,
          roomCode: g.roomCode,
          hostId: room?.hostId ?? '',
          roomConfig: (room?.config ?? {}) as RoomConfig,
          config: g.config as GameConfig,
          seed: g.seed,
          seats: g.seats as Seat[],
          at: g.createdAt,
        },
        snapshot: snap ? { seq: snap.seq, state: snap.state as GameState } : null,
        actions: after.map((a) => ({ seq: a.seq, action: a.action as Action })),
      });
    }
    return out;
  }

  async loadReplay(gameId: string): Promise<Replay | null> {
    const g = (await this.db.select().from(t.games).where(eq(t.games.id, gameId)))[0];
    if (!g || g.status !== 'finished') return null;
    const log = await this.db
      .select()
      .from(t.actions)
      .where(eq(t.actions.gameId, gameId))
      .orderBy(asc(t.actions.seq));
    return toReplay(
      g.config as GameConfig,
      g.seats as Seat[],
      g.seed,
      log.map((a) => a.action as Action),
    );
  }

  async saveSession(row: SessionRow): Promise<void> {
    await this.db
      .insert(t.sessions)
      .values({
        hash: row.hash,
        sessionId: row.sessionId,
        lastSeen: row.lastSeen,
        expires: row.expires,
      })
      .onConflictDoUpdate({
        target: t.sessions.hash,
        set: { lastSeen: row.lastSeen, expires: row.expires },
      });
  }

  async loadSessions(): Promise<SessionRow[]> {
    const rows = await this.db.select().from(t.sessions);
    return rows.map((r) => ({
      hash: r.hash,
      sessionId: r.sessionId,
      lastSeen: r.lastSeen,
      expires: r.expires,
    }));
  }

  async deleteExpiredSessions(now: number, idleBefore: number): Promise<void> {
    await this.db
      .delete(t.sessions)
      .where(
        sql`(${t.sessions.expires} IS NOT NULL AND ${t.sessions.expires} < ${now}) OR ${t.sessions.lastSeen} < ${idleBefore}`,
      );
  }
}
