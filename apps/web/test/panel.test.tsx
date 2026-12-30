// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARDS, cursedSeas, defaultConfig, type GameView } from '@skull-king/engine';
import type { RoomView, WireEvent } from '@skull-king/protocol';
import { CardView } from '../src/components/CardView.tsx';
import { Rules } from '../src/components/Rules.tsx';
import { Table } from '../src/components/Table.tsx';
import { SHEET } from '../src/layout.ts';
import { describeEvent, logText } from '../src/state/log.ts';
import { useStore } from '../src/state/store.ts';

const names = ['Ann', 'Bob', 'Cy'];
const game = {
  viewer: 0,
  config: defaultConfig(3),
  seats: names.map((name) => ({ id: name, name })),
  round: 0,
  dealer: 0,
  phase: { t: 'playing', turn: 0, deadline: 0 },
  turnId: 1,
  scores: [0, 0, 0],
  history: [],
  hand: [1],
  handCounts: [1, 1, 1],
  bids: [0, 0, 0],
  hasBid: [true, true, true],
  wagers: [0, 0, 0],
  loads: [null, null, null],
  hasLoaded: [false, false, false],
  peek: null,
  drawn: [],
  tricks: [{ leader: 0, plays: [], done: false, winner: null }],
  legal: [1],
  ranks: null,
} as unknown as GameView;
const view = {
  code: 'ABCDE',
  members: names.map((name, i) => ({ id: name, name, avatar: ['bendt', 'harry', 'rosie'][i] })),
  config: game.config,
  paused: false,
  game,
  you: { id: 'Ann', seat: 0, muted: [] },
} as unknown as RoomView;
const cardOf = (kind: string) => [...CARDS].find(([, k]) => k.kind === kind)![0];

