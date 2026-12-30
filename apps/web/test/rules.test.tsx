// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARDS, defaultConfig, type GameView } from '@skull-king/engine';
import type { RoomView, ServerMessage } from '@skull-king/protocol';
import { CARD_RULES, PIRATE_SKILLS, ruleOf, searchRules } from '../src/cardRules.ts';
import { artId } from '../src/cards.ts';
import { Home } from '../src/components/Home.tsx';
import { Rules } from '../src/components/Rules.tsx';
import { Table } from '../src/components/Table.tsx';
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
  hand: [1, 62],
  handCounts: [2, 1, 1],
  bids: [0, 0, 0],
  hasBid: [true, true, true],
  wagers: [0, 0, 0],
  loads: [null, null, null],
  hasLoaded: [false, false, false],
  peek: null,
  drawn: [],
  tricks: [{ leader: 1, plays: [{ seat: 1, card: 73 }], done: false, winner: null }],
  legal: [1, 62],
  ranks: null,
} as unknown as GameView;
const view = {
  code: 'ABCDE',
  members: [],
  config: game.config,
  paused: false,
  game,
  you: { id: 'Ann', seat: 0, muted: [] },
} as unknown as RoomView;

let sent: unknown[][] = [];
beforeEach(() => {
  sent = [];
  history.replaceState(null, '', '/');
  localStorage.clear();
  useStore.setState({
    view: null,
    status: 'open',
    log: [],
    chat: [],
    toasts: [],
    send: ((...a: unknown[]) => sent.push(a)) as never,
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('card rules', () => {
  it('has a rule for every card, with that card’s picture among its art', () => {
    for (const [id, kind] of CARDS) {
      const { rule, skill } = ruleOf(id);
      expect(rule.effect).toBeTruthy();
      if (kind.kind === 'pirate') expect(skill?.art).toEqual([artId(id)]);
      else expect(skill).toBeUndefined();
      // Suits, Escapes and Loot show one picture for all of theirs.
      if (!['number', 'escape', 'loot'].includes(kind.kind)) expect(rule.art).toContain(artId(id));
    }
  });
  it('shows each suit by its 14', () => {
    for (const [id, k] of CARDS)
      if (k.kind === 'number' && k.value === 14) expect(ruleOf(id).rule.art).toEqual([artId(id)]);
  });
  it('is found by name first, then by effect, whatever the accents', () => {
    expect(searchRules('kraken')[0]?.id).toBe('kraken');
    expect(searchRules('roatan').map((r) => r.id)).toEqual(['rascal']);
    expect(searchRules("d'laney").map((r) => r.id)).toEqual(['rosie']);
    expect(searchRules('  undealt CARDS ').map((r) => r.id)).toEqual(['bendt']);
    expect(searchRules('zebra')).toEqual([]);
  });
  it('names every row, and swaps the sections for the matches while searching', () => {
    render(<Rules />);
    for (const { name } of [...CARD_RULES, ...PIRATE_SKILLS])
      expect(screen.getByText(name, { selector: '.rule-name' })).toBeTruthy();
    // With no room there is nothing to be switched off.
    expect(screen.queryByText('not in this game')).toBeNull();
    const box = screen.getByLabelText('Search the cards');
    fireEvent.change(box, { target: { value: 'loot' } });
    expect(screen.getByText('General').closest('[hidden]')).not.toBeNull();
    fireEvent.change(box, { target: { value: 'zebra' } });
    expect(screen.getByText(/No card matches/)).toBeTruthy();
    fireEvent.change(box, { target: { value: '' } });
    expect(screen.getByText('General').closest('[hidden]')).toBeNull();
  });
});

describe('a rule opened from its card', () => {
  const rule = (name: string) => screen.queryByRole('dialog', { name: `${name}: rule` });
  const press = (el: Element, type: string, x = 0) =>
    fireEvent(
      el,
      new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x }) as Event,
    );
  beforeEach(() => {
    vi.useFakeTimers();
    useStore.setState({ view });
    render(<Table />);
  });

  it('opens with a tap on the table', () => {
    fireEvent.click(screen.getByLabelText('Kraken'));
    expect(within(rule('Kraken')!).getByText(/Nobody wins the trick/)).toBeTruthy();
    fireEvent.click(rule('Kraken')!);
    expect(rule('Kraken')).toBeNull();
  });
  it('opens by holding a card in hand, without playing it', () => {
    const card = screen.getByLabelText('Pirate Rosie');
    press(card, 'pointerdown');
    act(() => vi.advanceTimersByTime(500));
    expect(within(rule('Pirate Rosie')!).getByText(/Choose who leads/)).toBeTruthy();
    press(card, 'pointerup');
    fireEvent.click(card, { detail: 1 });
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByText('Close'));
    press(card, 'pointerdown');
    press(card, 'pointerup');
    fireEvent.click(card, { detail: 1 });
    expect(sent).toEqual([['play', { card: 62 }]]);
  });
  it('does not open while the hand is swiped', () => {
    const card = screen.getByLabelText('Parrot 1');
    press(card, 'pointerdown');
    press(card, 'pointermove', 30);
    act(() => vi.advanceTimersByTime(500));
    expect(rule('Parrot 1')).toBeNull();
  });
  it('opens with a right click or the ? key', () => {
    const card = screen.getByLabelText('Parrot 1');
    fireEvent.contextMenu(card);
    expect(rule('Parrot 1')).not.toBeNull();
    fireEvent.click(rule('Parrot 1')!);
    card.focus();
    fireEvent.keyDown(card, { key: '?' });
    expect(rule('Parrot 1')).not.toBeNull();
    expect(sent).toEqual([]);
  });
});

describe('invitation link', () => {
  it('asks only for a name, and joins that room', () => {
    history.replaceState(null, '', '/#k7qxy');
    render(<Home />);
    expect(screen.queryByText('Create room')).toBeNull();
    expect(screen.queryByLabelText('Room code')).toBeNull();
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    fireEvent.click(screen.getByText('Join'));
    expect(sent).toEqual([]); // no name yet
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: ' Ann ' } });
    fireEvent.click(screen.getByText('Join'));
    expect(sent).toEqual([['joinRoom', { code: 'K7QXY', name: 'Ann' }]]);
  });
  it('gives way to the title, and leaves the address with it', () => {
    history.replaceState(null, '', '/#K7QXY');
    render(<Home />);
    fireEvent.click(screen.getByText('Back to title'));
    expect(screen.getByText('Create room')).toBeTruthy();
    expect(location.hash).toBe('');
  });
  it('is noticed when pasted into an open tab', () => {
    render(<Home />);
    history.replaceState(null, '', '/#K7QXY');
    fireEvent(window, new Event('hashchange'));
    expect(screen.getByRole('heading', { name: 'Join room K7QXY' })).toBeTruthy();
  });
  it('is not what is left in the address by a room you were in', () => {
    const { handle } = useStore.getState();
    const gone: ServerMessage[] = [
      { v: 1, type: 'snapshot', payload: { view: null } } as unknown as ServerMessage,
      { v: 1, type: 'event', seq: 1, payload: { e: 'roomClosed' } } as unknown as ServerMessage,
    ];
    for (const msg of gone) {
      useStore.setState({ view, seq: 0, desynced: false });
      history.replaceState(null, '', '/#ABCDE');
      handle(msg);
      expect(useStore.getState().view).toBeNull();
      expect(location.hash).toBe('');
    }
    // Before any room, though, it is an invitation.
    history.replaceState(null, '', '/#ABCDE');
    handle(gone[0]!);
    expect(location.hash).toBe('#ABCDE');
  });
});
