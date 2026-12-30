import { beforeEach, describe, expect, it } from 'vitest';
import type { RoomView, ServerMessage } from '@skull-king/protocol';
import { logText } from '../src/state/log.ts';
import { useStore } from '../src/state/store.ts';

const view = (): RoomView => ({
  code: 'ABCDE',
  hostId: 'a',
  status: 'lobby',
  members: [
    {
      id: 'a',
      name: 'A',
      avatar: 'bendt',
      ready: false,
      connected: true,
      away: false,
      seat: null,
    },
  ],
  config: {
    scoring: 'classic',
    cards: { tigress: false, loot: false, kraken: false, whale: false },
    pirateAbilities: false,
    cannon: false,
    timeouts: { bidMs: 30000, playMs: 20000, abilityMs: 20000 },
  },
  paused: false,
  game: null,
  you: { id: 'a', seat: null, muted: [] },
});
const snap = (seq: number, v: RoomView | null): ServerMessage => ({
  v: 1,
  type: 'snapshot',
  seq,
  payload: { view: v },
});
const joined = (seq: number, id: string): ServerMessage => ({
  v: 1,
  type: 'event',
  seq,
  payload: {
    e: 'memberJoined',
    member: {
      id,
      name: id,
      avatar: 'harry',
      ready: false,
      connected: true,
      away: false,
      seat: null,
    },
  },
});

beforeEach(() => {
  useStore.setState({ view: null, seq: 0, desynced: false, log: [], chat: [], toasts: [] });
});

describe('store', () => {
  it('applies contiguous events, ignores duplicates', () => {
    const { handle } = useStore.getState();
    handle(snap(1, view()));
    handle(joined(2, 'b'));
    handle(joined(2, 'b'));
    handle(joined(3, 'c'));
    const s = useStore.getState();
    expect(s.view?.members.map((m) => m.id)).toEqual(['a', 'b', 'c']);
    expect(s.seq).toBe(3);
    expect(s.log.map(logText)).toEqual(['b joined', 'c joined']);
  });
  it('flags a gap, ignores events until the next snapshot', () => {
    const { handle } = useStore.getState();
    handle(snap(1, view()));
    handle(joined(3, 'b')); // seq 2 missing
    expect(useStore.getState().desynced).toBe(true);
    handle(joined(4, 'c'));
    expect(useStore.getState().view?.members).toHaveLength(1);
    handle(snap(4, view()));
    expect(useStore.getState().desynced).toBe(false);
    handle(joined(5, 'd'));
    expect(useStore.getState().view?.members).toHaveLength(2);
  });
  it('keeps chat, toasts errors, clears state when the room closes or there is none', () => {
    const { handle } = useStore.getState();
    handle(snap(1, view()));
    handle({
      v: 1,
      type: 'event',
      seq: 2,
      payload: { e: 'chat', from: 'a', name: 'A', avatar: 'bendt', text: 'ahoy', at: 1 },
    });
    expect(useStore.getState().chat[0]?.text).toBe('ahoy');
    handle({ v: 1, type: 'error', payload: { code: 'illegalCard', message: 'nope' } });
    expect(useStore.getState().toasts[0]?.text).toBe('nope');
    handle({ v: 1, type: 'event', seq: 3, payload: { e: 'roomClosed' } });
    expect(useStore.getState().view).toBeNull();
    handle(snap(1, view()));
    handle(snap(0, null));
    expect(useStore.getState().view).toBeNull();
    expect(useStore.getState().chat).toEqual([]);
  });
  it('estimates clock skew from pongs', () => {
    const { handle } = useStore.getState();
    const t = Date.now();
    handle({ v: 1, type: 'pong', payload: { serverTime: t + 5000, clientTime: t } });
    expect(useStore.getState().skew).toBeGreaterThan(4900);
    expect(useStore.getState().skew).toBeLessThan(5100);
  });
  it('places a bid optimistically', () => {
    const v = view();
    v.you.seat = 0;
    v.game = {
      viewer: 0,
      config: {} as never,
      seats: [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ],
      round: 0,
      dealer: 0,
      phase: { t: 'bidding', deadline: 0 },
      turnId: 1,
      scores: [0, 0],
      history: [],
      hand: [1],
      handCounts: [1, 1],
      bids: [null, null],
      hasBid: [false, false],
      wagers: [0, 0],
      loads: [null, null],
      hasLoaded: [false, false],
      peek: null,
      drawn: [],
      tricks: [],
      legal: [],
      ranks: null,
    };
    useStore.setState({ view: v });
    useStore.getState().placeBid(1); // no socket: also raises a toast
    const g = useStore.getState().view?.game;
    expect(g?.bids).toEqual([1, null]);
    expect(g?.hasBid).toEqual([true, false]);
    expect(useStore.getState().toasts).toHaveLength(1);
  });
});
