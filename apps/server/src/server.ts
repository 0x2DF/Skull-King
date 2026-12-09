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
import { RoomRegistry } from './registry.ts';
import { defaultRoomConfig, MAX_ROOM_MEMBERS, type Connection } from './room.ts';
import { SessionStore } from './sessions.ts';

export const SESSION_COOKIE = 'sk_session';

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
}

export interface SkullKingServer {
  app: FastifyInstance;
  sessions: SessionStore;
  registry: RoomRegistry;
  listen(port: number, host?: string): Promise<number>;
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
  const app = Fastify({ logger: false });
  const sessions = new SessionStore({ now });
  const registry = new RoomRegistry({
    now,
    ...(opts.roundEndMs !== undefined && { roundEndMs: opts.roundEndMs }),
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: opts.maxPayload ?? 16 * 1024 });
  /** At most one live socket per session: a second tab replaces the first. */
  const live = new Map<string, Connection>();

  const cookie = (token: string) =>
    `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 24 * 3600}${secure ? '; Secure' : ''}`;

  app.post('/api/session', async (req, reply) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    const issued = sessions.rotate(token) ?? sessions.create();
    void reply.header('set-cookie', cookie(issued.token));
    return { playerId: issued.session.id };
  });

  app.get('/healthz', async () => ({ ok: true, rooms: registry.size, sockets: live.size }));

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

    ws.on('message', (data, isBinary) => {
      const msg = isBinary ? null : parseClientMessage(data.toString());
      if (!msg) return conn.send(errorMsg('badMessage', 'invalid message'));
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
    async listen(port, host = '127.0.0.1') {
      await app.listen({ port, host });
      const addr = app.server.address();
      return typeof addr === 'object' && addr ? addr.port : port;
    },
    async close() {
      for (const room of registry.all()) room.close();
      for (const c of live.values()) c.close();
      wss.close();
      await app.close();
    },
  };
}
