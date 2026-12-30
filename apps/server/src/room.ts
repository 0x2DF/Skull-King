import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  createBot,
  storedBotLevel,
  toAction,
  trashTalk,
  type Bot,
  type Rng,
} from '@skull-king/bots';
import {
  createGame,
  cursedSeas,
  defaultHandSizes,
  isError,
  ranks,
  reduce,
  validateConfig,
  viewFor,
  type Action,
  type GameConfig,
  type GameEvent,
  type GameState,
  type ReduceResult,
  type RuleError,
  type Seat,
} from '@skull-king/engine';
import {
  AVATARS,
  errorMsg,
  eventMsg,
  snapshotMsg,
  type Avatar,
  type ClientMessage,
  type BotLevel,
  type ErrorCode,
  type Member,
  type RoomConfig,
  type RoomStatus,
  type RoomView,
  type ServerMessage,
  type WireEvent,
  TRICK_HOLD_MS,
} from '@skull-king/protocol';
import type { Metrics } from './metrics.ts';
import type { GamePersistence, Log, StoredSeat } from './persistence.ts';
import { toReplay, type ReplayArchive } from './replays.ts';

export interface Connection {
  send(msg: ServerMessage): void;
  close(): void;
}

export interface RoomLimits {
  /** Consecutive timeouts after which a seat is marked away. */
  awayAfter: number;
  /** Pause before an away seat's move is made for it, so the table stays readable. */
  awayMoveMs: number;
  /** A game with no human present is abandoned after this long. */
  pauseAbandonMs: number;
  /** A lobby with no activity is removed after this long. */
  lobbyIdleMs: number;
  /** A finished game is dropped from memory after this long (it stays in the database). */
  finishedMs: number;
  /** Average pause before a bot moves, so the table stays readable. */
  botMoveMs: number;
  /** Least time between two bot taunts (the end of a game is always worth one). */
  botChatGapMs: number;
  /** How long a finished trick stays on the table before anyone can move again. */
  trickHoldMs: number;
}

export const DEFAULT_LIMITS: RoomLimits = {
  awayAfter: 2,
  awayMoveMs: 600,
  pauseAbandonMs: 3600_000,
  lobbyIdleMs: 30 * 60_000,
  finishedMs: 10 * 60_000,
  botMoveMs: 700,
  botChatGapMs: 6000,
  trickHoldMs: TRICK_HOLD_MS,
};

export interface RoomDeps {
  now: () => number;
  /** Delay before the next round is dealt after the round summary. */
  roundEndMs: number;
  newSeed: () => string;
  /** Called when a session stops belonging to the room (left, kicked, room closed). */
  onMemberRemoved: (sessionId: string) => void;
  onClosed: () => void;
  persist: GamePersistence | null;
  /** Where finished games are kept for replay when there is no database. */
  archive?: ReplayArchive;
  log: Log;
  metrics: Metrics;
  limits: RoomLimits;
  /** Randomness for bots; defaults to Math.random. */
  botRng?: Rng;
}

interface MemberRec {
  id: string;
  name: string;
  avatar: Avatar;
  ready: boolean;
  conn: Connection | null;
  seat: number | null;
  away: boolean;
  /** Timeouts in a row; reset by any move of the player. */
  timeouts: number;
  kicked: boolean;
  /** Computer player (no socket, never away). A kicked human's seat becomes one too. */
  bot: BotLevel | null;
}

const BOT_PREFIX = 'bot:';
const BOT_NAMES = [
  'Barnacle Bill',
  'Mad Mabel',
  'Salty Pete',
  'Captain Crumb',
  'Peg-Leg Pru',
  'One-Eyed Ike',
  'Squall Sally',
  'Dread Dougal',
];

export const MAX_ROOM_MEMBERS = 8;
const NOOP: WireEvent = { e: 'noop' };

export const defaultRoomConfig = (): RoomConfig => ({
  scoring: 'classic',
  cards: { tigress: true, loot: true, kraken: true, whale: true },
  cursed: cursedSeas(false),
  pirateAbilities: true,
  cannon: false,
  botChatter: false,
  timeouts: { bidMs: 30_000, playMs: 20_000, abilityMs: 20_000 },
});

interface EmitOptions {
  /** Do not send to this member (they get a snapshot instead). */
  skip?: string;
  /** Only this member sees the event; everyone else gets a placeholder. */
  only?: string;
  /** Per-recipient rendering; return NOOP-like placeholder to hide it. */
  render?: (m: MemberRec) => WireEvent;
}

