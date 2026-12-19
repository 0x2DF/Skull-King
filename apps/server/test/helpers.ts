import { legalPlays } from '@skull-king/engine';
import type { ClientMessage, RoomConfig, ServerMessage } from '@skull-king/protocol';
import { Metrics } from '../src/metrics.ts';
import type { ReplayArchive } from '../src/replays.ts';
import { silentLog, type GamePersistence } from '../src/persistence.ts';
import {
  DEFAULT_LIMITS,
  Room,
  type Connection,
  type RoomDeps,
  type RoomLimits,
} from '../src/room.ts';

export class FakeConn implements Connection {
  msgs: ServerMessage[] = [];
  closed = false;
  send(m: ServerMessage) {
    this.msgs.push(m);
  }
  close() {
    this.closed = true;
  }
  events(name: string) {
    return this.msgs.filter((m) => m.type === 'event' && m.payload.e === name);
  }
  get errors() {
    return this.msgs.flatMap((m) => (m.type === 'error' ? [m.payload.code] : []));
  }
}

export const msg = <T extends ClientMessage['type']>(
  type: T,
  payload: Extract<ClientMessage, { type: T }>['payload'] = {} as never,
): ClientMessage => ({ v: 1, type, payload }) as ClientMessage;

export const fast = (over: Partial<RoomConfig> = {}): RoomConfig => ({
  scoring: 'classic',
  cards: { tigress: false, loot: false, kraken: false, whale: false },
  pirateAbilities: false,
  cannon: false,
  handSizes: [1, 2],
  timeouts: { bidMs: 60, playMs: 60, abilityMs: 60 },
  ...over,
});

export interface Harness {
  room: Room;
  conns: Record<string, FakeConn>;
  ids: string[];
  removed: string[];
  closed: () => boolean;
  clock: { t: number };
  metrics: Metrics;
}

export function makeRoom(
  opts: {
    n?: number;
    config?: RoomConfig;
    limits?: Partial<RoomLimits>;
    persist?: GamePersistence | null;
    archive?: ReplayArchive;
    roundEndMs?: number;
    code?: string;
  } = {},
): Harness {
  const n = opts.n ?? 3;
  const clock = { t: 1_000_000 };
  let closed = false;
  const removed: string[] = [];
  const metrics = new Metrics(() => clock.t);
  const deps: RoomDeps = {
    now: () => clock.t,
    roundEndMs: opts.roundEndMs ?? 5,
    newSeed: () => 'fixed-seed',
    onMemberRemoved: (id) => void removed.push(id),
    onClosed: () => void (closed = true),
    persist: opts.persist ?? null,
    ...(opts.archive && { archive: opts.archive }),
    log: silentLog,
    metrics,
    limits: { ...DEFAULT_LIMITS, awayMoveMs: 10, trickHoldMs: 0, ...opts.limits },
  };
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  const room = new Room(opts.code ?? 'ABCDE', 'p0', opts.config ?? fast(), deps);
  return { room, conns: {}, ids, removed, closed: () => closed, clock, metrics };
}

export async function joinAll(h: Harness): Promise<void> {
  for (const id of h.ids) {
    const c = new FakeConn();
    h.conns[id] = c;
    await h.room.enqueue(() => h.room.join(id, id.toUpperCase(), c));
  }
}

export async function readyAll(h: Harness): Promise<void> {
  for (const id of h.ids)
    await h.room.enqueue(() => h.room.handle(id, msg('ready', { ready: true })));
}

export async function startGame(h: Harness): Promise<void> {
  await joinAll(h);
  await readyAll(h);
  await h.room.enqueue(() => h.room.handle('p0', msg('start')));
}

export const send = (h: Harness, id: string, m: ClientMessage) =>
  h.room.enqueue(() => h.room.handle(id, m));

export async function until(fn: () => unknown, ms = 3000, label = 'condition'): Promise<void> {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > ms) throw new Error(`timed out waiting for ${label}`);
    await new Promise((r) => setTimeout(r, 4));
  }
}

/** Plays (bid 0, first legal card) for the given sessions whenever they are up. Returns stop(). */
export function drive(h: Harness, ids: string[]): () => void {
  const timer = setInterval(() => {
    const g = h.room.game;
    if (!g) return;
    for (const id of ids) {
      const seat = g.seats.findIndex((s) => s.id === id);
      if (g.phase.t === 'bidding' && g.bids[seat] === null) void send(h, id, msg('bid', { n: 0 }));
      else if (g.phase.t === 'playing' && g.phase.turn === seat) {
        const card = legalPlays(g, seat)[0];
        if (card !== undefined) void send(h, id, msg('play', { card }));
      }
    }
  }, 3);
  return () => clearInterval(timer);
}
