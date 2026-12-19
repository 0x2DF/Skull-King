import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RoomView } from '@skull-king/protocol';
import { buildServer, type SkullKingServer } from '../src/server.ts';
import { TestClient, login } from './client.ts';

let server: SkullKingServer;
let port: number;
const clients: TestClient[] = [];

beforeEach(async () => {
  server = buildServer({
    secureCookies: false,
    roundEndMs: 0,
    limits: { trickHoldMs: 0 },
    rateLimit: { burst: 5000, perSecond: 5000 }, // the test clients resync after every event
  });
  port = await server.listen(0);
});
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
  await server.close();
});

async function client(): Promise<TestClient> {
  const c = await TestClient.create(port);
  clients.push(c);
  return c;
}

async function lobby(n: number, config?: object): Promise<{ cs: TestClient[]; code: string }> {
  const host = await client();
  host.send('createRoom', { name: 'Host', ...(config && { config: config as never }) });
  const code = (await host.waitFor(() => host.view)).code;
  const cs = [host];
  for (let i = 1; i < n; i++) {
    const c = await client();
    c.send('joinRoom', { code, name: `P${i}` });
    await c.waitFor(() => c.view);
    cs.push(c);
  }
  await host.waitFor(
    () =>
      host.messages.filter((m) => m.type === 'event' && m.payload.e === 'memberJoined').length ===
      n - 1,
  );
  return { cs, code };
}

/** Everyone but the host says they are ready, and the host has heard it. */
async function readyUp(cs: TestClient[]): Promise<void> {
  const [host, ...rest] = cs as [TestClient, ...TestClient[]];
  rest.forEach((c) => c.send('ready', { ready: true }));
  await host.waitFor(
    () =>
      host.messages.filter(
        (m) => m.type === 'event' && m.payload.e === 'memberUpdated' && m.payload.ready === true,
      ).length >= rest.length,
  );
}

const shortGame = {
  scoring: 'classic',
  cards: { tigress: false, loot: false, kraken: false, whale: false },
  pirateAbilities: false,
  cannon: false,
  timeouts: { bidMs: 30000, playMs: 20000, abilityMs: 20000 },
  handSizes: [1, 2],
};

describe('http', () => {
  it('issues an HttpOnly, SameSite=Lax session cookie and rotates it', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/session`, { method: 'POST' });
    const set = res.headers.get('set-cookie')!;
    expect(set).toMatch(/HttpOnly/);
    expect(set).toMatch(/SameSite=Lax/);
    expect(set).not.toMatch(/Secure/); // off for this test server
    const a = await login(port);
    const b = await login(port, a.cookie);
    expect(b.playerId).toBe(a.playerId);
    expect(b.cookie).not.toBe(a.cookie);
  });
  it('sets Secure by default', async () => {
    const s = buildServer();
    const p = await s.listen(0);
    const res = await fetch(`http://127.0.0.1:${p}/api/session`, { method: 'POST' });
    expect(res.headers.get('set-cookie')).toMatch(/Secure/);
    await s.close();
  });
  it('serves /healthz', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/healthz`);
    expect(await res.json()).toMatchObject({ ok: true, rooms: 0 });
  });
});

describe('websocket hardening', () => {
  it('rejects a socket without a valid session', async () => {
    const c = new TestClient(port, 'sk_session=bogus', 'x');
    await expect(c.connect()).rejects.toThrow(/401/);
  });
  it('rejects a foreign origin', async () => {
    const { cookie, playerId } = await login(port);
    const c = new TestClient(port, cookie, playerId);
    await expect(c.connect({ origin: 'http://evil.example' })).rejects.toThrow(/403/);
  });
  it('accepts a same-host origin and honours an allow list', async () => {
    const { cookie, playerId } = await login(port);
    const ok = new TestClient(port, cookie, playerId);
    await ok.connect({ origin: `http://127.0.0.1:${port}` });
    clients.push(ok);
    const s = buildServer({ secureCookies: false, allowedOrigins: ['https://play.example'] });
    const p = await s.listen(0);
    const l = await login(p);
    await expect(
      new TestClient(p, l.cookie, l.playerId).connect({ origin: `http://127.0.0.1:${p}` }),
    ).rejects.toThrow(/403/);
    const good = new TestClient(p, l.cookie, l.playerId);
    await good.connect({ origin: 'https://play.example' });
    await good.close();
    await s.close();
  });
  it('rejects only the bad message and keeps the socket', async () => {
    const c = await client();
    c.sendRaw('{not json');
    expect((await c.nextError()).code).toBe('badMessage');
    c.sendRaw(JSON.stringify({ v: 1, type: 'bid', payload: { n: 1, extra: 1 } }));
    c.send('ping', { clientTime: 5 });
    const pong = await c.waitFor(() => c.messages.find((m) => m.type === 'pong'));
    expect(pong.payload).toMatchObject({ clientTime: 5 });
  });
  it('closes a socket that sends an oversized frame', async () => {
    const c = await client();
    const closed = new Promise((r) => c.ws.once('close', r));
    c.sendRaw('x'.repeat(40_000));
    await closed;
  });
  it('a second connection replaces the first', async () => {
    const a = await client();
    a.send('createRoom', { name: 'A' });
    await a.waitFor(() => a.view);
    const b = new TestClient(port, a.cookie, a.playerId);
    clients.push(b);
    const closed = new Promise((r) => a.ws.once('close', r));
    await b.connect();
    await closed;
    const snap = await b.waitFor(() => b.view);
    expect(snap.you.id).toBe(a.playerId);
    expect(snap.members[0]?.connected).toBe(true);
  });
});

