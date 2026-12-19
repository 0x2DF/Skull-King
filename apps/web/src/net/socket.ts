import { parseServerMessage } from './parse.ts';
import type { ClientMessageType, ClientPayload, ServerMessage } from '@skull-king/protocol';

export type ConnectionStatus = 'connecting' | 'open' | 'closed';

export interface SocketHandlers {
  onMessage(msg: ServerMessage): void;
  onStatus(status: ConnectionStatus): void;
}

/** What the store needs from a connection to a game. */
export interface Transport {
  readonly playerId: string | null;
  start(): void;
  stop(): void;
  send<T extends ClientMessageType>(type: T, payload: ClientPayload<T>): boolean;
  /** Only a game that runs in the page can be paused. */
  setPaused?(on: boolean): void;
}

/**
 * WebSocket with automatic reconnect. The session lives in an HttpOnly cookie, so the page
 * never sees a token: we ask /api/session for one (which sets the cookie) and then connect.
 * After a reconnect the server sends a fresh snapshot, so nothing else has to be replayed.
 */
export class GameSocket implements Transport {
  private ws: WebSocket | null = null;
  private attempt = 0;
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  playerId: string | null = null;

  private handlers: SocketHandlers;
  private base: string;

  constructor(handlers: SocketHandlers, base: string = location.origin) {
    this.handlers = handlers;
    this.base = base;
  }

  start(): void {
    this.stopped = false;
    void this.open();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    this.ws?.close();
  }

  send<T extends ClientMessageType>(type: T, payload: ClientPayload<T>): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ v: 1, type, payload }));
    return true;
  }

  private async open(): Promise<void> {
    this.handlers.onStatus('connecting');
    try {
      const res = await fetch(`${this.base}/api/session`, {
        method: 'POST',
        credentials: 'same-origin',
      });
      if (!res.ok) throw new Error(`session ${res.status}`);
      this.playerId = ((await res.json()) as { playerId: string }).playerId;
    } catch {
      return this.retry();
    }
    const url = new URL('/ws', this.base);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.onopen = () => {
      this.attempt = 0;
      this.handlers.onStatus('open');
    };
    ws.onmessage = (ev) => {
      const msg = typeof ev.data === 'string' ? parseServerMessage(ev.data) : null;
      if (msg) this.handlers.onMessage(msg);
    };
    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      this.handlers.onStatus('closed');
      this.retry();
    };
  }

  private retry(): void {
    if (this.stopped) return;
    const delay = Math.min(10_000, 500 * 2 ** this.attempt++);
    this.timer = setTimeout(() => void this.open(), delay);
  }
}