/**
 * One actor per room. Everything that touches room state goes through `enqueue`, which runs
 * jobs strictly one at a time, so sockets, timers and bot moves can never race.
 */
export class Room {
  readonly code: string;
  hostId: string;
  status: RoomStatus = 'lobby';
  config: RoomConfig;
  game: GameState | null = null;
  seq = 0;
  paused = false;
  /** The game was paused on purpose (single player), not because everyone left. */
  private held = false;
  /** Until then the last trick is still being looked at: nobody moves. */
  private holdUntil = 0;
  lastActivity: number;
  finishedAt: number | null = null;
  private gameId: string | null = null;
  private actionSeq = 0;
  /** Applied actions, kept for the archive (complete only for games started in this process). */
  private actionLog: Action[] = [];
  private replayId: string | null = null;
  private members: MemberRec[] = [];
  private muted = new Map<string, Set<string>>();
  private tail: Promise<unknown> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private timerKey = '';
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private botKey = '';
  private lastTaunt = -Infinity;
  private abandonTimer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private deps: RoomDeps;
  private log: Log;

  constructor(code: string, hostId: string, config: RoomConfig, deps: RoomDeps) {
    this.code = code;
    this.hostId = hostId;
    this.config = config;
    this.deps = deps;
    this.log = deps.log.child({ roomId: code });
    this.lastActivity = deps.now();
  }

  /** Run a job after all earlier ones have finished. Errors never break the queue. */
  enqueue<T>(job: () => T | Promise<T>): Promise<T> {
    const run = this.tail.then(job);
    this.tail = run.catch((err) =>
      this.log.error({ err: String(err), seq: this.seq }, 'room job failed'),
    );
    return run;
  }

  get isClosed(): boolean {
    return this.closed;
  }
  get humanCount(): number {
    return this.members.filter((m) => !m.bot).length;
  }
  get gameIdValue(): string | null {
    return this.gameId;
  }

  has(sessionId: string): boolean {
    return this.members.some((m) => m.id === sessionId);
  }

  // ---- membership -------------------------------------------------------------------------

  /** Add a new member (lobby only) or re-attach an existing one. */
  async join(sessionId: string, name: string, conn: Connection): Promise<ErrorCode | null> {
    this.touch();
    const existing = this.rec(sessionId);
    if (existing) {
      if (existing.kicked) return 'kicked';
      await this.attach(sessionId, conn);
      return null;
    }
    if (this.status !== 'lobby') return 'gameStarted';
    if (this.members.length >= MAX_ROOM_MEMBERS) return 'roomFull';
    const rec = this.newRec(sessionId, name, conn);
    this.members.push(rec);
    this.emit({ e: 'memberJoined', member: this.memberOf(rec) }, { skip: sessionId });
    conn.send(snapshotMsg(this.seq, this.snapshot(rec)));
    return null;
  }

  /** Bind a (new) connection to a member; an older connection of the same session is closed. */
  async attach(sessionId: string, conn: Connection): Promise<void> {
    this.touch();
    const rec = this.rec(sessionId);
    if (!rec || rec.kicked) return;
    const old = rec.conn;
    rec.conn = conn;
    if (old && old !== conn) old.close();
    // Coming back clears the away mark: the player is here again.
    const wasAway = rec.away;
    rec.away = false;
    rec.timeouts = 0;
    this.emit(
      { e: 'memberUpdated', id: sessionId, connected: true, ...(wasAway && { away: false }) },
      { skip: sessionId },
    );
    conn.send(snapshotMsg(this.seq, this.snapshot(rec)));
    await this.settle();
  }

  /** A socket went away. Ignored if the member has already moved to a newer connection. */
  async detach(sessionId: string, conn: Connection): Promise<void> {
    const rec = this.rec(sessionId);
    if (!rec || rec.conn !== conn) return;
    rec.conn = null;
    this.emit({ e: 'memberUpdated', id: sessionId, connected: false });
    this.migrateHost();
    await this.settle();
  }

  /** Request a fresh snapshot (for example after a sequence gap). */
  resync(sessionId: string): void {
    const rec = this.rec(sessionId);
    rec?.conn?.send(snapshotMsg(this.seq, this.snapshot(rec)));
  }

  /** A random face nobody in the room is wearing (there are more faces than places). */
  private freeAvatar(): Avatar {
    const taken = new Set(this.members.map((m) => m.avatar));
    const free = AVATARS.filter((a) => !taken.has(a));
    return free[randomInt(free.length)] as Avatar;
  }

