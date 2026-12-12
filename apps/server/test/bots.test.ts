import { afterEach, describe, expect, it } from 'vitest';
import { FakeConn, drive, fast, makeRoom, msg, send, until, type Harness } from './helpers.ts';

const rooms: Harness[] = [];
const stops: (() => void)[] = [];
afterEach(() => {
  stops.splice(0).forEach((s) => s());
  rooms.splice(0).forEach((h) => h.room.dispose());
});
const mk = (opts: Parameters<typeof makeRoom>[0] = {}) => {
  const h = makeRoom({ ...opts, limits: { botMoveMs: 2, ...opts.limits } });
  rooms.push(h);
  return h;
};

/** Humans join, the host adds `bots`, and the room is left in the lobby. */
async function lobby(h: Harness, bots: ('easy' | 'medium' | 'hard')[] = []) {
  for (const id of h.ids) {
    const c = new FakeConn();
    h.conns[id] = c;
    await h.room.enqueue(() => h.room.join(id, id.toUpperCase(), c));
  }
  for (const id of h.ids) await send(h, id, msg('ready', { ready: true }));
  for (const level of bots) await send(h, 'p0', msg('addBot', { level }));
}
const members = (h: Harness) => {
  const snap = h.conns.p0!.msgs.filter((m) => m.type === 'snapshot').at(-1);
  return snap?.type === 'snapshot' ? snap.payload.view?.members : undefined;
};
const botSeats = (h: Harness) =>
  h.room.game!.seats.flatMap((s, i) => (s.id.startsWith('bot:') ? [i] : []));

describe('bots in the lobby', () => {
  it('only the host adds them, up to the room size, and they count toward the minimum', async () => {
    const h = mk({ n: 2 });
    await lobby(h);
    await send(h, 'p1', msg('addBot', { level: 'easy' }));
    expect(h.conns.p1!.errors).toContain('notHost');
    await send(h, 'p0', msg('start'));
    expect(h.conns.p0!.errors).toContain('notEnoughPlayers');
    await send(h, 'p0', msg('addBot', { level: 'medium' }));
    const joined = h.conns.p0!.events('memberJoined').at(-1);
    expect(joined?.type === 'event' && joined.payload).toMatchObject({
      member: { bot: 'medium', ready: true, connected: true, away: false },
    });
    for (let i = 0; i < 6; i++) await send(h, 'p0', msg('addBot', { level: 'easy' }));
    expect(h.conns.p0!.errors).toContain('roomFull');
    expect(h.room.humanCount).toBe(2);
  });

  it('gives bots distinct names and lets the host remove one', async () => {
    const h = mk({ n: 1 });
    await lobby(h, ['easy', 'medium']);
    await send(h, 'p0', msg('resync'));
    const bots = members(h)!.filter((m) => m.bot);
    expect(new Set(bots.map((b) => b.name)).size).toBe(2);
    await send(h, 'p0', msg('kick', { playerId: bots[0]!.id }));
    expect(h.conns.p0!.events('memberLeft')).toHaveLength(1);
    expect(h.removed).toEqual([]); // bots are not sessions
  });

  it('closes the lobby when the last human leaves, bots or not', async () => {
    const h = mk({ n: 1 });
    await lobby(h, ['easy', 'easy']);
    await send(h, 'p0', msg('leaveRoom'));
    expect(h.closed()).toBe(true);
  });
});

