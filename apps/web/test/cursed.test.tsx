// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CURSED_CARDS,
  cursedCard as c,
  cursedSeas,
  defaultConfig,
  type GameView,
  type PlayedCard,
} from '@skull-king/engine';
import type { RoomView, WireEvent } from '@skull-king/protocol';
import { CARD_RULES, listed, searchRules } from '../src/cardRules.ts';
import { cardLabel } from '../src/cards.ts';
import { AbilityPanel } from '../src/components/Ability.tsx';
import { Lobby } from '../src/components/Lobby.tsx';
import { RoundSummary, yourMove } from '../src/components/RoundSummary.tsx';
import { Rules } from '../src/components/Rules.tsx';
import { Table } from '../src/components/Table.tsx';
import { seatDeadline } from '../src/hooks.ts';
import { cueFor } from '../src/sound.ts';
import { describeAll, logText } from '../src/state/log.ts';
import { useStore } from '../src/state/store.ts';

const names = ['Ann', 'Bob', 'Cy', 'Dee'];
const config = { ...defaultConfig(4), cursed: cursedSeas(true) };
const game = (over: Partial<GameView> = {}): GameView =>
  ({
    viewer: 0,
    config,
    seats: names.map((name) => ({ id: name, name })),
    round: 4,
    dealer: 3,
    phase: { t: 'playing', turn: 1, deadline: 0 },
    turnId: 1,
    scores: [0, 0, 0, 0],
    history: [],
    hand: [1, 20],
    handCounts: [2, 3, 3, 3],
    bids: [1, 2, 0, 1],
    hasBid: [true, true, true, true],
    wagers: [0, 0, 0, 0],
    loads: [null, null, null, null],
    hasLoaded: [false, false, false, false],
    peek: null,
    drawn: [],
    tricks: [],
    legal: [],
    ranks: null,
    ...over,
  }) as GameView;
const room = (g: GameView | null, over: Partial<RoomView> = {}) =>
  ({
    code: 'ABCDE',
    hostId: 'Ann',
    status: g ? 'playing' : 'lobby',
    members: names.map((name, seat) => ({
      ...{ id: name, name, avatar: 'rosie', ready: true, connected: true, away: false, seat },
    })),
    config,
    paused: false,
    game: g,
    you: { id: 'Ann', seat: 0, muted: [] },
    ...over,
  }) as unknown as RoomView;
const table = (plays: PlayedCard[], over = {}) => [
  { leader: 0, plays, done: false, winner: null, ...over },
];