  private newRec(
    id: string,
    name: string,
    conn: Connection | null,
    avatar = this.freeAvatar(),
  ): MemberRec {
    return {
      id,
      name,
      avatar,
      ready: false,
      conn,
      seat: null,
      away: false,
      timeouts: 0,
      kicked: false,
      bot: null,
    };
  }

  private removeMember(sessionId: string): void {
    const i = this.members.findIndex((m) => m.id === sessionId);
    if (i < 0) return;
    this.members.splice(i, 1);
    this.muted.delete(sessionId);
    if (!sessionId.startsWith(BOT_PREFIX)) this.deps.onMemberRemoved(sessionId);
    this.emit({ e: 'memberLeft', id: sessionId });
    if (this.humanCount === 0) return this.close();
    this.migrateHost();
  }

  /** If the host is gone or disconnected, the next connected human in join/seat order takes over. */
  private migrateHost(): void {
    const host = this.rec(this.hostId);
    if (host?.conn) return;
    const next = this.members.find((m) => m.conn && !m.kicked);
    if (next && next.id !== this.hostId) {
      this.hostId = next.id;
      this.emit({ e: 'hostChanged', id: next.id });
    } else if (!host && this.members.some((m) => !m.bot)) {
      this.hostId = (this.members.find((m) => !m.bot) as MemberRec).id;
      this.emit({ e: 'hostChanged', id: this.hostId });
    }
  }

  /** Close the room: everyone is told, the room disappears from the registry. */
  close(): void {
    if (this.closed) return;
    this.dispose();
    this.emit({ e: 'roomClosed' });
    for (const m of this.members) if (!m.bot) this.deps.onMemberRemoved(m.id);
    this.members = [];
    this.deps.onClosed();
  }

  /** Stop all timers without telling anyone (server shutdown). The game stays resumable. */
  dispose(): void {
    this.closed = true;
    this.clearTimer();
    this.clearBotTimer();
    if (this.abandonTimer) clearTimeout(this.abandonTimer);
    this.abandonTimer = null;
  }

  /** Record a running game as abandoned, then close. */
  private async abandon(): Promise<void> {
    if (this.closed) return;
    this.log.info({ seq: this.seq }, 'game abandoned (no human returned)');
    if (this.gameId && this.status === 'playing') {
      await this.deps.persist?.finished(this.gameId, this.code, 'abandoned', [], this.deps.now());
    }
    this.close();
  }

  /** Called periodically by the registry: drop idle lobbies and old finished games. */
  async reap(): Promise<void> {
    if (this.closed) return;
    const idle = this.deps.now() - this.lastActivity;
    if (this.status === 'lobby' && idle > this.deps.limits.lobbyIdleMs) {
      this.log.info({}, 'closing idle lobby');
      this.close();
    } else if (
      this.status === 'finished' &&
      this.finishedAt !== null &&
      this.deps.now() - this.finishedAt > this.deps.limits.finishedMs
    ) {
      this.log.info({}, 'dropping finished game from memory');
      this.close();
    }
  }

  // ---- message handling -------------------------------------------------------------------

