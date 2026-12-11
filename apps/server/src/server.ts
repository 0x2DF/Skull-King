import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import Fastify, { type FastifyInstance } from 'fastify';
import { WebSocketServer, WebSocket } from 'ws';
import {
  errorMsg,
  parseClientMessage,
  pongMsg,
  snapshotMsg,
  type ClientMessage,
  type ErrorCode,
  type ServerMessage,
} from '@skull-king/protocol';
import type { GameStore } from './db/store.ts';
import { Metrics } from './metrics.ts';
import { QueuedPersistence, WriteQueue, silentLog, type Log } from './persistence.ts';
import { TokenBucket } from './ratelimit.ts';
import { RoomRegistry } from './registry.ts';
import { ReplayArchive } from './replays.ts';
import { defaultRoomConfig, MAX_ROOM_MEMBERS, type Connection, type RoomLimits } from './room.ts';
import { SessionStore } from './sessions.ts';
import { isLoopback, lanAddresses } from './lan.ts';
import { lanPage } from './lan-page.ts';
import { serveWebApp } from './static.ts';

export const SESSION_COOKIE = 'sk_session';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ServerOptions {
  /** Exact origins allowed to open a WebSocket. Default: same host as the request. */
  allowedOrigins?: string[];
  /** Set the Secure cookie flag. Turn off only for plain-http local development. */
  secureCookies?: boolean;
  roundEndMs?: number;
  now?: () => number;
  /** Largest accepted frame, in bytes. */
  maxPayload?: number;
  /** A socket whose outbound buffer grows past this is dropped and must resync on reconnect. */
  maxBufferedBytes?: number;
  /** Database access. Without it everything lives in memory only. */
  store?: GameStore;
  log?: Log;
  /** Per-socket burst size and refill rate (messages per second). */
  rateLimit?: { burst: number; perSecond: number };
  limits?: Partial<RoomLimits>;
  /** How often idle lobbies and finished games are swept. 0 disables the interval. */
  sweepMs?: number;
  /** If set, /metrics requires `Authorization: Bearer <token>`. */
  metricsToken?: string;
  /** Delay between retries of failed database writes (tests make it tiny). */
  retryDelay?: (ms: number) => Promise<void>;
  /** Serve the built web app from this directory (`apps/web/dist`), so one port does everything. */
  webRoot?: string;
  /** This machine's LAN addresses, for `/api/lan-info` (tests pass a fixed list). */
  lanAddresses?: () => string[];
  /** Serve the host's "how to join" page at `/lan` (QR code and steps), on loopback only. */
  lanPage?: { serviceName?: string };
}

export interface SkullKingServer {
  app: FastifyInstance;
  sessions: SessionStore;
  registry: RoomRegistry;
  metrics: Metrics;
  queue: WriteQueue;
  /** Load sessions and unfinished games from the store. Call once before listening. */
  init(): Promise<void>;
  listen(port: number, host?: string): Promise<number>;
  /** Stop accepting new rooms; resolves when no game is in progress. */
  drain(): Promise<void>;
  close(): Promise<void>;
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

export function buildServer(opts: ServerOptions = {}): SkullKingServer {
  const now = opts.now ?? Date.now;
  const secure = opts.secureCookies ?? true;
  const maxBuffered = opts.maxBufferedBytes ?? 1_000_000;
  const log = opts.log ?? silentLog;
  const limit = opts.rateLimit ?? { burst: 30, perSecond: 15 };
  const metrics = new Metrics(now);
  const queue = new WriteQueue({
    log,
    metrics,
    ...(opts.retryDelay && { delay: opts.retryDelay }),
  });
  const store = opts.store;
  const persistence = store ? new QueuedPersistence(store, queue) : null;

  const archive = store ? undefined : new ReplayArchive();

  const app = Fastify({ logger: false });
  const sessions = new SessionStore({
    now,
    ...(store && {
      backend: {
        save: (row) => void queue.submit('sessions', 'session', () => store.saveSession(row)),
      },
    }),
  });
  const registry = new RoomRegistry({
    now,
    metrics,
    log,
    persist: persistence,
    ...(archive && { archive }),
    ...(opts.roundEndMs !== undefined && { roundEndMs: opts.roundEndMs }),
    ...(opts.limits && { limits: opts.limits }),
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: opts.maxPayload ?? 16 * 1024 });
  /** At most one live socket per session: a second tab replaces the first. */
  const live = new Map<string, Connection>();
  let sweepTimer: ReturnType<typeof setInterval> | undefined;

  metrics.gauges.rooms = () => registry.size;
  metrics.gauges.sockets = () => live.size;
  metrics.gauges.active_games = () => registry.activeGames;
  metrics.gauges.queued_db_writes = () => queue.pending;
  metrics.gauges.draining = () => (registry.draining ? 1 : 0);

  const cookie = (token: string) =>
    `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 24 * 3600}${secure ? '; Secure' : ''}`;

  app.post('/api/session', async (req, reply) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    const issued = sessions.rotate(token) ?? sessions.create();
    void reply.header('set-cookie', cookie(issued.token));
    return { playerId: issued.session.id };
  });