describe('rooms', () => {
  it('create, join, ready, leave, host migration, close', async () => {
    const { cs, code } = await lobby(3);
    const [host, p1, p2] = cs as [TestClient, TestClient, TestClient];
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{5}$/);
    expect(host.view?.hostId).toBe(host.playerId);
    p1.send('ready', { ready: true });
    await host.waitFor(
      () =>
        host.view &&
        host.messages.some(
          (m) => m.type === 'event' && m.payload.e === 'memberUpdated' && m.payload.ready,
        ),
    );
    host.send('leaveRoom', {});
    await p1.waitFor(() =>
      p1.messages.some((m) => m.type === 'event' && m.payload.e === 'hostChanged'),
    );
    await p1.waitFor(() =>
      p1.messages.some((m) => m.type === 'event' && m.payload.e === 'memberLeft'),
    );
    p1.send('resync', {});
    await p1.waitFor(() => p1.view?.members.length === 2 && p1.view.hostId === p1.playerId);
    p1.send('leaveRoom', {});
    p2.send('leaveRoom', {});
    await p2.waitFor(() => server.registry.size === 0);
  });
  it('errors: unknown room, not in a room, already in a room', async () => {
    const c = await client();
    c.send('bid', { n: 1 });
    expect((await c.nextError()).code).toBe('notInRoom');
    c.send('joinRoom', { code: 'AAAAA', name: 'x' });
    expect((await c.nextError(1)).code).toBe('roomNotFound');
    c.send('createRoom', { name: 'x' });
    await c.waitFor(() => c.view);
    const n = c.errors().length;
    c.send('createRoom', { name: 'y' });
    expect((await c.nextError(n)).code).toBe('alreadyInRoom');
  });
  it('limits a room to 8 players and blocks joining after the start', async () => {
    const { cs, code } = await lobby(8);
    const extra = await client();
    extra.send('joinRoom', { code, name: 'late' });
    expect((await extra.nextError()).code).toBe('roomFull');
    expect(server.registry.roomOf(extra.playerId)).toBeUndefined();
    cs[7]!.send('leaveRoom', {});
    await cs[0]!.waitFor(() =>
      cs[0]!.messages.some((m) => m.type === 'event' && m.payload.e === 'memberLeft'),
    );
    cs[0]!.send('setConfig', { config: shortGame as never });
    await readyUp(cs.slice(0, 7));
    cs[0]!.send('start', {});
    await cs[0]!.waitFor(() =>
      cs[0]!.messages.some((m) => m.type === 'event' && m.payload.e === 'gameStarted'),
    );
    const n = extra.errors().length;
    extra.send('joinRoom', { code, name: 'late' });
    expect((await extra.nextError(n)).code).toBe('gameStarted');
  });
  it('only the host can start, change settings or kick; needs 3 players', async () => {
    const { cs } = await lobby(2);
    const [host, p1] = cs as [TestClient, TestClient];
    p1.send('start', {});
    expect((await p1.nextError()).code).toBe('notHost');
    p1.send('setConfig', { config: shortGame as never });
    expect((await p1.nextError(1)).code).toBe('notHost');
    p1.send('kick', { playerId: host.playerId });
    expect((await p1.nextError(2)).code).toBe('notHost');
    host.send('start', {});
    expect((await host.nextError()).code).toBe('notEnoughPlayers');
    host.send('kick', { playerId: 'nobody' });
    expect((await host.nextError(1)).code).toBe('notInRoom');
  });
  it('rejects Cannonball without Rascal scoring', async () => {
    const { cs } = await lobby(3);
    cs[0]!.send('setConfig', { config: { ...shortGame, cannon: true } as never });
    expect((await cs[0]!.nextError()).code).toBe('invalidConfig');
  });
  it('the host can kick a lobby member', async () => {
    const { cs } = await lobby(3);
    cs[0]!.send('kick', { playerId: cs[2]!.playerId });
    await cs[2]!.waitFor(() => cs[2]!.ws.readyState === cs[2]!.ws.CLOSED);
    await cs[0]!.waitFor(() =>
      cs[0]!.messages.some((m) => m.type === 'event' && m.payload.e === 'memberLeft'),
    );
    expect(server.registry.roomOf(cs[2]!.playerId)).toBeUndefined();
  });
  it('relays chat to everyone in the room', async () => {
    const { cs } = await lobby(3);
    cs[1]!.send('chat', { text: 'ahoy' });
    for (const c of cs) {
      await c.waitFor(() =>
        c.messages.some(
          (m) => m.type === 'event' && m.payload.e === 'chat' && m.payload.text === 'ahoy',
        ),
      );
    }
  });
});

