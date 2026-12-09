import { randomBytes } from 'node:crypto';
import {
  createGame,
  defaultHandSizes,
  isError,
  reduce,
  validateConfig,
  viewFor,
  type Action,
  type GameConfig,
  type GameEvent,
  type GameState,
  type ReduceResult,
  type RuleError,
} from '@skull-king/engine';
import {
  errorMsg,
  eventMsg,
  snapshotMsg,
  type ClientMessage,
  type ErrorCode,
  type Member,
  type RoomConfig,
  type RoomEvent,
  type RoomStatus,
  type RoomView,
  type ServerMessage,
  type WireEvent,
} from '@skull-king/protocol';

export interface Connection {
  send(msg: ServerMessage): void;
  close(): void;
}

export interface RoomDeps {
  now: () => number;
  /** Delay before the next round is dealt after the round summary. */
  roundEndMs: number;
  newSeed: () => string;
  /** Called when a session stops belonging to the room (left, kicked, room closed). */
  onMemberRemoved: (sessionId: string) => void;
  onClosed: () => void;
  /** Hook for the action log (M4). Awaited before anything is broadcast. */
  persist?: (action: Action, state: GameState) => void | Promise<void>;
}

interface MemberRec {
  id: string;
  name: string;
  ready: boolean;
  conn: Connection | null;
  seat: number | null;
}

export const MAX_ROOM_MEMBERS = 8;

export const defaultRoomConfig = (): RoomConfig => ({
  scoring: 'classic',
  cards: { tigress: false, loot: false, kraken: false, whale: false },
  pirateAbilities: false,
  cannon: false,
  timeouts: { bidMs: 30_000, playMs: 20_000, abilityMs: 20_000 },
});

/**
 * One actor per room. Everything that touches room state goes through `enqueue`, which runs
 * jobs strictly one at a time, so sockets, timers and (later) bots can never race.
 */
export class Room {
  readonly code: string;
  hostId: string;
  status: RoomStatus = 'lobby';
  config: RoomConfig;
  game: GameState | null = null;
  seq = 0;
  private members: MemberRec[] = [];
  private tail: Promise<unknown> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private deps: RoomDeps;

  constructor(code: string, hostId: string, config: RoomConfig, deps: RoomDeps) {
    this.deps = deps;
    this.code = code;
    this.hostId = hostId;
    this.config = config;
  }

  /** Run a job after all earlier ones have finished. Errors never break the queue. */
  enqueue<T>(job: () => T | Promise<T>): Promise<T> {
    const run = this.tail.then(job);
    this.tail = run.catch(() => undefined);
    return run;
  }

  get isClosed(): boolean {
    return this.closed;
  }

  memberIds(): string[] {
    return this.members.map((m) => m.id);
  }

  has(sessionId: string): boolean {
    return this.members.some((m) => m.id === sessionId);
  }

  // ---- membership -------------------------------------------------------------------------

  /** Add a new member (lobby only) or re-attach an existing one. */
  join(sessionId: string, name: string, conn: Connection): ErrorCode | null {
    const existing = this.rec(sessionId);
    if (existing) {
      this.attach(sessionId, conn);
      return null;
    }
    if (this.status !== 'lobby') return 'gameStarted';
    if (this.members.length >= MAX_ROOM_MEMBERS) return 'roomFull';
    const rec: MemberRec = { id: sessionId, name, ready: false, conn, seat: null };
    this.members.push(rec);
    this.emit({ e: 'memberJoined', member: this.memberOf(rec) }, sessionId);
    conn.send(snapshotMsg(this.seq, this.snapshot(rec)));
    return null;
  }

  /** Bind a (new) connection to a member; an older connection of the same session is closed. */
  attach(sessionId: string, conn: Connection): void {
    const rec = this.rec(sessionId);
    if (!rec) return;
    const old = rec.conn;
    rec.conn = conn;
    if (old && old !== conn) old.close();
    this.emit({ e: 'memberUpdated', id: sessionId, connected: true }, sessionId);
    conn.send(snapshotMsg(this.seq, this.snapshot(rec)));
  }

  /** A socket went away. Ignored if the member has already moved to a newer connection. */
  detach(sessionId: string, conn: Connection): void {
    const rec = this.rec(sessionId);
    if (!rec || rec.conn !== conn) return;
    rec.conn = null;
    this.emit({ e: 'memberUpdated', id: sessionId, connected: false });
    this.migrateHost();
  }