let sent: unknown[][] = [];
beforeEach(() => {
  sent = [];
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  useStore.setState({
    view: null,
    seq: 0,
    desynced: false,
    log: [],
    chat: [],
    toasts: [],
    send: ((...a: unknown[]) => sent.push(a)) as never,
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const show = (g: GameView) => {
  useStore.setState({ view: room(g) });
  return render(<AbilityPanel g={g} />);
};
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('Cursed Seas in the lobby', () => {
  const lobby = (cursed: object | undefined, over: Partial<RoomView> = {}) => {
    const view = room(null, { config: { ...config, cursed } as never, ...over });
    useStore.setState({ view });
    render(<Lobby />);
    return screen.getByRole('checkbox', { name: 'All Cursed Seas cards' }) as HTMLInputElement;
  };
  const cardBox = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement;
  const note = () => screen.getByText('Cursed Seas').parentElement?.textContent;

  it('is a section of its own, all off in a room that has never heard of it', () => {
    const all = lobby(undefined);
    expect([all.checked, all.indeterminate]).toEqual([false, false]);
    expect(note()).toContain('0 of 13 cards');
    for (const card of CURSED_CARDS) expect(cardBox(cardLabel(c(card))).checked).toBe(false);
  });
  it('turns the whole set on at once, and leaves the special cards alone', () => {
    fireEvent.click(lobby(cursedSeas(false)));
    const [type, payload] = sent[0] as [string, { config: Record<string, unknown> }];
    expect(type).toBe('setConfig');
    expect(payload.config.cursed).toEqual(cursedSeas(true));
    expect(payload.config.cards).toEqual(config.cards);
  });
  it('turns one card on, and shows the switch as mixed', () => {
    const all = lobby({ hydra: true });
    expect([all.checked, all.indeterminate]).toEqual([false, true]);
    expect(note()).toContain('1 of 13 cards');
    fireEvent.click(cardBox('Fog Bank'));
    expect(sent[0]![1]).toMatchObject({
      config: { cursed: { ...cursedSeas(false), hydra: true, fogBank: true } },
    });
  });
  it('is on when every card is, and only the host may touch it', () => {
    const all = lobby(cursedSeas(true), { hostId: 'Bob' });
    expect([all.checked, all.indeterminate, all.disabled]).toEqual([true, false, true]);
    expect(cardBox('Ghost Ship').disabled).toBe(true);
  });
});

describe('Cursed Seas in the rules', () => {
  const some = { ...config, cursed: { hydra: true } };
  it('lists and finds only the cards that are on', () => {
    const cursed = (rules: typeof CARD_RULES) => rules.map((r) => r.id).filter((id) => id in all);
    const all = cursedSeas(true);
    expect(cursed(listed(CARD_RULES, some))).toEqual(['hydra']);
    expect(cursed(listed(CARD_RULES, config))).toHaveLength(13);
    expect(searchRules('fog bank', some)).toEqual([]);
    expect(searchRules('hydra', some)[0]?.id).toBe('hydra');
    expect(searchRules('fog bank', config)[0]?.id).toBe('fogBank');
  });
  it('still marks the older cards that are off instead of leaving them out', () => {
    useStore.setState({ view: room(null, { config: some as never }) });
    render(<Rules />);
    expect(screen.getByText('Kraken', { selector: '.rule-name' })).toBeTruthy();
    expect(screen.getByText('The Hydra', { selector: '.rule-name' })).toBeTruthy();
    expect(screen.queryByText('Fog Bank', { selector: '.rule-name' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Search the cards'), { target: { value: 'fog bank' } });
    expect(screen.getByText(/No card matches/)).toBeTruthy();
  });
});

describe('choices in the middle of a trick', () => {
  it('Navigator: names a suit', () => {
    const tricks = table([{ seat: 0, card: c('navigator') }]);
    show(game({ tricks, phase: { t: 'choice', card: 'navigator', actor: 0, deadline: 0 } }));
    expect(button('Choose a suit').disabled).toBe(true);
    fireEvent.click(button('Map'));
    fireEvent.click(button('Name Map'));
    expect(sent).toEqual([['choose', { payload: { choice: 'navigator', suit: 'map' } }]]);
  });
  it('Siren: offers only those yet to play', () => {
    const tricks = table([
      { seat: 3, card: 2 },
      { seat: 0, card: c('siren') },
    ]);
    show(game({ tricks, phase: { t: 'choice', card: 'siren', actor: 0, deadline: 0 } }));
    expect(screen.queryByRole('button', { name: /^Dee/ })).toBeNull();
    fireEvent.click(button(/^Cy/));
    fireEvent.click(button('Call Cy'));
    expect(sent).toEqual([['choose', { payload: { choice: 'siren', target: 2 } }]]);
  });
  it('Lookout: shows the card seen, with its rule, until done', () => {
    show(game({ phase: { t: 'look', actor: 0, target: 1, deadline: 0 }, peeked: 73 }));
    expect(screen.getByRole('img', { name: 'Kraken' })).toBeTruthy();
    expect(screen.getByText(/Nobody wins the trick/)).toBeTruthy();
    fireEvent.click(button('Done'));
    expect(sent).toEqual([['choose', { payload: { choice: 'look' } }]]);
  });
  it('Under the Table: picks a card, then waits for the other', () => {
    const phase = { t: 'swap', actor: 1, target: 0, deadline: 5 } as const;
    const g = game({ phase, picked: [false, true, false, false] });
    show(g);
    expect(screen.getByText(/Bob has picked/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Chest 6' }));
    fireEvent.click(button('Give Chest 6'));
    expect(sent).toEqual([['choose', { payload: { choice: 'swap', card: 20 } }]]);
    expect(yourMove(g)).toMatch(/swap/);
    expect(seatDeadline(g, 0)).toBe(5);
    expect(seatDeadline(g, 1)).toBeNull();
    cleanup();
    show(game({ phase, picked: [true, false, false, false] }));
    expect(screen.getByText(/waiting for Bob to pick/)).toBeTruthy();
  });
  it('tells the others who is involved, and nothing else', () => {
    show(game({ phase: { t: 'look', actor: 1, target: 0, deadline: 0 }, peeked: null }));
    expect(screen.getByText(/Bob is looking at a card of you/)).toBeTruthy();
    cleanup();
    show(game({ phase: { t: 'swap', actor: 1, target: 2, deadline: 0 } }));
    expect(screen.getByText(/Bob and Cy are swapping a card/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('sounds for whoever has to choose', () => {
    const cue = (phase: object) =>
      cueFor(room(game()), { e: 'phaseChanged', phase, turnId: 1 } as unknown as WireEvent);
    expect(cue({ t: 'swap', actor: 1, target: 0, deadline: 0 })).toBe('turn');
    expect(cue({ t: 'choice', card: 'siren', actor: 1, deadline: 0 })).toBeNull();
    expect(cue({ t: 'look', actor: 0, target: 1, deadline: 0 })).toBe('turn');
  });
});

describe('Cursed Seas cards on the table', () => {
  const see = (g: GameView) => {
    useStore.setState({ view: room(g) });
    return render(<Table />);
  };
  it('lie face down for all but whoever played them, and nothing leads meanwhile', () => {
    const plays = [
      { seat: 3, card: c('fogBank') },
      { seat: 0, card: 14 },
      { seat: 1, card: 0 },
    ];
    const { container } = see(game({ tricks: table(plays) }));
    expect(screen.getByLabelText('Parrot 14, face down')).toBeTruthy();
    expect(screen.getByLabelText('Face-down card').tagName).toBe('DIV'); // no rule to open
    expect(container.querySelector('.highlight')).toBeNull();
  });
  it('say what was named and open their rule', () => {
    see(game({ tricks: table([{ seat: 0, card: c('navigator'), suit: 'roger' }]) }));
    fireEvent.click(screen.getByLabelText('The Navigator, Jolly Roger'));
    const rule = screen.getByRole('dialog', { name: 'The Navigator: rule' });
    expect(within(rule).getByText(/you name the suit/)).toBeTruthy();
  });
  it('say what they did once the trick is over', () => {
    const plays = [
      { seat: 0, card: 14 },
      { seat: 1, card: c('powderKeg') },
      { seat: 2, card: c('hydra') },
      { seat: 3, card: 3 },
    ];
    see(game({ tricks: table(plays, { done: true, winner: 3, worth: 2 }) }));
    expect(screen.getByText('Dee wins the trick')).toBeTruthy();
    expect(screen.getByLabelText('Parrot 14, destroyed')).toBeTruthy();
    expect(screen.getByText('The Hydra: it counts as two')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Dee' }).textContent).toContain('won 2');
  });
});

describe('Cursed Seas in the log and the scores', () => {
  const view = room(game({ tricks: table([{ seat: 3, card: 2 }]) }));
  const text = (e: object) => describeAll(view, e as WireEvent).map(logText);
  it('tells what everyone may know', () => {
    expect(text({ e: 'cardHidden', seat: 1 })).toEqual([]);
    const plays = [
      { seat: 0, card: c('fogBank') },
      { seat: 1, card: 14 },
      { seat: 2, card: 67, as: 'pirate' },
    ];
    expect(text({ e: 'cardsRevealed', trick: 0, plays })).toEqual([
      'Bob played Parrot 14',
      'Cy played Tigress (as pirate)',
    ]);
    expect(text({ e: 'cardsSwapped', seat: 0, target: 1 })).toEqual(['Ann and Bob swapped a card']);
    expect(text({ e: 'playerChosen', seat: 0, card: 'siren', target: 1 })).toEqual([
      'Ann has the Siren call Bob',
    ]);
    expect(text({ e: 'trickStolen', trick: 0, from: 1, seat: 2 })).toEqual([
      'The Ghost Ship takes trick 1 from Bob to Cy',
    ]);
  });
  it('points out a change to your own hand or bid', () => {
    useStore.setState({ view });
    const { handle } = useStore.getState();
    const events = [
      { e: 'ownSwap', seat: 0, other: 1, gave: 1, got: 68, to: 0 },
      { e: 'handReceived', seat: 0, cards: [5, 6], to: 0 },
      { e: 'bidsPassed', bids: [3, 0, 1, 1] },
    ];
    events.forEach((payload, i) =>
      handle({ v: 1, type: 'event', seq: i + 1, payload } as unknown as Parameters<
        typeof handle
      >[0]),
    );
    expect(useStore.getState().toasts.map((t) => t.text)).toEqual([
      'You gave Parrot 1 and got Skull King',
      'The Maelstrom: you now hold the hand of Dee',
      'Davy Jones’ Ledger: your bid is now 3',
    ]);
    expect(useStore.getState().view?.game).toMatchObject({ hand: [5, 6], bids: [3, 0, 1, 1] });
  });
  it('says when a Message in a Bottle saved a miss', () => {
    const seat = { bid: 1, won: 1, base: 20, bonus: 0, wager: 0, total: 20, bonuses: [] };
    const saved = { ...seat, won: 0, base: 0, total: 0, bottle: true as const };
    const history = [{ round: 4, handSize: 5, seats: [saved, seat, seat, seat] }];
    const g = game({ history });
    useStore.setState({ view: room(g) });
    render(<RoundSummary g={g} onClose={() => {}} />);
    expect(screen.getAllByText('saved by a Message in a Bottle')).toHaveLength(1);
  });
});