describe('mute', () => {
  const events = (c: TestClient, name: string) =>
    c.messages.filter((m) => m.type === 'event' && m.payload.e === name);

  it('hides chat from a muted player for the muter only, keeping sequence numbers contiguous', async () => {
    const { cs } = await lobby(3);
    const [a, b, c] = cs as [TestClient, TestClient, TestClient];
    a.send('mute', { playerId: b.playerId, muted: true });
    await a.waitFor(() => events(a, 'muteChanged').length === 1);
    expect(events(b, 'muteChanged')).toHaveLength(0); // the muted player is never told
    b.send('chat', { text: 'hello from b' });
    await c.waitFor(() => events(c, 'chat').length === 1);
    await b.waitFor(() => events(b, 'chat').length === 1);
    await a.waitFor(() => events(a, 'noop').length >= 1);
    expect(events(a, 'chat')).toHaveLength(0);
    expect(JSON.stringify(a.messages)).not.toContain('hello from b');
    expect(a.seqGaps + b.seqGaps + c.seqGaps).toBe(0);
    // Unmuting restores delivery; the snapshot lists who you muted.
    a.send('mute', { playerId: b.playerId, muted: false });
    await a.waitFor(() => events(a, 'muteChanged').length === 2);
    b.send('chat', { text: 'second' });
    await a.waitFor(() => events(a, 'chat').length === 1);
    a.send('mute', { playerId: b.playerId, muted: true });
    await a.waitFor(() => events(a, 'muteChanged').length === 3);
    a.send('resync', {});
    await a.waitFor(
      () =>
        a.view?.you.muted.length === 1 &&
        a.messages.filter((m) => m.type === 'snapshot').length > 1,
    );
  });
  it('rejects muting yourself or a stranger', async () => {
    const { cs } = await lobby(3);
    cs[0]!.send('mute', { playerId: cs[0]!.playerId, muted: true });
    expect((await cs[0]!.nextError()).code).toBe('notInRoom');
    cs[0]!.send('mute', { playerId: 'ghost', muted: true });
    expect((await cs[0]!.nextError(1)).code).toBe('notInRoom');
  });
});

describe('rate limiting', () => {
  it('rejects bursts, closes persistent flooders, and counts garbage heavily', async () => {
    const s = buildServer({ secureCookies: false, rateLimit: { burst: 5, perSecond: 1 } });
    const p = await s.listen(0);
    const c = await TestClient.create(p);
    for (let i = 0; i < 10; i++) c.send('ping', {});
    await c.waitFor(() => c.errors().some((e) => e.code === 'rateLimited'));
    expect(s.metrics.counters.rateLimited).toBeGreaterThan(0);
    const closed = new Promise((r) => c.ws.once('close', r));
    for (let i = 0; i < 40; i++) c.send('ping', {});
    await closed;
    // Invalid messages cost more than valid ones.
    const d = await TestClient.create(p);
    d.sendRaw('{bad');
    d.sendRaw('{bad');
    d.sendRaw('{bad');
    d.send('ping', {});
    await d.waitFor(() => d.errors().some((e) => e.code === 'rateLimited'));
    expect(s.metrics.counters.messagesRejected).toBeGreaterThanOrEqual(1);
    await d.close();
    await s.close();
  });
});

describe('observability and draining', () => {
  it('serves metrics, optionally behind a token', async () => {
    const s = buildServer({ secureCookies: false, metricsToken: 'sekret' });
    const p = await s.listen(0);
    expect((await fetch(`http://127.0.0.1:${p}/metrics`)).status).toBe(401);
    const res = await fetch(`http://127.0.0.1:${p}/metrics`, {
      headers: { authorization: 'Bearer sekret' },
    });
    const text = await res.text();
    expect(text).toMatch(/sk_rooms 0/);
    expect(text).toMatch(/sk_queued_db_writes 0/);
    expect(text).toMatch(/sk_actions_per_second /);
    await s.close();
    const open = buildServer({ secureCookies: false });
    const q = await open.listen(0);
    expect((await fetch(`http://127.0.0.1:${q}/metrics`)).status).toBe(200);
    await open.close();
  });
  it('refuses new rooms while draining and resolves once no game is running', async () => {
    const c = await client();
    const drained = server.drain();
    expect(server.registry.draining).toBe(true);
    expect(await (await fetch(`http://127.0.0.1:${port}/healthz`)).json()).toMatchObject({
      draining: true,
    });
    c.send('createRoom', { name: 'late' });
    expect((await c.nextError()).code).toBe('serverBusy');
    await drained; // no active games, so it finishes at once
  });
});

