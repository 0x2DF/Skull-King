// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultConfig, type GameView } from '@skull-king/engine';
import type { RoomView } from '@skull-king/protocol';
import { Table } from '../src/components/Table.tsx';
import { HURRY_MS } from '../src/hooks.ts';
import { playCue } from '../src/sound.ts';
import { useStore } from '../src/state/store.ts';

vi.mock('../src/sound.ts', async (original) => ({
  ...(await original<typeof import('../src/sound.ts')>()),
  playCue: vi.fn(),
}));

const LIMIT = 20_000;
const config = defaultConfig(3);
let sent: unknown[][] = [];

const show = (over: Partial<GameView>, paused = false) =>
  act(() =>
    useStore.setState({
      view: {
        code: 'ABCDE',
        hostId: 'Ann',
        status: 'playing',
        members: [],
        config,
        paused,
        game: {
          viewer: 0,
          config,
          seats: ['Ann', 'Bob', 'Cy'].map((name) => ({ id: name, name })),
          round: 1,
          dealer: 2,
          phase: { t: 'bidding', deadline: Date.now() + LIMIT },
          turnId: 1,
          scores: [0, 0, 0],
          history: [],
          hand: [1, 15],
          handCounts: [2, 2, 2],
          bids: [null, null, null],
          hasBid: [false, false, false],
          wagers: [0, 0, 0],
          loads: [null, null, null],
          hasLoaded: [false, false, false],
          peek: null,
          drawn: [],
          tricks: [],
          legal: [],
          ranks: null,
          ...over,
        },
        you: { id: 'Ann', seat: 0, muted: [] },
      } as RoomView,
    }),
  );
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const tap = () => fireEvent.click(screen.getByLabelText('Parrot 1'), { detail: 1 });
const playing = (turn = 0): Partial<GameView> => ({
  phase: { t: 'playing', turn, deadline: Date.now() + LIMIT },
  hasBid: [true, true, true],
  bids: [0, 0, 0],
  legal: turn === 0 ? [1, 15] : [],
  tricks: [{ leader: turn, plays: [], done: false, winner: null }],
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(playCue).mockClear();
  sent = [];
  useStore.setState({ skew: 0, send: ((...a: unknown[]) => sent.push(a)) as never });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('tapping a card while bidding', () => {
  it('opens its rule, before and after your own bid, and never plays it', () => {
    show({});
    render(<Table />);
    expect(screen.getByLabelText('Parrot 1').classList.contains('dimmed')).toBe(false);
    tap();
    expect(screen.getByRole('dialog')).toBeTruthy();
    cleanup();
    show({ hasBid: [true, false, false] });
    render(<Table />);
    tap();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(sent).toEqual([]);
  });
  it('still reads the card just as play begins, then plays it', () => {
    show({});
    render(<Table />);
    show(playing());
    tap();
    expect(sent).toEqual([]);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    wait(1000);
    tap();
    expect(sent).toEqual([['play', { card: 1 }]]);
  });
});

describe('time running out', () => {
  const flashing = () =>
    [...document.querySelectorAll('.seat.hurry')].map((s) => s.getAttribute('aria-label'));

  it('flashes every seat still to bid, sounds once for you, and stops when you bid', () => {
    const phase = { t: 'bidding' as const, deadline: Date.now() + LIMIT };
    show({ phase });
    render(<Table />);
    wait(LIMIT - HURRY_MS - 400);
    expect(flashing()).toEqual([]);
    expect(playCue).not.toHaveBeenCalled();
    wait(800);
    expect(flashing()).toEqual(['Ann (you)', 'Bob', 'Cy']);
    act(() => useStore.setState({ skew: 5 }));
    wait(400);
    expect(vi.mocked(playCue).mock.calls).toEqual([['hurry']]);
    show({ phase, hasBid: [true, false, true] });
    expect(flashing()).toEqual(['Bob']);
  });
  it('flashes but makes no sound on someone else’s turn', () => {
    show(playing(1));
    render(<Table />);
    wait(LIMIT - 2000);
    expect(flashing()).toEqual(['Bob']);
    expect(playCue).not.toHaveBeenCalled();
  });
  it('makes no sound if you moved in time', () => {
    const phase = { t: 'bidding' as const, deadline: Date.now() + LIMIT };
    show({ phase });
    render(<Table />);
    wait(5000);
    show({ phase, hasBid: [true, false, false] });
    wait(LIMIT - 6000);
    expect(playCue).not.toHaveBeenCalled();
  });
  it('gives no warning while the game is paused', () => {
    show({}, true);
    render(<Table />);
    wait(LIMIT - 2000);
    expect(flashing()).toEqual([]);
    expect(playCue).not.toHaveBeenCalled();
  });
});
