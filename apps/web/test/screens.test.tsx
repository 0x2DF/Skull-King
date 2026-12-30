// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameView } from '@skull-king/engine';
import type { RoomView } from '@skull-king/protocol';
import { AbilityPanel } from '../src/components/Ability.tsx';
import { Final } from '../src/components/Final.tsx';
import { Home } from '../src/components/Home.tsx';
import { Lobby } from '../src/components/Lobby.tsx';
import { RoundSummary } from '../src/components/RoundSummary.tsx';
import { Table } from '../src/components/Table.tsx';
import { useStore } from '../src/state/store.ts';

const config = {
  scoring: 'classic' as const,
  cards: { tigress: false, loot: false, kraken: false, whale: false },
  pirateAbilities: false,
  cannon: false,
  timeouts: { bidMs: 30000, playMs: 20000, abilityMs: 20000 },
};
const result = (round: number) => ({
  round,
  handSize: 1,
  seats: [
    { bid: 1, won: 1, base: 20, bonus: 0, wager: 0, total: 20, bonuses: [] },
    { bid: 0, won: 1, base: -10, bonus: 0, wager: 0, total: -10, bonuses: [] },
    { bid: 0, won: 0, base: 10, bonus: 0, wager: 0, total: 10, bonuses: [] },
  ],
});
const game = (over: Partial<GameView> = {}): GameView => ({
  viewer: 0,
  config: { ...config, handSizes: [1, 2] },
  seats: [
    { id: 'a', name: 'Ann' },
    { id: 'b', name: 'Bob' },
    { id: 'c', name: 'Cy' },
  ],
  round: 1,
  dealer: 0,
  phase: { t: 'gameOver' },
  turnId: 9,
  scores: [40, -20, 20],
  history: [result(0), result(1)],
  hand: [],
  handCounts: [0, 0, 0],
  bids: [1, 0, 0],
  hasBid: [true, true, true],
  wagers: [0, 0, 0],
  loads: [null, null, null],
  hasLoaded: [false, false, false],
  peek: null,
  drawn: [],
  tricks: [],
  legal: [],
  ranks: [1, 3, 2],
  ...over,
});
const room = (over: Partial<RoomView> = {}): RoomView => ({
  code: 'ABCDE',
  hostId: 'a',
  status: 'lobby',
  members: ['a', 'b', 'c'].map((id, i) => ({
    id,
    name: ['Ann', 'Bob', 'Cy'][i] as string,
    avatar: (['bendt', 'harry', 'rosie'] as const)[i]!,
    ready: false,
    connected: true,
    away: false,
    seat: i,
  })),
  config,
  paused: false,
  game: null,
  you: { id: 'a', seat: 0, muted: [] },
  ...over,
});

const sent: [string, unknown][] = [];
beforeEach(() => {
  sent.length = 0;
  useStore.setState({
    view: null,
    status: 'open',
    log: [],
    chat: [],
    toasts: [],
    send: ((type: string, payload: unknown) => void sent.push([type, payload])) as never,
  });
});
afterEach(cleanup);