  /** Handle one validated client message from a session. Always runs inside the mailbox. */
  async handle(sessionId: string, msg: ClientMessage): Promise<void> {
    const rec = this.rec(sessionId);
    if (!rec || this.closed) return;
    this.touch();
    const fail = (code: ErrorCode, message: string) => rec.conn?.send(errorMsg(code, message));

    switch (msg.type) {
      case 'leaveRoom':
        if (this.status === 'lobby') this.removeMember(sessionId);
        else {
          // Seats are never removed once the game has started: the player just stops watching.
          rec.conn = null;
          rec.away = true;
          this.emit({ e: 'memberUpdated', id: sessionId, connected: false, away: true });
          this.deps.onMemberRemoved(sessionId);
          this.migrateHost();
        }
        break;
      case 'resync':
        this.resync(sessionId);
        break;
      case 'chat':
        this.say(rec, msg.payload.text);
        break;
      case 'mute': {
        const { playerId, muted } = msg.payload;
        if (playerId === sessionId || !this.has(playerId))
          return fail('notInRoom', 'no such player');
        const set = this.muted.get(sessionId) ?? new Set<string>();
        if (muted) set.add(playerId);
        else set.delete(playerId);
        this.muted.set(sessionId, set);
        // Only the muter hears about it; the muted player is never told.
        this.emit({ e: 'muteChanged', playerId, muted }, { only: sessionId });
        break;
      }
      case 'ready':
        if (this.status !== 'lobby') return fail('wrongPhase', 'the game has already started');
        rec.ready = msg.payload.ready;
        this.emit({ e: 'memberUpdated', id: sessionId, ready: rec.ready });
        break;
      case 'setAvatar': {
        if (this.status !== 'lobby') return fail('wrongPhase', 'the game has already started');
        const { avatar } = msg.payload;
        if (avatar === rec.avatar) break;
        if (this.members.some((m) => m.avatar === avatar))
          return fail('avatarTaken', 'someone else is wearing that face');
        rec.avatar = avatar;
        this.emit({ e: 'memberUpdated', id: sessionId, avatar });
        break;
      }
      case 'setConfig': {
        if (sessionId !== this.hostId) return fail('notHost', 'only the host can change settings');
        if (this.status !== 'lobby') return fail('wrongPhase', 'the game has already started');
        const bad = this.checkConfig(msg.payload.config, Math.max(3, this.members.length));
        if (bad) return fail(bad.code, bad.message);
        this.config = msg.payload.config;
        this.emit({ e: 'configChanged', config: this.config });
        break;
      }
      case 'kick': {
        if (sessionId !== this.hostId) return fail('notHost', 'only the host can kick');
        const target = this.rec(msg.payload.playerId);
        if (!target || target.id === sessionId) return fail('notInRoom', 'no such player');
        const conn = target.conn;
        if (this.status === 'lobby') this.removeMember(target.id);
        else if (target.bot) return fail('notInRoom', 'that seat is already a bot');
        else {
          // The seat stays (it is part of the game); a bot takes it over from now on.
          target.kicked = true;
          target.away = false;
          target.conn = null;
          target.bot = 'medium';
          this.deps.onMemberRemoved(target.id);
          this.emit({
            e: 'memberUpdated',
            id: target.id,
            connected: true,
            away: false,
            bot: 'medium',
          });
        }
        conn?.close();
        break;
      }
      case 'addBot': {
        if (sessionId !== this.hostId) return fail('notHost', 'only the host can add bots');
        if (this.status !== 'lobby') return fail('wrongPhase', 'the game has already started');
        if (this.members.length >= MAX_ROOM_MEMBERS) return fail('roomFull', 'the room is full');
        const bot = this.newRec(
          `${BOT_PREFIX}${msg.payload.level}:${randomBytes(4).toString('hex')}`,
          this.botName(),
          null,
        );
        bot.bot = msg.payload.level;
        bot.ready = true;
        this.members.push(bot);
        this.emit({ e: 'memberJoined', member: this.memberOf(bot) });
        break;
      }
      case 'start':
        await this.startGame(rec, fail);
        break;
      case 'bid':
        await this.act(rec, { t: 'bid', seat: rec.seat as number, n: msg.payload.n, now: 0 }, fail);
        break;
      case 'cannon':
        await this.act(
          rec,
          { t: 'cannon', seat: rec.seat as number, load: msg.payload.load, now: 0 },
          fail,
        );
        break;
      case 'wager':
        await this.act(
          rec,
          { t: 'wager', seat: rec.seat as number, amount: msg.payload.amount, now: 0 },
          fail,
        );
        break;
      case 'play': {
        const { card, as } = msg.payload;
        const action: Action = as
          ? { t: 'play', seat: rec.seat as number, card, as, now: 0 }
          : { t: 'play', seat: rec.seat as number, card, now: 0 };
        await this.act(rec, action, fail);
        break;
      }
      case 'ability':
        await this.act(
          rec,
          { t: 'ability', seat: rec.seat as number, payload: msg.payload.payload, now: 0 },
          fail,
        );
        break;
      case 'choose':
        await this.act(
          rec,
          { t: 'choose', seat: rec.seat as number, payload: msg.payload.payload, now: 0 },
          fail,
        );
        break;
      case 'createRoom':
      case 'joinRoom':
      case 'ping':
        return; // handled by the server layer
    }
    await this.settle();
  }

  private botName(): string {
    const taken = new Set(this.members.map((m) => m.name));
    const free = BOT_NAMES.find((n) => !taken.has(n));
    return free ?? `Bot ${this.members.filter((m) => m.bot).length + 1}`;
  }

  private checkConfig(c: RoomConfig, players: number): RuleError | null {
    return validateConfig(this.toGameConfig(c, players), players);
  }

  private toGameConfig(c: RoomConfig, players: number): GameConfig {
    const { handSizes, ...rest } = c;
    delete rest.botChatter; // chat only: not part of the game's rules
    return { ...rest, handSizes: handSizes ?? defaultHandSizes(players) };
  }

