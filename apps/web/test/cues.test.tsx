// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CARDS, defaultConfig, type GameView } from '@skull-king/engine';
import type { RoomView } from '@skull-king/protocol';
import { CardView } from '../src/components/CardView.tsx';
import { RoundSummary } from '../src/components/RoundSummary.tsx';
import { Rules } from '../src/components/SidePanel.tsx';
import { Table } from '../src/components/Table.tsx';
import { useStore } from '../src/state/store.ts';

const names = ['Ann', 'Bob', 'Cy'];
const config = defaultConfig(3);
const game: GameView = {
  viewer: 0,
  config,
  seats: names.map((name) => ({ id: name, name })),
  round: 0,
  dealer: 0,
  phase: { t: 'bidding', deadline: 0 },
  turnId: 1,
  scores: [0, 0, 0],
  history: [],
  hand: [],
  handCounts: [1, 1, 1],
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
};
const show = (g: Partial<GameView> = {}) =>
  useStore.setState({
    view: {
      code: 'ABCDE',
      hostId: 'Ann',
      status: 'playing',
      members: [],
      config,
      paused: false,
      game: { ...game, ...g },
      you: { id: 'Ann', seat: 0, muted: [] },
    } as RoomView,
  });

afterEach(cleanup);

describe('round starter', () => {
  it('marks the seat left of the dealer and names them in the centre', () => {
    show();
    const { container } = render(<Table />);
    const bob = screen.getByRole('group', { name: 'Bob' });
    expect(within(bob).getByRole('img', { name: 'Leads this trick' })).toBeTruthy();
    expect(screen.getAllByRole('img', { name: 'Leads this trick' })).toHaveLength(1);
    expect(container.querySelector('.round-starter')?.textContent).toBe('Bob starts this round');
  });
  it('says "You" to the starter, and drops the message after the first trick', () => {
    show({ dealer: 2 });
    const { container, rerender } = render(<Table />);
    expect(container.querySelector('.round-starter')?.textContent).toBe('You start this round');
    const done = { leader: 0, plays: [], done: true, winner: 1 };
    show({
      dealer: 2,
      phase: { t: 'playing', turn: 1, deadline: 0 },
      tricks: [done, { leader: 1, plays: [], done: false, winner: null }],
    });
    rerender(<Table />);
    expect(container.querySelector('.round-starter')).toBeNull();
  });
});

describe('seat flags', () => {
  const flagged = (name: string) =>
    screen
      .queryAllByRole('img', { name })
      .map((flag) => flag.closest('[role="group"]')?.getAttribute('aria-label'));

  it('moves the lead flag to whoever opens the trick', () => {
    show({
      phase: { t: 'playing', turn: 2, deadline: 0 },
      tricks: [
        { leader: 1, plays: [], done: true, winner: 2 },
        { leader: 2, plays: [], done: false, winner: null },
      ],
    });
    render(<Table />);
    expect(flagged('Leads this trick')).toEqual(['Cy']);
  });
  it('gives the trophy to a sole top score only', () => {
    show({ scores: [20, 40, 10] });
    const { rerender } = render(<Table />);
    expect(flagged('Top score')).toEqual(['Bob']);
    show({ scores: [40, 40, 10] });
    rerender(<Table />);
    expect(flagged('Top score')).toEqual([]);
  });
});

describe('abandon ship', () => {
  it('asks first, then leaves', () => {
    let left = 0;
    useStore.setState({ leave: () => void left++ });
    show();
    render(<Table />);
    fireEvent.click(screen.getByRole('button', { name: 'Abandon ship' }));
    expect(left).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Leave the game' }));
    expect(left).toBe(1);
  });
});

describe('round summary', () => {
  const result = (round: number) => ({ round, handSize: 1, seats: [] });
  it('does not promise another round after the last one', () => {
    const last = config.handSizes.length - 1;
    const { rerender } = render(
      <RoundSummary g={{ ...game, history: [result(0)] }} onClose={() => {}} />,
    );
    expect(screen.getByText(/next round starts/)).toBeTruthy();
    rerender(<RoundSummary g={{ ...game, history: [result(last)] }} onClose={() => {}} />);
    expect(screen.queryByText(/next round starts/)).toBeNull();
    expect(screen.getByText(/Final scores/)).toBeTruthy();
  });
});

describe('Tigress ribbon', () => {
  const tigress = [...CARDS].find(([, k]) => k.kind === 'tigress')![0];
  it('says what the Tigress was played as, and nothing while it is in hand', () => {
    for (const as of ['pirate', 'escape'] as const) {
      const { container } = render(<CardView card={tigress} as={as} />);
      expect(container.querySelector('.ribbon')?.textContent).toBe(as);
      cleanup();
    }
    expect(render(<CardView card={tigress} />).container.querySelector('.ribbon')).toBeNull();
  });
});

describe('winning card glow', () => {
  it('has a colour for every card in the deck', () => {
    const css = readFileSync('apps/web/src/styles.css', 'utf8');
    for (const id of CARDS.keys()) {
      const { container } = render(<CardView card={id} highlight />);
      const glow = container.querySelector('.card.highlight')?.getAttribute('data-glow');
      expect(css).toContain(`[data-glow='${glow}']`);
      cleanup();
    }
  });
});

describe('rules sections', () => {
  const off = () => screen.queryAllByText('not in this game').length;
  it('are closed at first and mark what the room has switched off', () => {
    show();
    const { container } = render(<Rules />);
    const sections = [...container.querySelectorAll('details')];
    expect(sections).toHaveLength(3);
    expect(sections.every((d) => !d.open)).toBe(true);
    expect(off()).toBe(5); // pirate skills, Tigress, Loot, Kraken, White Whale
  });
  it('marks nothing when everything is on', () => {
    show({
      config: {
        ...config,
        pirateAbilities: true,
        cards: { tigress: true, loot: true, kraken: true, whale: true },
      },
    });
    render(<Rules />);
    expect(off()).toBe(0);
  });
});
