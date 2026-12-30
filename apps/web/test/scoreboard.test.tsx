// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultConfig, type GameView } from '@skull-king/engine';
import { TRICK_HOLD_MS, type RoomView } from '@skull-king/protocol';
import { RoundSummary } from '../src/components/RoundSummary.tsx';
import { Table } from '../src/components/Table.tsx';
import { SCOREBOARD_MS } from '../src/hooks.ts';
import { useStore } from '../src/state/store.ts';

const names = ['Ann', 'Bob', 'Cy'];
const result = (round: number, totals: number[]) => ({
  round,
  handSize: round + 1,
  seats: totals.map((total) => ({
    bid: 1,
    won: total > 0 ? 1 : 0,
    base: total,
    bonus: 0,
    wager: 0,
    total,
    bonuses: [],
  })),
});
const doneTrick = { leader: 0, plays: [{ seat: 0, card: 1 }], done: true, winner: 0 };
const base = {
  viewer: 0,
  config: defaultConfig(3),
  seats: names.map((name) => ({ id: name, name })),
  round: 0,
  dealer: 0,
  phase: { t: 'playing', turn: 0, deadline: 0 },
  turnId: 1,
  scores: [0, 0, 0],
  history: [],
  hand: [],
  handCounts: [0, 0, 0],
  bids: [1, 1, 1],
  hasBid: [true, true, true],
  wagers: [0, 0, 0],
  loads: [null, null, null],
  hasLoaded: [false, false, false],
  peek: null,
  drawn: [],
  tricks: [],
  legal: [],
  ranks: null,
} as unknown as GameView;

let sent: unknown[][] = [];
let paused = false;
const show = (over: object) =>
  useStore.setState({
    view: {
      code: 'ABCDE',
      members: [],
      config: base.config,
      paused,
      game: { ...base, ...over },
      you: { id: 'Ann', seat: 0, muted: [] },
    } as unknown as RoomView,
  });
const update = (over: object) => act(() => show(over));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

const first = { history: [result(0, [20, -10, -10])], scores: [20, -10, -10] };
const ended = { ...first, phase: { t: 'roundEnd' }, tricks: [doneTrick] };
const next = {
  ...first,
  round: 1,
  phase: { t: 'bidding', deadline: 0 },
  hasBid: [false, false, false],
  bids: [null, null, null],
  handCounts: [2, 2, 2],
};
const summary = () => screen.queryByRole('dialog', { name: 'Round summary' });
const board = () => screen.queryByRole('dialog', { name: 'Scoreboard' });

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  paused = false;
  useStore.setState({ log: [], chat: [], send: ((...a: unknown[]) => sent.push(a)) as never });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('scores between rounds', () => {
  /** Plays the end of a round: the last trick is held, then the scores come up. */
  const endRound = () => {
    show({ tricks: [{ ...doneTrick, done: false, winner: null }] });
    render(<Table />);
    update(ended);
    expect(summary()).toBeNull(); // the last trick is still on the table
    wait(TRICK_HOLD_MS);
    expect(summary()).not.toBeNull();
  };

  it('stay up for 15 seconds while the next round starts underneath', () => {
    endRound();
    update(next);
    expect(within(summary()!).getByText('Round 1 scores')).toBeTruthy();
    expect(within(summary()!).getByText('Time to bid!')).toBeTruthy();
    wait(SCOREBOARD_MS - 1);
    expect(summary()).not.toBeNull();
    wait(1);
    expect(summary()).toBeNull();
    expect(sent).toEqual([]);
  });
  it('close on a tap anywhere and stay closed until the next round ends', () => {
    endRound();
    fireEvent.click(summary()!);
    expect(summary()).toBeNull();
    update(next);
    expect(summary()).toBeNull();
    update({ ...next, history: [...first.history, result(1, [20, 20, 20])], phase: ended.phase });
    expect(within(summary()!).getByText('Round 2 scores')).toBeTruthy();
  });
  it('do not come back when joining in the middle of a later round', () => {
    show(next);
    render(<Table />);
    expect(summary()).toBeNull();
  });
  it('hold back a dialog of the next round until they are closed', () => {
    endRound();
    update({ ...next, phase: { t: 'cannon', deadline: 0 } });
    expect(screen.queryByRole('dialog', { name: 'Load the cannons' })).toBeNull();
    fireEvent.click(screen.getByText('Continue'));
    expect(screen.getByRole('dialog', { name: 'Load the cannons' })).toBeTruthy();
  });
  it('give way while the game is paused', () => {
    endRound();
    paused = true;
    update(ended);
    expect(summary()).toBeNull();
  });
});

describe('scores of a round', () => {
  it('put the leader first, and mention a bonus or wager only when there is one', () => {
    const round = result(0, [-10, 20, 20]);
    Object.assign(round.seats[2]!, { bonus: 30, wager: -10, total: 40 });
    show({ ...next, history: [round], scores: [-10, 20, 40] });
    render(<RoundSummary g={useStore.getState().view!.game!} onClose={() => {}} />);
    const rows = screen.getAllByRole('row');
    expect(rows.map((r) => r.textContent)).toEqual([
      'PlayerBid/WonRoundTotal',
      'Cybonus +30 · wager -101 / 1+4040',
      'Bob1 / 1+2020',
      'Ann1 / 0-10-10',
    ]);
    expect(rows[1]?.className).toContain('hit');
    expect(rows[3]?.className).toBe('miss me');
  });
});

describe('scoreboard button', () => {
  it('fades at the edge only while there is more to slide to', () => {
    const wide = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(500);
    const view = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    show(next);
    render(<Table />);
    fireEvent.click(screen.getByRole('button', { name: 'Scoreboard' }));
    const slide = document.querySelector('.slide')!;
    expect(slide.classList.contains('more')).toBe(true);
    slide.firstElementChild!.scrollLeft = 200;
    fireEvent.scroll(slide.firstElementChild!);
    expect(slide.classList.contains('more')).toBe(false);
    wide.mockRestore();
    view.mockRestore();
  });
  it('shows totals and every finished round, leader first, without touching the game', () => {
    const history = [...first.history, result(1, [-10, 40, 20])];
    show({ ...next, round: 2, history, scores: [10, 30, 10] });
    render(<Table />);
    fireEvent.click(screen.getByRole('button', { name: 'Scoreboard' }));
    const rows = within(board()!).getAllByRole('row');
    expect(rows[0]?.textContent).toBe('PlayerTotalR2R1');
    expect(rows[1]?.textContent).toBe('Bob30+40-10');
    expect(rows).toHaveLength(4);
    wait(SCOREBOARD_MS * 2); // it has no timer of its own
    expect(board()).not.toBeNull();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(board()).toBeNull();
    expect(sent).toEqual([]);
  });
  it('opens before any round has finished, and closes on a tap', () => {
    show({ phase: { t: 'playing', turn: 0, deadline: 0 } });
    render(<Table />);
    fireEvent.click(screen.getByRole('button', { name: 'Scoreboard' }));
    expect(within(board()!).getByText('Your turn to play a card!')).toBeTruthy();
    fireEvent.click(within(board()!).getByRole('table'));
    expect(board()).toBeNull();
  });
});