  /** Request a fresh snapshot (for example after a sequence gap). */
  resync(sessionId: string): void {
    const rec = this.rec(sessionId);
    rec?.conn?.send(snapshotMsg(this.seq, this.snapshot(rec)));
  }

  private removeMember(sessionId: string): void {
    const i = this.members.findIndex((m) => m.id === sessionId);
    if (i < 0) return;
    this.members.splice(i, 1);
    this.deps.onMemberRemoved(sessionId);
    this.emit({ e: 'memberLeft', id: sessionId });
    if (this.members.length === 0) return this.close();
    this.migrateHost();
  }

  /** If the host is gone or disconnected, the next connected human in join/seat order takes over. */
  private migrateHost(): void {
    const host = this.rec(this.hostId);
    if (host?.conn) return;
    const next = this.members.find((m) => m.conn);
    if (next && next.id !== this.hostId) {
      this.hostId = next.id;
      this.emit({ e: 'hostChanged', id: next.id });
    } else if (!host && this.members[0]) {
      this.hostId = this.members[0].id;
      this.emit({ e: 'hostChanged', id: this.hostId });
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.emit({ e: 'roomClosed' });
    for (const m of this.members) this.deps.onMemberRemoved(m.id);
    this.members = [];
    this.deps.onClosed();
  }

  // ---- message handling -------------------------------------------------------------------

  /** Handle one validated client message from a session. Always runs inside the mailbox. */
  async handle(sessionId: string, msg: ClientMessage): Promise<void> {
    const rec = this.rec(sessionId);
    if (!rec || this.closed) return;
    const fail = (code: ErrorCode, message: string) => rec.conn?.send(errorMsg(code, message));

    switch (msg.type) {
      case 'leaveRoom':
        if (this.status === 'lobby') this.removeMember(sessionId);
        else {
          // Seats are never removed once the game has started: the player just stops watching.
          rec.conn = null;
          this.emit({ e: 'memberUpdated', id: sessionId, connected: false });
          this.deps.onMemberRemoved(sessionId);
          this.migrateHost();
        }
        return;
      case 'resync':
        return this.resync(sessionId);
      case 'chat':
        return this.emit({
          e: 'chat',
          from: sessionId,
          name: rec.name,
          text: msg.payload.text,
          at: this.deps.now(),
        });
      case 'mute':
        return fail('unsupported', 'muting arrives in M4');
      case 'ready':
        if (this.status !== 'lobby') return fail('wrongPhase', 'the game has already started');
        rec.ready = msg.payload.ready;
        return this.emit({ e: 'memberUpdated', id: sessionId, ready: rec.ready });
      case 'setConfig': {
        if (sessionId !== this.hostId) return fail('notHost', 'only the host can change settings');
        if (this.status !== 'lobby') return fail('wrongPhase', 'the game has already started');
        const bad = this.checkConfig(msg.payload.config, Math.max(3, this.members.length));
        if (bad) return fail(bad.code, bad.message);
        this.config = msg.payload.config;
        return this.emit({ e: 'configChanged', config: this.config });
      }
      case 'kick': {
        if (sessionId !== this.hostId) return fail('notHost', 'only the host can kick');
        if (this.status !== 'lobby') return fail('unsupported', 'kicking mid-game arrives in M4');
        const target = this.rec(msg.payload.playerId);
        if (!target || target.id === sessionId) return fail('notInRoom', 'no such player');
        const conn = target.conn;
        this.removeMember(target.id);
        conn?.close();
        return;
      }
      case 'start':
        return this.startGame(rec, fail);
      case 'bid':
        return this.act(
          rec,
          { t: 'bid', seat: rec.seat as number, n: msg.payload.n, now: 0 },
          fail,
        );
      case 'cannon':
        return this.act(
          rec,
          { t: 'cannon', seat: rec.seat as number, load: msg.payload.load, now: 0 },
          fail,
        );
      case 'wager':
        return this.act(
          rec,
          { t: 'wager', seat: rec.seat as number, amount: msg.payload.amount, now: 0 },
          fail,
        );
      case 'play': {
        const { card, as } = msg.payload;
        const action: Action = as
          ? { t: 'play', seat: rec.seat as number, card, as, now: 0 }
          : { t: 'play', seat: rec.seat as number, card, now: 0 };
        return this.act(rec, action, fail);
      }
      case 'ability':
        return this.act(
          rec,
          { t: 'ability', seat: rec.seat as number, payload: msg.payload.payload, now: 0 },
          fail,
        );
      case 'createRoom':
      case 'joinRoom':
      case 'ping':
        return; // handled by the server layer
    }
  }

  private checkConfig(c: RoomConfig, players: number): RuleError | null {
    return validateConfig(this.toGameConfig(c, players), players);
  }

  private toGameConfig(c: RoomConfig, players: number): GameConfig {
    const { handSizes, ...rest } = c;
    return { ...rest, handSizes: handSizes ?? defaultHandSizes(players) };
  }

  private async startGame(rec: MemberRec, fail: (c: ErrorCode, m: string) => void): Promise<void> {
    if (rec.id !== this.hostId) return fail('notHost', 'only the host can start the game');
    if (this.status !== 'lobby') return fail('wrongPhase', 'the game has already started');
    const n = this.members.length;
    if (n < 3) return fail('notEnoughPlayers', 'at least 3 players are needed');
    const created = createGame(
      this.toGameConfig(this.config, n),
      this.members.map((m) => ({ id: m.id, name: m.name })),
      this.deps.newSeed(),
    );
    if (isError(created)) return fail(created.code, created.message);
    this.members.forEach((m, i) => (m.seat = i));
    this.game = created;
    this.status = 'playing';
    await this.apply({ t: 'start', now: this.deps.now() });
  }

  private async act(
    rec: MemberRec,
    action: Action,
    fail: (c: ErrorCode, m: string) => void,
  ): Promise<void> {
    if (!this.game) return fail('wrongPhase', 'the game has not started');
    if (rec.seat === null) return fail('notSeated', 'you have no seat in this game');
    const err = await this.apply({ ...action, now: this.deps.now() } as Action);
    if (err) fail(err.code, err.message);
  }

  /** Reduce, persist, then broadcast. Returns the rule error, if any. */
  private async apply(action: Action): Promise<RuleError | null> {
    const game = this.game as GameState;
    const r: ReduceResult = reduce(game, action);
    if ('error' in r) return r.error;
    this.game = r.state;
    await this.deps.persist?.(action, r.state);
    for (const e of r.events) this.emit(wire(e), undefined, e);
    this.afterChange();
    return null;
  }

  private afterChange(): void {
    const game = this.game;
    if (!game) return;
    if (game.phase.t === 'gameOver') this.status = 'finished';
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (game.phase.t === 'roundEnd') {
      const turnId = game.turnId;
      this.timer = setTimeout(() => {
        void this.enqueue(async () => {
          // Ignore if the state moved on while the timer was pending.
          if (this.closed || !this.game || this.game.turnId !== turnId) return;
          await this.apply({ t: 'advance', now: this.deps.now() });
        });
      }, this.deps.roundEndMs);
      this.timer.unref?.();
    }
  }

  // ---- fan-out ----------------------------------------------------------------------------

  /** Send one event (one sequence number) to every connected member. */
  private emit(e: WireEvent, skip?: string, source?: GameEvent): void {
    const seq = ++this.seq;
    for (const m of this.members) {
      if (!m.conn || m.id === skip) continue;
      let out: WireEvent = e;
      if (source?.e === 'handDealt') {
        const own = m.seat === source.seat;
        out = own
          ? { e: 'handDealt', seat: source.seat, count: source.cards.length, cards: source.cards }
          : { e: 'handDealt', seat: source.seat, count: source.cards.length };
      }
      m.conn.send(eventMsg(seq, out));
    }
  }

  // ---- views ------------------------------------------------------------------------------

  private rec(id: string): MemberRec | undefined {
    return this.members.find((m) => m.id === id);
  }

  private memberOf(m: MemberRec): Member {
    return { id: m.id, name: m.name, ready: m.ready, connected: m.conn !== null, seat: m.seat };
  }

  snapshot(rec: MemberRec): RoomView {
    return {
      code: this.code,
      hostId: this.hostId,
      status: this.status,
      members: this.members.map((m) => this.memberOf(m)),
      config: this.config,
      game: this.game ? viewFor(this.game, rec.seat ?? 'spectator') : null,
      you: { id: rec.id, seat: rec.seat },
    };
  }
}

/** Placeholder mapping: handDealt is rewritten per recipient in `emit`. */
function wire(e: GameEvent): WireEvent {
  if (e.e === 'handDealt') return { e: 'handDealt', seat: e.seat, count: e.cards.length };
  return e as Exclude<GameEvent, { e: 'handDealt' }>;
}

export const newSeed = (): string => randomBytes(16).toString('hex');
export type { RoomEvent };