  private async startGame(rec: MemberRec, fail: (c: ErrorCode, m: string) => void): Promise<void> {
    if (rec.id !== this.hostId) return fail('notHost', 'only the host can start the game');
    if (this.status !== 'lobby') return fail('wrongPhase', 'the game has already started');
    const n = this.members.length;
    if (n < 3) return fail('notEnoughPlayers', 'at least 3 players are needed');
    // The host starting counts as the host being ready; bots are always ready.
    if (this.members.some((m) => m.id !== rec.id && !m.ready))
      return fail('notReady', 'everyone must be ready before the game starts');
    const seats: Seat[] = this.members.map((m) => ({ id: m.id, name: m.name }));
    const config = this.toGameConfig(this.config, n);
    const seed = this.deps.newSeed();
    const created = createGame(config, seats, seed);
    if (isError(created)) return fail(created.code, created.message);
    this.members.forEach((m, i) => (m.seat = i));
    this.game = created;
    this.status = 'playing';
    this.gameId = randomUUID();
    this.brains.clear();
    this.actionSeq = 0;
    this.actionLog = [];
    this.deps.metrics.inc('gamesStarted');
    this.log.info({ gameId: this.gameId, players: n }, 'game started');
    await this.deps.persist?.gameStarted({
      gameId: this.gameId,
      roomCode: this.code,
      hostId: this.hostId,
      roomConfig: this.config,
      config,
      seed,
      // The faces are stored with the seats so that they survive a restart.
      seats: this.members.map((m): StoredSeat => ({ id: m.id, name: m.name, avatar: m.avatar })),
      at: this.deps.now(),
    });
    await this.apply({ t: 'start', now: this.deps.now() });
  }

  private async act(
    rec: MemberRec,
    action: Action,
    fail: (c: ErrorCode, m: string) => void,
  ): Promise<void> {
    if (!this.game) return fail('wrongPhase', 'the game has not started');
    if (rec.seat === null) return fail('notSeated', 'you have no seat in this game');
    if (rec.kicked) return fail('kicked', 'you were removed from this game');
    if (this.held) return fail('wrongPhase', 'the game is paused');
    if (this.holdLeft() > 0) return fail('wrongPhase', 'the trick is still on the table');
    await this.markPresent(rec);
    const err = await this.apply({ ...action, now: this.deps.now() } as Action);
    if (err) fail(err.code, err.message);
  }

  /** A move proves the player is here: clear timeouts and the away mark. */
  private async markPresent(rec: MemberRec): Promise<void> {
    rec.timeouts = 0;
    if (rec.away && !rec.kicked) {
      rec.away = false;
      this.emit({ e: 'memberUpdated', id: rec.id, away: false });
    }
    await this.updatePause();
  }

  /** Reduce, persist, then broadcast. Returns the rule error, if any. */
  private async apply(action: Action): Promise<RuleError | null> {
    const game = this.game as GameState;
    const at = action.now;
    // The turn clock a finished trick starts only runs once the table is clear. Shifting the
    // action's own time keeps a replay of the log identical.
    // A trick can end with a choice or with a card the Siren picked, not only with the last play,
    // so the engine says whether it did.
    let r: ReduceResult = reduce(game, action);
    if (!('error' in r) && this.deps.limits.trickHoldMs > 0 && endsTrick(r.events)) {
      action = { ...action, now: at + this.deps.limits.trickHoldMs };
      r = reduce(game, action);
    }
    if ('error' in r) {
      this.deps.metrics.inc('actionsRejected');
      this.log.debug({ seq: this.seq, action: action.t, code: r.error.code }, 'action rejected');
      return r.error;
    }
    this.game = r.state;
    if (endsTrick(r.events)) this.holdUntil = this.deps.now() + this.deps.limits.trickHoldMs;
    else if (action.t === 'start' || action.t === 'advance') this.holdUntil = 0;
    this.actionSeq++;
    if (this.deps.archive) this.actionLog.push(action);
    this.deps.metrics.inc('actionsApplied');
    if (this.gameId) await this.deps.persist?.action(this.gameId, this.actionSeq, action, at);
    for (const e of r.events) this.emit(...wire(e));
    this.banter(r.events);
    if (this.gameId && r.state.phase.t === 'roundEnd') {
      await this.deps.persist?.snapshot(this.gameId, this.actionSeq, r.state);
    }
    if (r.state.phase.t === 'gameOver') await this.finish(r.state);
    return null;
  }

