import { WebSocket } from 'ws';
import type { ClientMessage, RoomView, ServerMessage } from '@skull-king/protocol';

type Payload<T extends ClientMessage['type']> = Extract<ClientMessage, { type: T }>['payload'];

export async function login(
  port: number,
  cookie?: string,
): Promise<{ cookie: string; playerId: string }> {
  const res = await fetch(`http://127.0.0.1:${port}/api/session`, {
    method: 'POST',
    headers: cookie ? { cookie } : {},
  });
  const set = res.headers.get('set-cookie') ?? '';
  const { playerId } = (await res.json()) as { playerId: string };
  return { cookie: set.split(';')[0] as string, playerId };
}

export class TestClient {
  ws!: WebSocket;
  messages: ServerMessage[] = [];
  view: RoomView | null = null;
  lastSeq = 0;
  seqGaps = 0;
  private waiters: (() => void)[] = [];

  readonly port: number;
  readonly cookie: string;
  readonly playerId: string;

  constructor(port: number, cookie: string, playerId: string) {
    this.port = port;
    this.cookie = cookie;
    this.playerId = playerId;
  }

  static async create(port: number): Promise<TestClient> {
    const { cookie, playerId } = await login(port);
    const c = new TestClient(port, cookie, playerId);
    await c.connect();
    return c;
  }

  connect(headers: Record<string, string> = {}): Promise<void> {
    this.ws = new WebSocket(`ws://127.0.0.1:${this.port}/ws`, {
      headers: { cookie: this.cookie, ...headers },
    });
    this.ws.on('message', (d) => {
      const m = JSON.parse(d.toString()) as ServerMessage;
      this.messages.push(m);
      if (m.type === 'snapshot') {
        this.view = m.payload.view; // null when the session has no room
        this.lastSeq = m.seq ?? 0;
      } else if (m.type === 'event' && m.seq !== undefined && m.seq > this.lastSeq) {
        if (m.seq !== this.lastSeq + 1) this.seqGaps++;
        this.lastSeq = m.seq;
      }
      this.waiters.splice(0).forEach((w) => w());
    });
    return new Promise((resolve, reject) => {
      this.ws.once('open', () => resolve());
      this.ws.once('error', reject);
      this.ws.once('unexpected-response', (_req, res) =>
        reject(new Error(`HTTP ${res.statusCode}`)),
      );
    });
  }

  send<T extends ClientMessage['type']>(type: T, payload: Payload<T>): void {
    this.ws.send(JSON.stringify({ v: 1, type, payload }));
  }

  sendRaw(raw: string): void {
    this.ws.send(raw);
  }

  async waitFor<T>(fn: () => T | undefined | null | false, ms = 3000): Promise<T> {
    const start = Date.now();
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() - start > ms)
        throw new Error(`timeout; last messages: ${JSON.stringify(this.messages.slice(-3))}`);
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
        setTimeout(resolve, 50);
      });
    }
  }

  errors(): { code: string; message: string }[] {
    return this.messages.flatMap((m) => (m.type === 'error' ? [m.payload] : []));
  }

  /** Resolves with the nth (0-based) error received so far or next. */
  nextError(nth = 0): Promise<{ code: string; message: string }> {
    return this.waitFor(() => this.errors()[nth]);
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      if (this.ws.readyState === WebSocket.CLOSED) return resolve();
      this.ws.once('close', () => resolve());
      this.ws.close();
    });
  }
}
