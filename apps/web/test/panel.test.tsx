// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARDS, defaultConfig, type GameView } from '@skull-king/engine';
import type { RoomView, WireEvent } from '@skull-king/protocol';
import { CardView } from '../src/components/CardView.tsx';
import { Rules } from '../src/components/SidePanel.tsx';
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
  it('stand beside each special card in the rules', () => {
    const { container } = render(<Rules />);
    const icons = [...container.querySelectorAll('.card-chip')].map((c) =>
      c.getAttribute('data-icon'),
    );
    const specials = new Set([...CARDS.values()].map((k) => k.kind).filter((k) => k !== 'number'));
    expect(new Set(icons)).toEqual(specials);
  });
});

describe('game log', () => {
  const show = (...events: WireEvent[]) => {
    useStore.setState({ log: events.map((e, id) => ({ id, ...describeEvent(view, e)! })) });
    return render(<Table />).container;
  };

  it('draws the player and the card of a play', () => {
    const c = show({ e: 'cardPlayed', seat: 1, card: 21 });
    const line = c.querySelector('.log p')!;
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
    expect(c.querySelectorAll('.log p:nth-child(2) .portrait')).toHaveLength(3);
    expect(c.querySelector('.log-win')?.textContent).toBe('Nobody won the trick');
  });
  it('still reads as plain text', () => {
    const text = (e: WireEvent) => logText(describeEvent(view, e)!);
    expect(text({ e: 'bidsRevealed', bids: [0, 1, 2] })).toBe('Bids: Ann 0, Bob 1, Cy 2');
    expect(text({ e: 'cardPlayed', seat: 0, card: cardOf('tigress'), as: 'escape' })).toBe(
      'Ann played Tigress (as escape)',
    );
  });
});
