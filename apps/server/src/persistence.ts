import type { Action, GameConfig, GameState, Seat } from '@skull-king/engine';
import type { Avatar, RoomConfig } from '@skull-king/protocol';
import type { FinalResult, GameStore, SessionRow } from './db/store.ts';
import type { Metrics } from './metrics.ts';

export interface Log {
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
  error(obj: object, msg?: string): void;
  debug(obj: object, msg?: string): void;
  child(bindings: object): Log;
}

export const silentLog: Log = {
  info() {},
  warn() {},
  error() {},
  debug() {},
  child() {
    return silentLog;
  },
};

interface Item {
  label: string;
  op: () => Promise<void>;
  /** Resolves the caller after the first attempt (success or failure). */
  first: () => void;
}

/**
 * Ordered writes per lane (one lane per game). A failed write never blocks the game: the caller
 * is released after the first attempt and the write is retried in order with backoff. A crash
 * while writes are queued loses them, which is accepted.
 */
export class WriteQueue {
  private lanes = new Map<string, { items: Item[]; running: boolean }>();
  private log: Log;
  private metrics: Metrics | undefined;
  private delay: (ms: number) => Promise<void>;
  private maxBackoffMs: number;
  private waiters: (() => void)[] = [];

  constructor(
    opts: {
      log?: Log;
      metrics?: Metrics;
      delay?: (ms: number) => Promise<void>;
      maxBackoffMs?: number;
    } = {},
  ) {
    this.log = opts.log ?? silentLog;
    this.metrics = opts.metrics;
    this.delay = opts.delay ?? ((ms) => new Promise((r) => setTimeout(r, ms).unref?.()));
    this.maxBackoffMs = opts.maxBackoffMs ?? 30_000;
  }

  get pending(): number {
    let n = 0;
    for (const l of this.lanes.values()) n += l.items.length;
    return n;
  }

  submit(lane: string, label: string, op: () => Promise<void>): Promise<void> {
    return new Promise<void>((resolve) => {
      let l = this.lanes.get(lane);
      if (!l) this.lanes.set(lane, (l = { items: [], running: false }));
      const backlog = l.items.length > 0;
      l.items.push({ label, op, first: resolve });
      // Behind a stuck write: carry on in memory instead of waiting for the database.
      if (backlog) resolve();
      if (!l.running) void this.pump(lane);
    });
  }

  private async pump(lane: string): Promise<void> {
    const l = this.lanes.get(lane);
    if (!l) return;
    l.running = true;
    let attempt = 0;
    while (l.items.length) {
      const item = l.items[0] as Item;
      try {
        await item.op();
        this.metrics?.inc('dbWritesOk');
        l.items.shift();
        attempt = 0;
        item.first();
      } catch (err) {
        this.metrics?.inc('dbWriteFailures');
        this.log.error(
          { err: String(err), label: item.label, attempt, queued: this.pending },
          'db write failed',
        );
        item.first(); // release the game; keep the write
        await this.delay(Math.min(this.maxBackoffMs, 250 * 2 ** attempt++));
      }
    }
    l.running = false;
    this.lanes.delete(lane);
    this.waiters.splice(0).forEach((w) => w());
  }

  /** Resolves once every queued write has been stored (for shutdown and tests). */
  idle(): Promise<void> {
    return this.pending === 0 ? Promise.resolve() : new Promise((r) => this.waiters.push(r));
  }
}

/** A seat as recorded, with the face its player wore (absent in older games). */
export type StoredSeat = Seat & { avatar?: Avatar };

export interface GameStartInfo {
  gameId: string;
  roomCode: string;
  hostId: string;
  roomConfig: RoomConfig;
  config: GameConfig;
  seed: string;
  seats: Seat[];
  at: number;
}

/** What a room needs to record. Implementations decide how to treat failures. */
export interface GamePersistence {
  gameStarted(info: GameStartInfo): Promise<void>;
  action(gameId: string, seq: number, action: Action, at: number): Promise<void>;
  snapshot(gameId: string, seq: number, state: GameState): Promise<void>;
  finished(
    gameId: string,
    roomCode: string,
    status: 'finished' | 'abandoned',
    results: FinalResult[],
    at: number,
  ): Promise<void>;
}

export class QueuedPersistence implements GamePersistence {
  private store: GameStore;
  readonly queue: WriteQueue;

  constructor(store: GameStore, queue: WriteQueue) {
    this.store = store;
    this.queue = queue;
  }

  gameStarted(i: GameStartInfo): Promise<void> {
    return this.queue.submit(i.gameId, 'createGame', () =>
      this.store.createGame({
        id: i.gameId,
        roomCode: i.roomCode,
        hostId: i.hostId,
        roomConfig: i.roomConfig,
        config: i.config,
        seed: i.seed,
        seats: i.seats,
        at: i.at,
      }),
    );
  }
  action(gameId: string, seq: number, action: Action, at: number): Promise<void> {
    return this.queue.submit(gameId, `action ${seq}`, () =>
      this.store.appendAction(gameId, seq, action, at),
    );
  }
  snapshot(gameId: string, seq: number, state: GameState): Promise<void> {
    return this.queue.submit(gameId, `snapshot ${seq}`, () =>
      this.store.saveSnapshot(gameId, seq, state),
    );
  }
  finished(
    gameId: string,
    roomCode: string,
    status: 'finished' | 'abandoned',
    results: FinalResult[],
    at: number,
  ): Promise<void> {
    return this.queue.submit(gameId, 'finish', () =>
      this.store.finishGame(gameId, roomCode, status, results, at),
    );
  }
}

export type { SessionRow };