let sent: unknown[][] = [];
beforeEach(() => {
  sent = [];
  useStore.setState({
    view,
    log: [],
    chat: [],
    send: ((...a: unknown[]) => sent.push(a)) as never,
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('bottom panel', () => {
  const screenIs = (query: string | null) =>
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  const isOpen = () =>
    screen.getByRole('button', { name: 'Side panel' }).getAttribute('aria-expanded') === 'true';

  it('closes when the game area is tapped, without playing the card under the tap', () => {
    screenIs(SHEET);
    render(<Table />);
    fireEvent.click(screen.getByRole('tab', { name: 'Chat' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Rules' }));
    fireEvent.click(screen.getByText('General')); // inside the panel: stays open
    expect(isOpen()).toBe(true);
    fireEvent.click(screen.getByLabelText('Parrot 1'));
    expect(isOpen()).toBe(false);
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByLabelText('Parrot 1'));
    expect(sent).toEqual([['play', { card: 1 }]]);
  });
  it('never swallows a click where the panel sits beside the table', () => {
    screenIs(null);
    render(<Table />);
    fireEvent.click(screen.getByRole('tab', { name: 'Chat' }));
    fireEvent.click(screen.getByLabelText('Parrot 1'));
    expect(sent).toEqual([['play', { card: 1 }]]);
  });
});

describe('card icons', () => {
  it('are on every card at the table', () => {
    for (const [id, kind] of CARDS) {
      const { container } = render(<CardView card={id} />);
      const badge = container.querySelector('.suit-badge');
      expect(badge?.getAttribute('data-icon')).toBe(kind.kind === 'number' ? kind.suit : kind.kind);
      expect(badge?.textContent).toBe(kind.kind === 'number' ? String(kind.value) : '');
      cleanup();
    }
    expect(render(<CardView faceDown />).container.querySelector('.suit-badge')).toBeNull();
  });
  it('stand beside each suit and special card in the rules', () => {
    // Cursed Seas cards are only listed where they are played with.
    const config = { ...game.config, cursed: cursedSeas(true) };
    useStore.setState({ view: { ...view, config, game: { ...game, config } } });
    const { container } = render(<Rules />);
    const icons = [...container.querySelectorAll('.card-chip')].map((c) =>
      c.getAttribute('data-icon'),
    );
    const all = [...CARDS.values()].map((k) => (k.kind === 'number' ? k.suit : k.kind));
    expect(new Set(icons)).toEqual(new Set(all));
  });
});

describe('game log', () => {
  const show = (...events: WireEvent[]) => {
    useStore.setState({ log: events.map((e, id) => ({ id, ...describeEvent(view, e)! })) });
    return render(<Table />).container;
  };

  it('draws the player and the card of a play', () => {
    const c = show({ e: 'cardPlayed', seat: 1, card: 21 });
    const line = c.querySelector('.log-trick li')!;
    expect(line.querySelector<HTMLElement>('.portrait')?.style.backgroundImage).toContain('harry');
    expect(line.querySelector('.card-chip')?.getAttribute('data-icon')).toBe('chest');
    expect(line.querySelector('.log-card')?.textContent).toBe('7Chest 7'); // icon, then name
  });
  it('gives every player in a line their portrait and keeps round lines apart', () => {
    const c = show(
      { e: 'roundStarted', round: 0, dealer: 2, handSize: 1 },
      { e: 'bidsRevealed', bids: [0, 1, 2] },
      { e: 'trickWon', trick: 0, winner: null },
    );
    expect(c.querySelectorAll('.log-round .portrait')).toHaveLength(1);
    expect(c.querySelectorAll('.log-seats .portrait')).toHaveLength(3);
    expect(c.querySelector('.log-win')?.textContent).toBe('Nobody won');
  });
  /** Two rounds of one trick each; Bob wins the first and Cy the second. */
  const twoRounds = () => {
    const at = (round: number) => ({ ...view, game: { ...game, round } }) as RoomView;
    return [0, 1].flatMap((round) =>
      (
        [
          { e: 'roundStarted', round, dealer: 2, handSize: 1 },
          { e: 'cardPlayed', seat: 0, card: 1 + round },
          { e: 'cardPlayed', seat: 1 + round, card: 21 + round },
          { e: 'trickWon', trick: 0, winner: 1 + round },
        ] as WireEvent[]
      ).map((e, i) => ({ id: round * 10 + i, ...describeEvent(at(round), e)! })),
    );
  };
  const round = (n: number) => screen.getByRole('button', { name: `Round ${n}` });

  it('gathers a trick, marking the winner and your own card', () => {
    useStore.setState({ log: twoRounds() });
    const c = render(<Table />).container;
    expect(c.querySelectorAll('.log-trick')).toHaveLength(1);
    expect(c.querySelector('.log-trick li.won')?.textContent).toContain('Cy');
    expect(c.querySelector('.log-trick li.mine')?.textContent).toContain('Ann');
  });
  it('goes back to an earlier round and stays there while the game carries on', () => {
    const log = twoRounds();
    useStore.setState({ log });
    const c = render(<Table />).container;
    expect(round(2).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText(/^Latest/)).toBeNull();
    fireEvent.click(round(1));
    expect(c.querySelector('.log-win')?.textContent).toBe('Bob won');
    act(() => useStore.setState({ log: [...log, { ...log[7]!, id: 99, trick: 1 }] }));
    expect(round(1).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByText(/^Latest/));
    expect(round(2).getAttribute('aria-pressed')).toBe('true');
  });
  it('does not jump to the end while you read further up', () => {
    const log = twoRounds();
    useStore.setState({ log });
    const pane = render(<Table />).container.querySelector<HTMLElement>('.log-lines')!;
    Object.defineProperty(pane, 'scrollHeight', { value: 500 });
    Object.defineProperty(pane, 'clientHeight', { value: 100 });
    const news = (id: number) =>
      act(() => useStore.setState((s) => ({ log: [...s.log, { ...log[7]!, id }] })));
    pane.scrollTop = 50;
    fireEvent.scroll(pane);
    news(98);
    expect(pane.scrollTop).toBe(50);
    pane.scrollTop = 400;
    fireEvent.scroll(pane);
    news(99);
    expect(pane.scrollTop).toBe(500);
  });
  it('still reads as plain text', () => {
    const text = (e: WireEvent) => logText(describeEvent(view, e)!);
    expect(text({ e: 'bidsRevealed', bids: [0, 1, 2] })).toBe('Bids: Ann 0, Bob 1, Cy 2');
    expect(text({ e: 'cardPlayed', seat: 0, card: cardOf('tigress'), as: 'escape' })).toBe(
      'Ann played Tigress (as escape)',
    );
  });
});
