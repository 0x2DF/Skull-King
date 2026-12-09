import { describe, expect, it } from 'vitest';
import {
  createGame,
  defaultConfig,
  isError,
  legalPlays,
  reduce,
  viewFor,
  type Action,
  type GameEvent,
  type GameState,
} from '@skull-king/engine';
import type { RoomView, WireEvent } from '@skull-king/protocol';
import { applyEvent } from '../src/state/events.ts';

/** The server's per-recipient mapping of engine events (see apps/server/src/room.ts). */
function toWire(e: GameEvent, seat: number): WireEvent {
  if (e.e !== 'handDealt') return e as WireEvent;
  return e.seat === seat
    ? { e: 'handDealt', seat: e.seat, count: e.cards.length, cards: e.cards }
    : { e: 'handDealt', seat: e.seat, count: e.cards.length };
}

function lobbyView(n: number, seat: number): RoomView {
  const members = Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    ready: false,
    connected: true,
    away: false,
    seat: null,
  }));
  return {
    code: 'ABCDE',
    hostId: 'p0',
    status: 'lobby',
    members,
    config: {
      scoring: 'classic',
      cards: { tigress: false, loot: false, kraken: false, whale: false },
      pirateAbilities: false,
      cannon: false,
      timeouts: { bidMs: 30000, playMs: 20000, abilityMs: 20000 },
    },
    paused: false,
    game: null,
    you: { id: `p${seat}`, seat: null, muted: [] },
  };
}

describe('client event reducer', () => {
  it('reproduces the server view for every seat through a whole game', () => {
    const n = 4;
    const config = { ...defaultConfig(n), handSizes: [1, 2, 3] };
    const seats = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
    const created = createGame(config, seats, 'client-sync');
    if (isError(created)) throw new Error(created.message);
    let state: GameState = created;
    const views = Array.from({ length: n }, (_, s) => lobbyView(n, s));

    const step = (a: Action) => {
      const r = reduce(state, a);
      if ('error' in r) throw new Error(r.error.message);
      state = r.state;
      r.events.forEach((e) => {
        for (let s = 0; s < n; s++) views[s] = applyEvent(views[s] as RoomView, toWire(e, s));
      });
      for (let s = 0; s < n; s++) {
        const mine = views[s]?.game;
        const truth = viewFor(state, s);
        expect(mine).toBeTruthy();
        if (!mine) continue;
        const allBid = state.bids.every((b) => b !== null);
        expect({ ...mine, bids: allBid ? mine.bids : [] }).toEqual({
          ...truth,
          bids: allBid ? truth.bids : [],
        });
      }
    };

    step({ t: 'start', now: 0 });
    let guard = 0;
    while (state.phase.t !== 'gameOver' && guard++ < 500) {
      const phase = state.phase;
      if (phase.t === 'bidding') {
        step({ t: 'bid', seat: state.bids.findIndex((b) => b === null), n: 0, now: 0 });
      } else if (phase.t === 'playing') {
        step({
          t: 'play',
          seat: phase.turn,
          card: legalPlays(state, phase.turn)[0] as number,
          now: 0,
        });
      } else step({ t: 'advance', now: 0 });
    }
    expect(state.phase.t).toBe('gameOver');
    expect(views[0]?.status).toBe('finished');
    expect(views[0]?.you.seat).toBe(0);
    expect(views[2]?.members.map((m) => m.seat)).toEqual([0, 1, 2, 3]);
  });

  it('applies room events', () => {
    let v = lobbyView(3, 0);
    v = applyEvent(v, {
      e: 'memberJoined',
      member: { id: 'x', name: 'X', ready: false, connected: true, away: false, seat: null },
    });
    expect(v.members).toHaveLength(4);
    v = applyEvent(v, { e: 'memberUpdated', id: 'x', ready: true });
    v = applyEvent(v, { e: 'memberUpdated', id: 'x', connected: false });
    expect(v.members.find((m) => m.id === 'x')).toMatchObject({ ready: true, connected: false });
    v = applyEvent(v, { e: 'hostChanged', id: 'x' });
    expect(v.hostId).toBe('x');
    v = applyEvent(v, { e: 'memberLeft', id: 'x' });
    expect(v.members).toHaveLength(3);
    const c = { ...v.config, cannon: true };
    expect(applyEvent(v, { e: 'configChanged', config: c }).config.cannon).toBe(true);
    // Events that only concern the store leave the view alone.
    expect(applyEvent(v, { e: 'chat', from: 'a', name: 'a', text: 'hi', at: 0 })).toBe(v);
  });

  it('applies away, pause and mute events; noop changes nothing', () => {
    let v = lobbyView(3, 0);
    v = applyEvent(v, { e: 'memberUpdated', id: 'p1', away: true });
    expect(v.members.find((m) => m.id === 'p1')?.away).toBe(true);
    v = applyEvent(v, { e: 'pausedChanged', paused: true });
    expect(v.paused).toBe(true);
    v = applyEvent(v, { e: 'muteChanged', playerId: 'p1', muted: true });
    v = applyEvent(v, { e: 'muteChanged', playerId: 'p1', muted: true });
    expect(v.you.muted).toEqual(['p1']);
    v = applyEvent(v, { e: 'muteChanged', playerId: 'p1', muted: false });
    expect(v.you.muted).toEqual([]);
    expect(applyEvent(v, { e: 'noop' })).toBe(v);
  });

  it('ignores game events before a game exists', () => {
    const v = lobbyView(3, 0);
    expect(applyEvent(v, { e: 'bidPlaced', seat: 1 })).toBe(v);
  });
});