describe('Home', () => {
  it('creates and joins rooms with a name', () => {
    render(<Home />);
    const create = screen.getByText('Create room') as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: ' Ann ' } });
    fireEvent.click(create);
    expect(sent).toEqual([['createRoom', { name: 'Ann' }]]);
    fireEvent.change(screen.getByLabelText('Room code'), { target: { value: 'abcde' } });
    fireEvent.click(screen.getByText('Join'));
    expect(sent[1]).toEqual(['joinRoom', { code: 'ABCDE', name: 'Ann' }]);
  });
  it('spells the room code into tiles, tidying what was pasted', () => {
    const { container } = render(<Home />);
    const input = screen.getByLabelText('Room code') as HTMLInputElement;
    fireEvent.change(input, { target: { value: ' k7-qx y9 ' } });
    expect(input.value).toBe('K7QXY');
    expect([...container.querySelectorAll('.tiles span')].map((t) => t.textContent)).toEqual([
      ...'K7QXY',
    ]);
  });
  it('is disabled while disconnected', () => {
    useStore.setState({ status: 'closed' });
    localStorage.setItem('sk:name', 'Ann');
    render(<Home />);
    expect((screen.getByText('Create room') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Lobby', () => {
  it('lets only the host start, and only with 3 players', () => {
    useStore.setState({ view: room() });
    render(<Lobby />);
    const start = screen.getByText('Start game') as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    expect(screen.getByText(/Waiting for Bob, Cy to be ready/)).toBeTruthy();
    cleanup();
    useStore.setState({
      view: room({ members: room().members.map((m) => ({ ...m, ready: true })) }),
    });
    render(<Lobby />);
    const go = screen.getByText('Start game') as HTMLButtonElement;
    expect(go.disabled).toBe(false);
    fireEvent.click(go);
    expect(sent[0]).toEqual(['start', {}]);
    fireEvent.click(screen.getByRole('button', { name: 'Kick Bob' }));
    expect(sent[1]).toEqual(['kick', { playerId: 'b' }]);
  });
  it('shows a guest the waiting state and read-only settings', () => {
    useStore.setState({ view: room({ you: { id: 'b', seat: 1, muted: [] } }) });
    render(<Lobby />);
    expect((screen.getByText('Waiting for the host…') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText('Bidding time') as HTMLSelectElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /^Kick / })).toBeNull();
  });
  it('sends the whole config when the host changes a timeout', () => {
    useStore.setState({ view: room() });
    render(<Lobby />);
    // The third of the slider's four stops.
    fireEvent.change(screen.getByLabelText('Turn time'), { target: { value: '2' } });
    expect(sent[0]).toEqual([
      'setConfig',
      { config: { ...config, timeouts: { ...config.timeouts, playMs: 30000 } } },
    ]);
  });
  it('crowns the host and lets you swap your face for a free one', () => {
    useStore.setState({ view: room() });
    render(<Lobby />);
    expect(screen.getAllByRole('img', { name: 'Host' })).toHaveLength(1);
    // Only your own face can be clicked.
    fireEvent.click(screen.getByRole('button', { name: 'Change your face' }));
    const picker = screen.getByRole('group', { name: 'Choose your face' });
    expect(picker.querySelectorAll('button')).toHaveLength(7);
    expect(screen.queryByRole('button', { name: 'Harry' })).toBeNull(); // Bob wears it
    fireEvent.click(screen.getByRole('button', { name: 'Jolly Roger' }));
    expect(sent).toEqual([['setAvatar', { avatar: 'jolly-roger' }]]);
    expect(screen.queryByRole('group', { name: 'Choose your face' })).toBeNull();
  });
  it('shows each sender’s face in the chat, even one who has left', () => {
    useStore.setState({
      view: room(),
      chat: [
        { from: 'b', name: 'Bob', avatar: 'alyra', text: 'ahoy', at: 1 },
        { from: 'gone', name: 'Dee', avatar: 'sirena', text: 'bye', at: 2 },
      ],
    });
    const { container } = render(<Lobby />);
    const faces = [...container.querySelectorAll<HTMLElement>('.chat .portrait')];
    // Bob's face as it is now, then the one Dee left with.
    expect(faces.map((f) => f.style.backgroundImage)).toEqual([
      'url("/avatars/harry.webp")',
      'url("/avatars/sirena.webp")',
    ]);
  });
  it('needs 3 players to start', () => {
    useStore.setState({ view: room({ members: room().members.slice(0, 2) }) });
    render(<Lobby />);
    expect((screen.getByText('Start game') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Final and summary', () => {
  it('ranks players and draws the chart', () => {
    useStore.setState({ view: room({ status: 'finished', game: game() }) });
    const { container } = render(<Final />);
    const names = [...container.querySelectorAll('.ranking .name')].map((n) => n.textContent);
    expect(names).toEqual(['Ann', 'Cy', 'Bob']);
    expect(container.querySelectorAll('polyline')).toHaveLength(3);
    expect(screen.getByRole('heading', { name: 'Score board' })).toBeTruthy();
    expect(container.querySelectorAll('.ranking .portrait')).toHaveLength(3);
    expect(container.querySelectorAll('.legend .portrait')).toHaveLength(3);
    const marks = (kind: string) =>
      [...container.querySelectorAll(`.${kind}-marker`)].map((m) => Number(m.textContent));
    expect(marks('round')).toEqual([0, 1, 2]);
    const points = marks('point');
    expect(points).toContain(0);
    expect(points).toEqual([...points].sort((a, b) => a - b));
    fireEvent.click(screen.getByText('Back to home'));
    expect(useStore.getState().view).toBeNull();
  });
  it('shows round results with totals', () => {
    render(<RoundSummary g={game({ phase: { t: 'roundEnd' } })} onClose={() => {}} />);
    expect(screen.getByText('Round 2 scores')).toBeTruthy();
    expect(screen.getByText('+20')).toBeTruthy();
    expect(screen.getAllByText('-10').length).toBeGreaterThan(0);
  });
});

describe('Table', () => {
  it('folds the side panel away when the open tab is tapped again', () => {
    useStore.setState({ view: room({ status: 'playing', game: game() }) });
    render(<Table />);
    const toggle = screen.getByRole('button', { name: 'Side panel' });
    const chat = screen.getByRole('tab', { name: 'Chat' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(chat);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(chat.getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'Rules' })); // another tab: stays open
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'Rules' })); // same tab: folds away
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });
  it('shows the bid picker, then waits for the others', () => {
    vi.useFakeTimers();
    const g = game({
      phase: { t: 'bidding', deadline: Date.now() + 20000 },
      hand: [1, 2],
      handCounts: [2, 2, 2],
      bids: [null, null, null],
      hasBid: [false, false, false],
      ranks: null,
    });
    useStore.setState({ view: room({ status: 'playing', game: g }) });
    const { rerender } = render(<Table />);
    expect(screen.getByRole('group', { name: 'Place your bid' })).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Bid 2'));
    expect(sent.at(-1)).toEqual(['bid', { n: 2 }]);
    useStore.setState({
      view: room({ status: 'playing', game: { ...g, hasBid: [true, false, true] } }),
    });
    rerender(<Table />);
    expect(screen.getByText('Waiting for Bob…')).toBeTruthy();
    vi.useRealTimers();
  });
  it('only enables legal cards on your turn and asks how to play the Tigress', () => {
    const g = game({
      phase: { t: 'playing', turn: 0, deadline: Date.now() + 20000 },
      hand: [1, 67],
      legal: [1, 67],
      handCounts: [2, 2, 2],
      tricks: [{ leader: 0, plays: [], done: false, winner: null }],
      ranks: null,
    });
    useStore.setState({ view: room({ status: 'playing', game: g }) });
    render(<Table />);
    fireEvent.click(screen.getByLabelText('Parrot 1'));
    expect(sent.at(-1)).toEqual(['play', { card: 1 }]);
    fireEvent.click(screen.getByLabelText('Tigress'));
    fireEvent.click(screen.getByText('Escape'));
    expect(sent.at(-1)).toEqual(['play', { card: 67, as: 'escape' }]);
  });
  it('hides and shows the icons on the cards, and remembers the choice', () => {
    localStorage.removeItem('sk:card-icons');
    const g = game({ phase: { t: 'playing', turn: 0, deadline: 0 }, hand: [1, 15], ranks: null });
    useStore.setState({ view: room({ status: 'playing', game: g }) });
    const hidden = (c: HTMLElement) => c.querySelector('.table-screen.no-card-icons') !== null;
    const first = render(<Table />);
    const toggle = screen.getByRole('button', { name: 'Card icons' });
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(hidden(first.container)).toBe(false);
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(hidden(first.container)).toBe(true);
    cleanup();
    expect(hidden(render(<Table />).container)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Card icons' }));
    expect(localStorage.getItem('sk:card-icons')).toBe('on');
  });
  it('ignores clicks on cards that are not legal', () => {
    const g = game({
      phase: { t: 'playing', turn: 0, deadline: Date.now() + 20000 },
      hand: [1, 15],
      legal: [1],
      handCounts: [2, 2, 2],
      tricks: [{ leader: 0, plays: [], done: false, winner: null }],
      ranks: null,
    });
    useStore.setState({ view: room({ status: 'playing', game: g }) });
    render(<Table />);
    fireEvent.click(screen.getByLabelText('Chest 1'));
    expect(sent).toEqual([]);
  });
});

describe('Lobby: special cards and rules', () => {
  it('toggles cards, abilities and scoring, and picks a preset', () => {
    useStore.setState({ view: room() });
    render(<Lobby />);
    fireEvent.click(screen.getByLabelText('Loot'));
    expect(sent[0]).toEqual([
      'setConfig',
      { config: { ...config, cards: { ...config.cards, loot: true } } },
    ]);
    fireEvent.click(screen.getByLabelText('Pirate abilities'));
    expect(sent[1]).toEqual(['setConfig', { config: { ...config, pirateAbilities: true } }]);
    expect((screen.getByLabelText(/Cannonball/) as HTMLInputElement).disabled).toBe(true);
    fireEvent.change(screen.getByDisplayValue('Classic'), { target: { value: 'rascal' } });
    expect(sent[2]).toEqual(['setConfig', { config: { ...config, scoring: 'rascal' } }]);
    fireEvent.click(screen.getByRole('radio', { name: /Whirlpool/ }));
    expect(sent[3]).toEqual([
      'setConfig',
      { config: { ...config, handSizes: [9, 9, 7, 7, 5, 5, 3, 3, 1, 1] } },
    ]);
  });
  it('turns every special card on or off at once', () => {
    useStore.setState({ view: room() });
    render(<Lobby />);
    fireEvent.click(screen.getByLabelText('All special cards'));
    const cards = { tigress: true, loot: true, kraken: true, whale: true };
    expect(sent).toEqual([['setConfig', { config: { ...config, cards } }]]);
  });
  it('marks the readiness button and flips it', () => {
    useStore.setState({ view: room() });
    render(<Lobby />);
    const ready = screen.getByRole('button', { name: 'Toggle ready' });
    expect(ready.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(ready);
    expect(sent).toEqual([['ready', { ready: true }]]);
  });
  it('shows who is ready by the box, not by a word on screen', () => {
    const members = room().members.map((m) => ({ ...m, ready: m.id === 'b' }));
    useStore.setState({ view: room({ members }) });
    const { container } = render(<Lobby />);
    const rows = [...container.querySelectorAll('.members li')];
    expect(rows.map((r) => r.classList.contains('is-ready'))).toEqual([false, true, false]);
  });
  it('mutes from the crew list and from a chat line', () => {
    useStore.setState({
      view: room(),
      chat: [{ from: 'b', name: 'Bob', avatar: 'harry', text: 'ahoy', at: 0 }],
    });
    render(<Lobby />);
    const buttons = screen.getAllByRole('button', { name: 'Mute Bob' });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) fireEvent.click(button);
    expect(sent).toEqual([
      ['mute', { playerId: 'b', muted: true }],
      ['mute', { playerId: 'b', muted: true }],
    ]);
    expect(screen.queryByRole('button', { name: 'Mute Ann' })).toBeNull();
  });
  it('copies the invite link from beside the room code', () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    useStore.setState({ view: room() });
    render(<Lobby />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy invite link' }));
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/#ABCDE$/));
    vi.unstubAllGlobals();
  });
  it('lets only the host change them', () => {
    useStore.setState({ view: room({ you: { id: 'b', seat: 1, muted: [] } }) });
    render(<Lobby />);
    expect((screen.getByLabelText('Loot') as HTMLInputElement).disabled).toBe(true);
  });
});

describe('ability and cannon prompts', () => {
  const at = (phase: GameView['phase'], over: Partial<GameView> = {}) =>
    useStore.setState({
      view: room({ status: 'playing', game: game({ phase, handCounts: [2, 2, 2], ...over }) }),
    });

  const panel = () => render(<AbilityPanel g={useStore.getState().view!.game!} />);
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  const trick = (winner: number) => ({ leader: 0, plays: [], done: true, winner });

  it('asks every player for a load, then waits', () => {
    at({ t: 'cannon', deadline: 0 });
    const { unmount } = panel();
    press(/^Cannonball/);
    expect(sent).toEqual([]); // choosing is not final
    press('Load cannonball');
    expect(sent[0]).toEqual(['cannon', { load: 'cannonball' }]);
    unmount();
    at({ t: 'cannon', deadline: 0 }, { hasLoaded: [true, false, false] });
    panel();
    expect(screen.getByText(/Waiting for Bob, Cy/)).toBeTruthy();
  });
  it('shows what a Rascal wager wins and loses, and sends it once confirmed', () => {
    at({ t: 'wager', actor: 0, deadline: 0 });
    panel();
    expect(screen.getByText('Don’t bet')).toBeTruthy();
    // A bid of 1 is worth 20, or −10 when missed by one.
    press('Bet 20: +20 if you hit your bid, −20 if you miss. Round total +40 or −30');
    expect(sent).toEqual([]);
    press('Bet 20 points');
    expect(sent[0]).toEqual(['wager', { amount: 20 }]);
  });
  it('says so when a Rascal wager can no longer be won', () => {
    at({ t: 'wager', actor: 0, deadline: 0 }, { bids: [0, 1, 1], tricks: [trick(0)] });
    panel();
    expect(screen.getByText(/no longer win exactly 0/)).toBeTruthy();
  });
  it.each([
    [0, ['Keep 0', 'Raise to 1']],
    [1, ['Lower to 0', 'Keep 1', 'Raise to 2']],
    [3, ['Lower to 2', 'Keep 3', 'Raise to 4']],
    [4, ['Lower to 3', 'Keep 4']],
  ])("limits Harry's change by the cards dealt, not those left: bid %i", (bid, offered) => {
    // Round 4, with two cards left in hand.
    at(
      { t: 'bidAdjust', actor: 0, deadline: 0 },
      {
        config: { ...config, handSizes: [1, 2, 3, 4] },
        round: 3,
        handCounts: [2, 2, 2],
        bids: [bid, 1, 1],
      },
    );
    panel();
    const options = within(screen.getByRole('group', { name: 'Your bid' }));
    expect(
      options.getAllByRole('button').map((b) => b.querySelector('strong')?.textContent),
    ).toEqual(offered);
    press(`Keep my bid of ${bid}`);
    expect(sent[0]).toEqual(['ability', { payload: { ability: 'harry', delta: 0 } }]);
  });
  it("tells what each of Harry's bids still needs", () => {
    at(
      { t: 'bidAdjust', actor: 0, deadline: 0 },
      {
        config: { ...config, handSizes: [1, 2, 3, 4] },
        round: 3,
        bids: [2, 1, 1],
        tricks: [trick(0), trick(1)],
      },
    );
    panel();
    press(/^Lower to 1 ?Already there: win no more tricks/);
    press(/^Raise to 3 ?Win 2 of the last 2 tricks/);
    press('Change my bid to 3');
    expect(sent).toEqual([['ability', { payload: { ability: 'harry', delta: 1 } }]]);
  });
  it('lets Rosie choose the leader, numbering the players in playing order', () => {
    at({ t: 'ability', ability: 'rosie', actor: 0, deadline: 0 }, { tricks: [trick(0)] });
    const { unmount } = panel();
    expect(screen.getByText('Lead it yourself')).toBeTruthy();
    press('Cy, won 0 of 0, on target, plays number 3');
    expect(sent).toEqual([]);
    press('Ann (you), won 1 of 1, on target, plays number 2');
    press(/^Cy/);
    press('Let Cy lead');
    expect(sent[0]).toEqual(['ability', { payload: { ability: 'rosie', leader: 2 } }]);
    unmount();
  });
  it.each([
    [
      { t: 'ability', ability: 'rosie', actor: 1, deadline: 0 },
      'Rosie: Bob is choosing who leads…',
    ],
    [{ t: 'wager', actor: 1, deadline: 0 }, 'Rascal: Bob is betting on their bid…'],
  ] as const)('tells the others and spectators what is being decided', (phase, text) => {
    for (const viewer of [0, 'spectator'] as const) {
      at(phase, { viewer });
      const { unmount } = panel();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByText(text)).toBeTruthy();
      unmount();
    }
  });
  it('Bendt marks the new cards and discards exactly two chosen ones', () => {
    at(
      { t: 'ability', ability: 'bendt', actor: 0, deadline: 0 },
      { hand: [1, 2, 3, 4], drawn: [3, 4] },
    );
    panel();
    const drawn = within(screen.getByRole('group', { name: 'New cards' }));
    expect(drawn.getAllByRole('button').length).toBe(2);
    expect((screen.getByText('Choose 2 cards to discard') as HTMLButtonElement).disabled).toBe(
      true,
    );
    press('Parrot 1');
    press('Parrot 2');
    press('Parrot 2'); // taken back
    expect((screen.getByText('Choose 1 more card') as HTMLButtonElement).disabled).toBe(true);
    press('Parrot 4');
    press('Parrot 3'); // a third is ignored
    press('Discard Parrot 1 and Parrot 4');
    expect(sent).toEqual([['ability', { payload: { ability: 'bendt', discard: [1, 4] } }]]);
  });
  it('Juanita groups the undealt cards and gives the rule of a special one', () => {
    at(
      { t: 'ability', ability: 'juanita', actor: 0, deadline: 0 },
      { peek: [10, 11, 20, 57, 58, 68] },
    );
    panel();
    const specials = within(screen.getByRole('group', { name: 'Special cards' }));
    expect(specials.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Skull King',
      'Escape, 2 cards',
    ]);
    expect(screen.getByLabelText('Chest 6')).toBeTruthy();
    press('Skull King');
    expect(screen.getByText(/Beats numbers and pirates/)).toBeTruthy();
    press('Done');
    expect(sent[0]).toEqual(['ability', { payload: { ability: 'juanita' } }]);
  });
  it('warns inside the dialog when time is running out', () => {
    const hurry = () => document.querySelector('.skill-time.hurry') !== null;
    at({ t: 'wager', actor: 0, deadline: Date.now() + 15000 });
    const { unmount } = panel();
    expect(hurry()).toBe(false);
    unmount();
    at({ t: 'wager', actor: 0, deadline: Date.now() + 3000 });
    panel();
    expect(hurry()).toBe(true);
  });
});

describe('Lobby: bots', () => {
  const withBot = () =>
    room({
      members: [
        ...room().members,
        {
          id: 'bot:easy:1',
          name: 'Salty Pete',
          avatar: 'sirena' as const,
          ready: true,
          connected: true,
          away: false,
          seat: null,
          bot: 'easy' as const,
        },
      ],
    });
  it('lets the host add a bot of any level in one tap, and remove it', () => {
    useStore.setState({ view: withBot() });
    render(<Lobby />);
    for (const level of ['Easy', 'Medium', 'Hard'])
      fireEvent.click(screen.getByRole('button', { name: `Add ${level} bot` }));
    expect(sent).toEqual([
      ['addBot', { level: 'easy' }],
      ['addBot', { level: 'medium' }],
      ['addBot', { level: 'hard' }],
    ]);
    expect(screen.getByText(/Salty Pete \(bot, Easy\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Salty Pete' }));
    expect(sent[3]).toEqual(['kick', { playerId: 'bot:easy:1' }]);
  });
  it('does not offer bots to guests, and stops at 8 players', () => {
    useStore.setState({ view: withBot() });
    useStore.setState({ view: { ...withBot(), you: { id: 'b', seat: 1, muted: [] } } });
    render(<Lobby />);
    expect(screen.queryByRole('button', { name: /^Add .* bot$/ })).toBeNull();
    cleanup();
    const full = withBot();
    full.members = Array.from({ length: 8 }, (_, i) => ({ ...full.members[i % 4]!, id: `m${i}` }));
    full.hostId = 'm0';
    full.you = { id: 'm0', seat: 0, muted: [] };
    useStore.setState({ view: full });
    render(<Lobby />);
    expect(
      screen
        .getAllByRole('button', { name: /^Add .* bot$/ })
        .every((b) => (b as HTMLButtonElement).disabled),
    ).toBe(true);
  });
});