  private async finish(state: GameState): Promise<void> {
    this.status = 'finished';
    this.finishedAt = this.deps.now();
    this.deps.metrics.inc('gamesFinished');
    this.log.info({ gameId: this.gameId, seq: this.seq, scores: state.scores }, 'game finished');
    const rk = ranks(state.scores);
    if (this.gameId) {
      await this.deps.persist?.finished(
        this.gameId,
        this.code,
        'finished',
        state.seats.map((s, seat) => ({
          seat,
          name: s.name,
          score: state.scores[seat] as number,
          rank: rk[seat] as number,
        })),
        this.finishedAt,
      );
      this.deps.archive?.add(
        this.gameId,
        toReplay(state.config, state.seats, state.seed, this.actionLog),
      );
      this.replayId = this.gameId;
      this.emit({ e: 'replayReady', id: this.gameId });
    }
  }

  // ---- chat -------------------------------------------------------------------------------

  /** Send a chat line from a member to everyone who has not muted them. */
  private say(from: MemberRec, text: string): void {
    const ev: WireEvent = {
      e: 'chat',
      from: from.id,
      name: from.name,
      avatar: from.avatar,
      text,
      at: this.deps.now(),
    };
    this.emit(ev, { render: (m) => (this.muted.get(m.id)?.has(from.id) ? NOOP : ev) });
  }

  /** If the host asked for it, let a bot comment on what just happened: one line at most. */
  private banter(events: GameEvent[]): void {
    const game = this.game;
    if (!this.config.botChatter || !game) return;
    // A kicked player's seat is played by a bot but keeps their name, so it stays quiet.
    const speakers = this.members.flatMap((m) =>
      m.bot && !m.kicked && m.seat !== null ? [m.seat] : [],
    );
    const names = game.seats.map((s) => s.name);
    const now = this.deps.now();
    // Later events are the bigger news (a round's score beats its last trick).
    for (const e of [...events].reverse()) {
      if (e.e !== 'gameOver' && now - this.lastTaunt < this.deps.limits.botChatGapMs) continue;
      const taunt = trashTalk(e, speakers, names, this.rand);
      const rec = taunt && this.seatRec(taunt.seat);
      if (!taunt || !rec) continue;
      this.lastTaunt = now;
      this.say(rec, taunt.text);
      return;
    }
  }

  // ---- timers, away and pause -------------------------------------------------------------

  /** Seats the game is currently waiting for. */
  private pendingSeats(): number[] {
    const g = this.game;
    if (!g) return [];
    const p = g.phase;
    switch (p.t) {
      case 'bidding':
        return g.bids.flatMap((b, i) => (b === null ? [i] : []));
      case 'playing':
        return [p.turn];
      case 'ability':
      case 'wager':
      case 'bidAdjust':
      case 'choice':
      case 'look':
        return [p.actor];
      case 'swap':
        return [p.actor, p.target].filter((seat) => g.picks?.[seat] == null);
      case 'cannon':
        return g.seats.map((_, i) => i);
      default:
        return [];
    }
  }

  private seatRec(seat: number): MemberRec | undefined {
    return this.members.find((m) => m.seat === seat);
  }

  /** Stop or restart a running game on request. Only single player offers this. */
  async hold(on: boolean): Promise<void> {
    if (on && this.status !== 'playing') return;
    this.held = on;
    await this.settle();
  }

  /** Pause when held or no human is present, otherwise resume with fresh clocks. */
  private async updatePause(): Promise<void> {
    if (this.status !== 'playing' || !this.game || this.closed) return;
    const present = this.members.some((m) => m.seat !== null && m.conn && !m.away && !m.kicked);
    const stop = this.held || !present;
    if (stop && !this.paused) {
      this.paused = true;
      this.clearTimer();
      this.emit({ e: 'pausedChanged', paused: true });
      this.log.info({ seq: this.seq }, 'game paused');
      // A player who paused is coming back, however long it takes.
      if (this.held) return;
      this.abandonTimer = setTimeout(() => {
        void this.enqueue(() => (this.paused ? this.abandon() : undefined));
      }, this.deps.limits.pauseAbandonMs);
      this.abandonTimer.unref?.();
    } else if (!stop && this.paused) {
      this.paused = false;
      if (this.abandonTimer) clearTimeout(this.abandonTimer);
      this.abandonTimer = null;
      this.emit({ e: 'pausedChanged', paused: false });
      this.log.info({ seq: this.seq }, 'game resumed');
      await this.apply({ t: 'resume', now: this.deps.now() });
    }
  }

  /** How much longer the finished trick stays on the table. */
  private holdLeft(): number {
    return Math.max(0, this.holdUntil - this.deps.now());
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.timerKey = '';
  }

