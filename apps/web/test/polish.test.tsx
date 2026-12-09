// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createGame,
  isError,
  reduce,
  viewFor,
  type Action,
  type GameState,
} from '@skull-king/engine';
import type { Replay as ReplayData, RoomView } from '@skull-king/protocol';
import { CardView } from '../src/components/CardView.tsx';
import { Modal } from '../src/components/Modal.tsx';
import { Replay } from '../src/components/Replay.tsx';
import { Table } from '../src/components/Table.tsx';
import { buildFrames } from '../src/replay.ts';
import { cueFor } from '../src/sound.ts';
import { gameStats } from '../src/stats.ts';
import { useStore } from '../src/state/store.ts';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const config = {
  handSizes: [1, 2, 3],
  scoring: 'classic' as const,
  cards: { tigress: true, loot: true, kraken: true, whale: true },
  pirateAbilities: true,
  cannon: false,
  timeouts: { bidMs: 1000, playMs: 1000, abilityMs: 1000 },
};
const seats = ['Ann', 'Bob', 'Cy'].map((name, i) => ({ id: String(i), name }));

/** A whole game played out by missed deadlines, with the log a server would have stored. */
function playGame(): { replay: ReplayData; end: GameState } {
  const created = createGame(config, seats, 'replay-seed');
  if (isError(created)) throw new Error(created.message);
  let state = created;
  const actions: Action[] = [];
  const apply = (a: Action) => {
    const r = reduce(state, a);
    if ('error' in r) return false;
    state = r.state;
    actions.push(a);
    return true;
  };
  apply({ t: 'start', now: 0 });
  for (let step = 0; step < 500 && state.phase.t !== 'gameOver'; step++) {
    if (state.phase.t === 'roundEnd') {
      apply({ t: 'advance', now: step * 10_000 });
      continue;
    }
    apply({ t: 'timeout', turnId: state.turnId, now: step * 10_000 });
  }
  return { replay: { config, seats, seed: 'replay-seed', actions }, end: state };
}

describe('replay', () => {
  const { replay, end } = playGame();

  it('rebuilds the finished game from its seed and action log', () => {
    const frames = buildFrames(replay);
    expect(end.phase.t).toBe('gameOver');
    expect(frames?.at(-1)?.state).toEqual(end);
  });

  it('gives up on a log that does not fit the rules', () => {
    expect(buildFrames({ ...replay, actions: replay.actions.slice(1) })).toBeNull();
  });

  it('steps through the game, showing every hand', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(JSON.stringify(replay))));
    render(<Replay id="x" onClose={() => {}} />);
    const next = await screen.findByText('Next');
    expect(screen.getByText('Previous')).toHaveProperty('disabled', true);
    expect(screen.getByRole('group', { name: "Ann's hand" }).children).toHaveLength(1);
    fireEvent.click(next);
    expect(screen.getByText('Previous')).toHaveProperty('disabled', false);
    fireEvent.change(screen.getByLabelText('Round'), { target: { value: '2' } });
    expect(screen.getByRole('group', { name: "Bob's hand" }).children).toHaveLength(3);
  });

  it('says so when the replay is missing', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('{}', { status: 404 })));
    render(<Replay id="x" onClose={() => {}} />);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('summarises bids, tricks and rounds per player', () => {
    const stats = gameStats(end.history, 3);
    expect(stats.map((s) => s.rounds)).toEqual([3, 3, 3]);
    const total = (i: number) => end.history.map((r) => r.seats[i]!.total);
    expect(stats[0]?.best).toBe(Math.max(...total(0)));
    expect(stats[0]?.exact).toBe(
      end.history.filter((r) => r.seats[0]!.bid === r.seats[0]!.won).length,
    );
  });
});

describe('sound cues', () => {
  const view = { you: { id: 'a', seat: 0, muted: [] } } as unknown as RoomView;
  it('announces your turn, but not other players’ turns', () => {
    const phase = (turn: number) =>
      ({ e: 'phaseChanged', turnId: 1, phase: { t: 'playing', turn, deadline: 0 } }) as const;
    expect(cueFor(view, phase(0))).toBe('turn');
    expect(cueFor(view, phase(1))).toBeNull();
  });
  it('tells a won trick from a lost one and ignores your own chat', () => {
    expect(cueFor(view, { e: 'trickWon', trick: 0, winner: 0 })).toBe('win');
    expect(cueFor(view, { e: 'trickWon', trick: 0, winner: null })).toBe('trick');
    expect(
      cueFor(view, { e: 'chat', from: 'a', name: 'A', avatar: 'bendt', text: 'hi', at: 0 }),
    ).toBeNull();
  });
});

describe('accessibility', () => {
  const bidding = (handCount: number) => {
    const created = createGame(config, seats, 's');
    if (isError(created)) throw new Error(created.message);
    const r = reduce(created, { t: 'start', now: 0 });
    if ('error' in r) throw new Error(r.error.message);
    const game = viewFor(r.state, 0);
    useStore.setState({
      view: {
        code: 'ABCDE',
        hostId: '0',
        status: 'playing',
        members: [],
        config,
        paused: false,
        game: { ...game, handCounts: game.handCounts.map(() => handCount) },
        you: { id: '0', seat: 0, muted: [] },
      },
    });
    const bids: number[] = [];
    useStore.setState({ placeBid: (n) => void bids.push(n) });
    render(<Table />);
    return bids;
  };

  it('bids with the number keys, ignoring numbers above the hand size', () => {
    const bids = bidding(3);
    fireEvent.keyDown(document.body, { key: '7' });
    fireEvent.keyDown(document.body, { key: '2' });
    expect(bids).toEqual([2]);
  });

  it('reads "1" then "0" as ten, and a lone "1" as one', () => {
    vi.useFakeTimers();
    const bids = bidding(10);
    fireEvent.keyDown(document.body, { key: '1' });
    fireEvent.keyDown(document.body, { key: '0' });
    fireEvent.keyDown(document.body, { key: '1' });
    vi.advanceTimersByTime(800);
    expect(bids).toEqual([10, 1]);
  });

  it('labels number cards with their suit and value', () => {
    const { container } = render(<CardView card={15} />);
    const badge = container.querySelector('.suit-badge');
    expect(badge?.getAttribute('data-suit')).toBe('chest');
    expect(badge?.textContent).toBe('1');
  });

  it('focuses a dialog and closes it with Escape', () => {
    const onClose = vi.fn();
    render(
      <Modal label="Pick one" onClose={onClose}>
        <button>First</button>
      </Modal>,
    );
    const body = document.querySelector('.modal-body') as HTMLElement;
    expect(document.activeElement).toBe(body);
    fireEvent.keyDown(body, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(screen.getByText('First'));
    fireEvent.keyDown(body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
