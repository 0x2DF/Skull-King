import { randomInt } from 'node:crypto';
import { createGame, isError, reduce, type GameState } from '@skull-king/engine';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, type RoomConfig } from '@skull-king/protocol';
import type { UnfinishedGame } from './db/store.ts';
import { Metrics } from './metrics.ts';
import { silentLog, type GamePersistence, type Log } from './persistence.ts';
import type { ReplayArchive } from './replays.ts';
import { DEFAULT_LIMITS, Room, newSeed, type RoomDeps, type RoomLimits } from './room.ts';

export interface RegistryOptions {
  now?: () => number;
  roundEndMs?: number;
  persist?: GamePersistence | null;
  archive?: ReplayArchive;
  log?: Log;
  metrics?: Metrics;
  limits?: Partial<RoomLimits>;
}

/** Owns all rooms and the session → room mapping. */
export class RoomRegistry {
  private rooms = new Map<string, Room>();
  private bySession = new Map<string, string>();
  private opts: Required<Omit<RegistryOptions, 'limits' | 'archive'>> & {
    limits: RoomLimits;
    archive: ReplayArchive | undefined;
  };
  /** When draining, no new rooms are accepted so running games can finish. */
  draining = false;

  constructor(opts: RegistryOptions = {}) {
    this.opts = {
      now: opts.now ?? Date.now,
      roundEndMs: opts.roundEndMs ?? 5000,
      persist: opts.persist ?? null,
      archive: opts.archive,
      log: opts.log ?? silentLog,
      metrics: opts.metrics ?? new Metrics(opts.now),
      limits: { ...DEFAULT_LIMITS, ...opts.limits },
    };
  }

  get metrics(): Metrics {
    return this.opts.metrics;
  }

  newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
  }

  private deps(code: string): RoomDeps {
    return {
      now: this.opts.now,
      roundEndMs: this.opts.roundEndMs,
      newSeed,
      onMemberRemoved: (id) => {
        if (this.bySession.get(id) === code) this.bySession.delete(id);
      },
      onClosed: () => {
        this.rooms.delete(code);
      },
      persist: this.opts.persist,
      ...(this.opts.archive && { archive: this.opts.archive }),
      log: this.opts.log,
      metrics: this.opts.metrics,
      limits: this.opts.limits,
    };
  }

  create(hostId: string, config: RoomConfig): Room {
    const code = this.newCode();
    const room = new Room(code, hostId, config, this.deps(code));
    this.rooms.set(code, room);
    return room;
  }

  /** Rebuild a room from the database: replay the action log on top of the latest snapshot. */
  async restore(u: UnfinishedGame): Promise<Room | null> {
    const g = u.game;
    let state: GameState;
    if (u.snapshot) state = u.snapshot.state;
    else {
      // Only what the engine knows about a seat: the stored one also carries the face.
      const seats = g.seats.map(({ id, name }) => ({ id, name }));
      const created = createGame(g.config, seats, g.seed);
      if (isError(created)) {
        this.opts.log.error({ gameId: g.id, err: created.message }, 'cannot recreate game');
        return null;
      }
      state = created;
    }
    let seq = u.snapshot?.seq ?? 0;
    for (const a of u.actions) {
      const r = reduce(state, a.action);
      if ('error' in r) {
        this.opts.log.error(
          { gameId: g.id, seq: a.seq, err: r.error.message },
          'replay failed; skipping game',
        );
        return null;
      }
      state = r.state;
      seq = a.seq;
    }
    if (this.rooms.has(g.roomCode)) return null;
    const room = new Room(g.roomCode, g.hostId, g.roomConfig, this.deps(g.roomCode));
    this.rooms.set(g.roomCode, room);
    await room.enqueue(() =>
      room.restoreGame({ gameId: g.id, state, actionSeq: seq, members: g.seats, hostId: g.hostId }),
    );
    // Seats belong to sessions: reconnecting with the same cookie finds the room again.
    for (const s of g.seats) if (!s.id.startsWith('bot:')) this.bySession.set(s.id, g.roomCode);
    this.opts.metrics.inc('gamesRecovered');
    return room;
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  /** Record that a session is in a room (the room reports removals through its deps). */
  assign(sessionId: string, code: string): void {
    this.bySession.set(sessionId, code);
  }

  roomOf(sessionId: string): Room | undefined {
    const code = this.bySession.get(sessionId);
    return code ? this.rooms.get(code) : undefined;
  }

  get size(): number {
    return this.rooms.size;
  }

  /** Rooms with a game in progress (what a deployment has to wait for). */
  get activeGames(): number {
    return this.all().filter((r) => r.status === 'playing').length;
  }

  all(): Room[] {
    return [...this.rooms.values()];
  }

  /** Drop idle lobbies and old finished games. Runs inside each room's mailbox. */
  async sweep(): Promise<void> {
    await Promise.all(this.all().map((r) => r.enqueue(() => r.reap())));
  }
}