  /** Arm the one timer a room may have: the current deadline, or the next-round delay. */
  private armTimer(): void {
    const game = this.game;
    if (this.closed || this.paused || !game || this.status !== 'playing') return this.clearTimer();
    const p = game.phase;
    const turnId = game.turnId;
    let delay: number;
    let job: () => Promise<void>;
    let key: string;
    if (p.t === 'roundEnd') {
      delay = this.deps.roundEndMs;
      key = `${turnId}:advance`;
      job = async () => {
        await this.apply({ t: 'advance', now: this.deps.now() });
      };
    } else if ('deadline' in p) {
      const pending = this.pendingSeats();
      const instant =
        pending.length > 0 &&
        pending.every((s) => {
          const m = this.seatRec(s);
          return !m?.bot && (m?.away || m?.kicked);
        });
      delay = instant
        ? this.holdLeft() + this.deps.limits.awayMoveMs
        : Math.max(0, p.deadline - this.deps.now());
      key = `${turnId}:${instant ? 'away' : 'deadline'}`;
      job = () => this.fireTimeout(turnId);
    } else return this.clearTimer();

    if (this.timer && this.timerKey === key) return; // already armed for this exact situation
    this.clearTimer();
    this.timerKey = key;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.enqueue(async () => {
        // The state may have moved on while the timer was pending; stale timers do nothing.
        if (this.closed || this.paused || !this.game || this.game.turnId !== turnId) return;
        await job();
        await this.settle();
      });
    }, delay);
    this.timer.unref?.();
  }

  private async fireTimeout(turnId: number): Promise<void> {
    const pending = this.pendingSeats();
    const err = await this.autoPlay(turnId);
    if (err) return;
    for (const seat of pending) {
      const rec = this.seatRec(seat);
      if (!rec || rec.bot || rec.away || rec.kicked) continue;
      rec.timeouts++;
      if (rec.timeouts >= this.deps.limits.awayAfter) {
        rec.away = true;
        this.log.info({ seq: this.seq, seat }, 'seat marked away');
        this.emit({ e: 'memberUpdated', id: rec.id, away: true });
      }
    }
  }

  /**
   * A deadline passed: move for every seat the game is waiting on, using the Medium bot.
   * If that makes no progress, the engine's own fallback (bid 0, lowest card) takes over. The
   * choices of the Cursed Seas cards are left to it from the start: they are made at random.
   */
  private async autoPlay(turnId: number): Promise<RuleError | null> {
    const atRandom = ['choice', 'look', 'swap'].includes(this.game?.phase.t ?? '');
    for (const seat of atRandom ? [] : this.pendingSeats()) {
      const game = this.game;
      if (!game || game.turnId !== turnId) break;
      if (!this.pendingSeats().includes(seat)) continue;
      const move = createBot('medium').move(viewFor(game, seat), this.rand);
      if (move) await this.apply(toAction(move, seat, this.deps.now()));
    }
    if (this.game && this.game.turnId === turnId) {
      return this.apply({ t: 'timeout', turnId, now: this.deps.now() });
    }
    return null;
  }

  private rand: Rng = () => (this.deps.botRng ?? Math.random)();

  /** Each bot seat keeps one bot for the game, so it remembers what it has been shown. */
  private brains = new Map<string, Bot>();
  private brain(rec: MemberRec, level: BotLevel): Bot {
    const key = `${this.gameId}:${rec.id}:${level}`;
    let bot = this.brains.get(key);
    if (!bot) {
      bot = createBot(level);
      this.brains.set(key, bot);
    }
    return bot;
  }

  private clearBotTimer(): void {
    if (this.botTimer) clearTimeout(this.botTimer);
    this.botTimer = null;
    this.botKey = '';
  }

  /** Schedule the moves of bot seats the game is waiting on, after a short human-like pause. */
  private armBots(): void {
    const game = this.game;
    if (this.closed || this.paused || !game || this.status !== 'playing')
      return this.clearBotTimer();
    const seats = this.pendingSeats().filter((s) => this.seatRec(s)?.bot);
    if (seats.length === 0) return this.clearBotTimer();
    const key = `${game.turnId}:${seats.join(',')}`;
    if (this.botKey === key) return; // already scheduled, or already tried for this situation
    this.clearBotTimer();
    this.botKey = key;
    const turnId = game.turnId;
    const delay = this.holdLeft() + this.deps.limits.botMoveMs * (0.6 + 0.8 * this.rand());
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      void this.enqueue(async () => {
        if (this.closed || this.paused || !this.game || this.game.turnId !== turnId) return;
        await this.runBots(turnId);
        await this.settle();
      });
    }, delay);
    this.botTimer.unref?.();
  }

  private async runBots(turnId: number): Promise<void> {
    for (const seat of this.pendingSeats()) {
      const rec = this.seatRec(seat);
      const game = this.game;
      if (!rec?.bot || !game || game.turnId !== turnId) continue;
      if (!this.pendingSeats().includes(seat)) continue;
      const move = this.brain(rec, rec.bot).move(viewFor(game, seat), this.rand);
      if (!move) continue;
      const err = await this.apply(toAction(move, seat, this.deps.now()));
      if (err) {
        // A bot must never stall the table: log it and let the deadline fallback handle the seat.
        this.log.error({ seq: this.seq, seat, code: err.code }, 'bot move rejected');
      }
      // A Hard bot thinks for up to a few hundred milliseconds: let other rooms run in between.
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  }

  /** After anything changed: re-evaluate pause and timers. */
  private async settle(): Promise<void> {
    await this.updatePause();
    this.armTimer();
    this.armBots();
  }

  /** Re-arm timers after a restart (the state was rebuilt from the database). */
  async restoreGame(opts: {
    gameId: string;
    state: GameState;
    actionSeq: number;
    members: StoredSeat[];
    hostId: string;
  }): Promise<void> {
    this.gameId = opts.gameId;
    this.brains.clear();
    this.game = opts.state;
    this.actionSeq = opts.actionSeq;
    this.status = opts.state.phase.t === 'gameOver' ? 'finished' : 'playing';
    this.members = [];
    // One at a time: a seat with no stored face needs to know which ones are taken.
    opts.members.forEach((s, i) => {
      const rec = { ...this.newRec(s.id, s.name, null, s.avatar), seat: i };
      const level = s.id.startsWith(BOT_PREFIX) ? storedBotLevel(s.id.split(':')[1]) : null;
      if (level) rec.bot = level;
      this.members.push(rec);
    });
    this.hostId = this.rec(opts.hostId) ? opts.hostId : (this.members[0]?.id ?? opts.hostId);
    await this.settle();
  }

  // ---- fan-out ----------------------------------------------------------------------------

  /** Send one event (one sequence number) to every connected member. */
  private emit(e: WireEvent, opts: EmitOptions = {}, source?: GameEvent): void {
    const seq = ++this.seq;
    for (const m of this.members) {
      if (!m.conn || m.id === opts.skip) continue;
      let out: WireEvent = e;
      if (opts.only !== undefined && m.id !== opts.only) out = NOOP;
      else if (source?.e === 'handDealt') {
        const own = m.seat === source.seat;
        out = own
          ? { e: 'handDealt', seat: source.seat, count: source.cards.length, cards: source.cards }
          : { e: 'handDealt', seat: source.seat, count: source.cards.length };
      } else if (source?.to !== undefined && m.seat !== source.to) {
        out = NOOP; // private to one seat (Bendt's draw, Juanita's look)
      } else if (opts.render) out = opts.render(m);
      m.conn.send(eventMsg(seq, out));
    }
  }

  // ---- views ------------------------------------------------------------------------------

  private touch(): void {
    this.lastActivity = this.deps.now();
  }

  private rec(id: string): MemberRec | undefined {
    return this.members.find((m) => m.id === id);
  }

  private memberOf(m: MemberRec): Member {
    return {
      id: m.id,
      name: m.name,
      avatar: m.avatar,
      ready: m.ready,
      connected: m.conn !== null || m.bot !== null,
      away: m.away,
      seat: m.seat,
      ...(m.bot && { bot: m.bot }),
    };
  }

  snapshot(rec: MemberRec): RoomView {
    return {
      code: this.code,
      hostId: this.hostId,
      status: this.status,
      members: this.members.map((m) => this.memberOf(m)),
      config: this.config,
      paused: this.paused,
      ...(this.replayId && { replayId: this.replayId }),
      game: this.game ? viewFor(this.game, rec.seat ?? 'spectator') : null,
      you: { id: rec.id, seat: rec.seat, muted: [...(this.muted.get(rec.id) ?? [])] },
    };
  }
}

/** Whether these events finish a trick, which then stays on the table for a moment. */
const endsTrick = (events: readonly GameEvent[]): boolean => events.some((e) => e.e === 'trickWon');

/** Engine event → wire event plus the source event (hands are rewritten per recipient). */
function wire(e: GameEvent): [WireEvent, EmitOptions, GameEvent] {
  if (e.e === 'handDealt') return [{ e: 'handDealt', seat: e.seat, count: e.cards.length }, {}, e];
  return [e as Exclude<GameEvent, { e: 'handDealt' }>, {}, e];
}

export const newSeed = (): string => randomBytes(16).toString('hex');