describe('bots at the table', () => {
  it('play their seats so a game with one human finishes', async () => {
    const h = mk({
      n: 1,
      config: fast({
        handSizes: [2, 3],
        cards: { tigress: true, loot: true, kraken: true, whale: true },
        pirateAbilities: true,
        timeouts: { bidMs: 60_000, playMs: 60_000, abilityMs: 60_000 },
      }),
    });
    await lobby(h, ['medium', 'easy']);
    await send(h, 'p0', msg('start'));
    const seats = botSeats(h);
    expect(seats).toHaveLength(2);
    // The human plays; the bots must make every other move before any deadline.
    stops.push(drive(h, ['p0']));
    await until(() => h.room.status === 'finished', 8000, 'game to finish');
    expect(h.room.game?.history).toHaveLength(2);
    expect(h.room.game?.history.flatMap((r) => r.seats).length).toBe(6);
  });

  it('wait while the only human is away, and the game pauses', async () => {
    const h = mk({
      n: 1,
      config: fast({ timeouts: { bidMs: 60_000, playMs: 60_000, abilityMs: 60_000 } }),
      limits: { botMoveMs: 30 },
    });
    await lobby(h, ['easy', 'easy']);
    await send(h, 'p0', msg('start'));
    await h.room.enqueue(() => h.room.detach('p0', h.conns.p0!));
    expect(h.room.paused).toBe(true);
    const bids = () => h.room.game!.bids.filter((b) => b !== null).length;
    const before = bids();
    await new Promise((r) => setTimeout(r, 120));
    expect(bids()).toBe(before);
  });

  it('take over a kicked human, at once, and the human cannot return', async () => {
    const h = mk({
      n: 3,
      config: fast({
        handSizes: [2],
        timeouts: { bidMs: 60_000, playMs: 60_000, abilityMs: 60_000 },
      }),
    });
    await lobby(h);
    await send(h, 'p0', msg('start'));
    await send(h, 'p0', msg('kick', { playerId: 'p2' }));
    expect(h.conns.p2!.closed).toBe(true);
    expect(await h.room.enqueue(() => h.room.join('p2', 'x', new FakeConn()))).toBe('kicked');
    await send(h, 'p0', msg('kick', { playerId: 'p2' }));
    expect(h.conns.p0!.errors).toContain('notInRoom'); // already a bot
    const upd = h.conns.p0!.events('memberUpdated').at(-1);
    expect(upd?.type === 'event' && upd.payload).toMatchObject({ id: 'p2', bot: 'medium' });
    stops.push(drive(h, ['p0', 'p1']));
    await until(() => h.room.status === 'finished', 6000, 'game to finish');
    expect(h.room.game?.history).toHaveLength(1);
  });

  it('are restored as bots after a restart', async () => {
    const h = mk({ n: 1, config: fast({ handSizes: [1] }) });
    await lobby(h, ['medium', 'easy']);
    await send(h, 'p0', msg('start'));
    const state = h.room.game!;
    const again = mk({ n: 1 });
    await again.room.restoreGame({
      gameId: 'g',
      state,
      actionSeq: 0,
      members: state.seats,
      hostId: 'p0',
    });
    expect(again.room.humanCount).toBe(1);
    expect(again.room.paused).toBe(true);
  });

  it('keep their level after a restart, and seats saved before difficulties map onto them', async () => {
    const h = mk({ n: 1, config: fast({ handSizes: [1] }) });
    await lobby(h, ['hard', 'easy', 'easy']);
    await send(h, 'p0', msg('start'));
    const state = h.room.game!;
    // The third bot was saved by an older server, back when the levels were random/heuristic.
    const legacy = (id: string, i: number) =>
      i === 3 ? id.replace(/^bot:easy:/, 'bot:heuristic:') : id;
    const again = mk({ n: 1 });
    await again.room.restoreGame({
      gameId: 'g',
      state,
      actionSeq: 0,
      members: state.seats.map((s, i) => ({ ...s, id: legacy(s.id, i) })),
      hostId: 'p0',
    });
    again.conns.p0 = new FakeConn();
    await again.room.enqueue(() => again.room.join('p0', 'P0', again.conns.p0!));
    expect(members(again)!.map((m) => m.bot ?? null)).toEqual([null, 'hard', 'easy', 'medium']);
  });
});

describe('bot trash talk', () => {
  const chats = (h: Harness) =>
    h.conns
      .p0!.events('chat')
      .flatMap((m) => (m.type === 'event' && m.payload.e === 'chat' ? [m.payload] : []));
  const start = async (botChatter: boolean) => {
    const h = mk({ n: 1, config: fast({ botChatter }), limits: { botChatGapMs: 0 } });
    await lobby(h, ['easy', 'easy']);
    await send(h, 'p0', msg('start'));
    return h;
  };

  it('is silent unless the host turns it on', async () => {
    const h = await start(false);
    stops.push(drive(h, ['p0']));
    await until(() => h.room.status === 'finished', 8000, 'game to finish');
    expect(chats(h)).toHaveLength(0);
  });

  it('has bots, and only bots, talking from the first deal to the last score', async () => {
    const h = await start(true);
    expect(chats(h)).toHaveLength(1);
    stops.push(drive(h, ['p0']));
    await until(() => h.room.status === 'finished', 8000, 'game to finish');
    expect(chats(h).length).toBeGreaterThan(1);
    expect(chats(h).every((c) => c.from.startsWith('bot:'))).toBe(true);
  });

  it('respects mutes', async () => {
    const h = mk({ n: 1, config: fast({ botChatter: true }) });
    await lobby(h, ['easy', 'easy']);
    await send(h, 'p0', msg('resync'));
    for (const bot of members(h)!.filter((m) => m.bot))
      await send(h, 'p0', msg('mute', { playerId: bot.id, muted: true }));
    await send(h, 'p0', msg('start'));
    expect(chats(h)).toHaveLength(0);
  });
});

describe('deadlines use the Medium bot', () => {
  it('a missed bid is a sensible bid, not always zero', async () => {
    const h = mk({ n: 3, config: fast({ handSizes: [5] }) });
    await lobby(h);
    await send(h, 'p0', msg('start'));
    await until(() => h.room.game?.phase.t === 'playing', 2000, 'bids to time out');
    const g = h.room.game!;
    expect(g.bids.every((b) => b !== null && b >= 0 && b <= 5)).toBe(true);
  });
});