  // Anyone holding the link may watch a finished game; the id is a random UUID.
  app.get<{ Params: { id: string } }>('/api/replays/:id', async (req, reply) => {
    const { id } = req.params;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'not found' });
    const replay = store ? await store.loadReplay(id) : (archive?.get(id) ?? null);
    return replay ?? reply.code(404).send({ error: 'not found' });
  });

  // The PC's own network addresses, so a host browsing on localhost can share a link others can
  // open. Only answered on loopback: other devices already know the address they used.
  app.get('/api/lan-info', async (req, reply) => {
    if (!isLoopback(req.socket.remoteAddress)) return reply.code(404).send({ error: 'not found' });
    return { addresses: (opts.lanAddresses ?? lanAddresses)() };
  });

  if (opts.lanPage) {
    const { serviceName } = opts.lanPage;
    app.get('/lan', async (req, reply) => {
      if (!isLoopback(req.socket.remoteAddress))
        return reply.code(404).send({ error: 'not found' });
      // Players use the same port this page was opened on.
      const port = new URL(`http://${req.headers.host ?? 'x'}`).port;
      const urls = (opts.lanAddresses ?? lanAddresses)().map(
        (ip) => `http://${ip}${port ? `:${port}` : ''}/`,
      );
      return reply
        .type('text/html; charset=utf-8')
        .header('cache-control', 'no-store')
        .send(lanPage({ urls, ...(serviceName && { serviceName }) }));
    });
  }

  if (opts.webRoot) serveWebApp(app, opts.webRoot);

  app.get('/healthz', async () => ({
    ok: true,
    rooms: registry.size,
    sockets: live.size,
    activeGames: registry.activeGames,
    draining: registry.draining,
  }));

  app.get('/metrics', async (req, reply) => {
    if (opts.metricsToken && req.headers.authorization !== `Bearer ${opts.metricsToken}`) {
      return reply.code(401).send('unauthorized');
    }
    return reply.type('text/plain; version=0.0.4').send(metrics.render());
  });

  const originAllowed = (req: IncomingMessage): boolean => {
    const origin = req.headers.origin;
    if (!origin) return true; // browsers always send one; non-browser clients can't be CSRF'd
    if (opts.allowedOrigins) return opts.allowedOrigins.includes(origin);
    try {
      return new URL(origin).host === req.headers.host;
    } catch {
      return false;
    }
  };

  const reject = (socket: Duplex, status: string) => {
    socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    socket.destroy();
  };

  app.server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (new URL(req.url ?? '/', 'http://x').pathname !== '/ws')
      return reject(socket, '404 Not Found');
    if (!originAllowed(req)) return reject(socket, '403 Forbidden');
    const session = sessions.authenticate(parseCookies(req.headers.cookie)[SESSION_COOKIE]);
    if (!session) return reject(socket, '401 Unauthorized');
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, session.id));
  });

  function onConnection(ws: WebSocket, sessionId: string): void {
    const conn: Connection = {
      send(msg: ServerMessage) {
        if (ws.readyState !== WebSocket.OPEN) return;
        if (ws.bufferedAmount > maxBuffered) return ws.terminate(); // slow client: drop, resync later
        ws.send(JSON.stringify(msg));
      },
      close() {
        ws.close(4000, 'replaced');
      },
    };
    live.get(sessionId)?.close();
    live.set(sessionId, conn);

    // A session that already has a room gets its seat back with a fresh snapshot.
    const room = registry.roomOf(sessionId);
    if (room) void room.enqueue(() => room.attach(sessionId, conn));
    else conn.send(snapshotMsg(0, null)); // tells a reconnecting client it has no room

    const bucket = new TokenBucket(limit.burst, limit.perSecond, now);
    let violations = 0;
    ws.on('message', (data, isBinary) => {
      if (!bucket.take()) {
        metrics.inc('rateLimited');
        if (++violations > 20) return ws.close(4008, 'rate limit'); // persistent flooding
        return conn.send(errorMsg('rateLimited', 'slow down'));
      }
      const msg = isBinary ? null : parseClientMessage(data.toString());
      if (!msg) {
        // Invalid messages cost extra so garbage floods hit the limit sooner.
        bucket.take(4);
        metrics.inc('messagesRejected');
        return conn.send(errorMsg('badMessage', 'invalid message'));
      }
      void dispatch(sessionId, conn, msg);
    });
    ws.on('close', () => {
      if (live.get(sessionId) === conn) live.delete(sessionId);
      const r = registry.roomOf(sessionId);
      if (r) void r.enqueue(() => r.detach(sessionId, conn));
    });
    ws.on('error', () => ws.terminate());
  }

  async function dispatch(sessionId: string, conn: Connection, msg: ClientMessage): Promise<void> {
    const err = (code: ErrorCode, message: string) => conn.send(errorMsg(code, message));
    switch (msg.type) {
      case 'ping':
        return conn.send(pongMsg(now(), msg.payload.clientTime));
      case 'createRoom': {
        if (registry.draining)
          return err('serverBusy', 'the server is restarting; try again shortly');
        if (registry.roomOf(sessionId))
          return err('alreadyInRoom', 'leave your current room first');
        const room = registry.create(sessionId, msg.payload.config ?? defaultRoomConfig());
        registry.assign(sessionId, room.code);
        return void (await room.enqueue(() => room.join(sessionId, msg.payload.name, conn)));
      }
      case 'joinRoom': {
        const current = registry.roomOf(sessionId);
        const target = registry.get(msg.payload.code);
        if (!target) return err('roomNotFound', 'no room with that code');
        if (current && current !== target)
          return err('alreadyInRoom', 'leave your current room first');
        const code = await target.enqueue(() => {
          if (target.isClosed) return 'roomNotFound' as const;
          return target.join(sessionId, msg.payload.name, conn);
        });
        if (code) {
          return err(
            code,
            code === 'roomFull'
              ? `rooms hold at most ${MAX_ROOM_MEMBERS} players`
              : 'cannot join that room',
          );
        }
        registry.assign(sessionId, target.code);
        return;
      }
      default: {
        const room = registry.roomOf(sessionId);
        if (!room) return err('notInRoom', 'join or create a room first');
        await room.enqueue(() => room.handle(sessionId, msg));
      }
    }
  }

  return {
    app,
    sessions,
    registry,
    metrics,
    queue,
    async init() {
      if (store) {
        const rows = await store.loadSessions();
        sessions.restore(rows);
        for (const u of await store.loadUnfinished()) {
          const room = await registry.restore(u);
          if (room) log.info({ roomId: room.code, gameId: u.game.id }, 'recovered game');
        }
        log.info({ sessions: rows.length, games: registry.size }, 'state recovered');
      }
      const every = opts.sweepMs ?? 60_000;
      if (every > 0) {
        sweepTimer = setInterval(() => {
          sessions.sweep();
          void registry.sweep();
        }, every);
        sweepTimer.unref?.();
      }
    },
    async listen(port, host = '127.0.0.1') {
      await app.listen({ port, host });
      const addr = app.server.address();
      return typeof addr === 'object' && addr ? addr.port : port;
    },
    async drain() {
      registry.draining = true;
      log.info({ activeGames: registry.activeGames }, 'draining');
      while (registry.activeGames > 0) await new Promise((r) => setTimeout(r, 500));
    },
    async close() {
      clearInterval(sweepTimer);
      // Rooms are disposed, not closed: running games stay resumable from the database.
      for (const room of registry.all()) room.dispose();
      for (const c of live.values()) c.close();
      wss.close();
      await app.close();
      await queue.idle();
    },
  };
}