describe('a full game over websockets', () => {
  /** Plays by reading fresh snapshots: bid 0, play the first legal card. */
  function drive(c: TestClient): void {
    const act = () => {
      const g = c.view?.game;
      const seat = c.view?.you.seat;
      if (!g || seat == null) return;
      if (g.phase.t === 'bidding' && !g.hasBid[seat]) c.send('bid', { n: 0 });
      else if (g.phase.t === 'playing' && g.phase.turn === seat && g.legal[0] !== undefined) {
        c.send('play', { card: g.legal[0] });
      }
    };
    c.ws.on('message', (d) => {
      const m = JSON.parse(d.toString());
      if (m.type === 'event') c.send('resync', {});
      else if (m.type === 'snapshot') setImmediate(act);
    });
  }

  it('plays 3 players through to game over with contiguous events and no leaks', async () => {
    const { cs } = await lobby(3, shortGame);
    cs.forEach(drive);
    await readyUp(cs);
    cs[0]!.send('start', {});
    await Promise.all(
      cs.map((c) =>
        c.waitFor(
          () => c.view?.status === 'finished' || c.view?.game?.phase.t === 'gameOver',
          8000,
        ),
      ),
    );
    for (const c of cs) {
      const v = c.view as RoomView;
      expect(v.game?.history).toHaveLength(2);
      expect(v.game?.ranks).not.toBeNull();
      expect(c.seqGaps).toBe(0);
      const raw = JSON.stringify(c.messages);
      expect(raw).not.toContain('rngState');
      expect(raw).not.toContain('undealt');
      expect(raw).not.toContain('"seed"');
    }
    // Hands were dealt privately: each client only ever saw its own cards in handDealt events.
    for (const c of cs) {
      const dealt = c.messages.flatMap((m) =>
        m.type === 'event' && m.payload.e === 'handDealt' ? [m.payload] : [],
      );
      expect(dealt.length).toBeGreaterThan(0);
      for (const d of dealt) expect(d.cards !== undefined).toBe(d.seat === c.view!.you.seat);
    }
  });

  it('rejects illegal moves with a rule error and keeps the game going', async () => {
    const { cs } = await lobby(3, shortGame);
    await readyUp(cs);
    cs[0]!.send('start', {});
    await Promise.all(
      cs.map((c) =>
        c.waitFor(
          () =>
            c.view?.game?.phase.t === 'bidding' ||
            c.messages.some((m) => m.type === 'event' && m.payload.e === 'roundStarted'),
        ),
      ),
    );
    cs[0]!.send('play', { card: 1 });
    expect((await cs[0]!.nextError()).code).toBe('wrongPhase');
    cs[0]!.send('bid', { n: 5 });
    expect((await cs[0]!.nextError(1)).code).toBe('invalidBid');
  });

  it('keeps your seat across a reconnect and sends a snapshot', async () => {
    const { cs } = await lobby(3, shortGame);
    await readyUp(cs);
    cs[0]!.send('start', {});
    await cs[1]!.waitFor(() =>
      cs[1]!.messages.some((m) => m.type === 'event' && m.payload.e === 'roundStarted'),
    );
    const old = cs[1]!;
    await old.close();
    await cs[0]!.waitFor(() =>
      cs[0]!.messages.some(
        (m) =>
          m.type === 'event' && m.payload.e === 'memberUpdated' && m.payload.connected === false,
      ),
    );
    const again = new TestClient(port, old.cookie, old.playerId);
    clients.push(again);
    await again.connect();
    const view = await again.waitFor(() => again.view);
    expect(view.you.id).toBe(old.playerId);
    expect(view.you.seat).not.toBeNull();
    // The snapshot after a start carries the redacted view with the player's own hand.
    expect(view.game?.hand.length).toBe(1);
    expect(view.status).toBe('playing');
    // Once the game has started the seat survives leaveRoom and can be reclaimed by code.
    again.send('leaveRoom', {});
    await cs[0]!.waitFor(() => server.registry.roomOf(again.playerId) === undefined);
    again.send('joinRoom', { code: view.code, name: 'x' });
    await again.waitFor(
      () => again.view?.you.seat === view.you.seat && server.registry.roomOf(again.playerId),
    );
  });
});
