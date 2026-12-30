// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultConfig } from '@skull-king/engine';
import type { RoomView, ServerMessage } from '@skull-king/protocol';
import { Table } from '../src/components/Table.tsx';
import { BUBBLES, SHEET } from '../src/layout.ts';
import { playCue } from '../src/sound.ts';
import { NOTICE_MS, useStore } from '../src/state/store.ts';

vi.mock('../src/sound.ts', async (original) => ({
  ...(await original<typeof import('../src/sound.ts')>()),
  playCue: vi.fn(),
}));

const names = ['Ann', 'Bob', 'Cy'];
const config = defaultConfig(3);
const screenIs = (kind: 'phone' | 'computer') =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: kind === 'phone' ? query === SHEET : query === BUBBLES,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

let seq = 0;
const say = (from: string, text: string) =>
  act(() =>
    useStore.getState().handle({
      type: 'event',
      seq: ++seq,
      payload: { e: 'chat', from, name: from, avatar: 'rosie', text, at: 0 },
    } as unknown as ServerMessage),
  );
const tab = () => screen.getByRole('tab', { name: /^Chat/ });
const line = () => document.querySelector('.said-line');
const bubble = () => document.querySelector('.bubble');

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(playCue).mockClear();
  localStorage.clear();
  seq = 0;
  useStore.setState({
    chat: [],
    unread: 0,
    notice: null,
    notify: true,
    seq: 0,
    desynced: false,
    view: {
      code: 'ABCDE',
      hostId: 'Ann',
      status: 'playing',
      members: names.map((name, seat) => ({
        id: name,
        name,
        avatar: 'rosie',
        connected: true,
        seat,
        ...(name === 'Cy' && { bot: 'easy' }),
      })),
      config,
      paused: false,
      game: {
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
        hasBid: [true, false, false],
        wagers: [0, 0, 0],
        loads: [null, null, null],
        hasLoaded: [false, false, false],
        peek: null,
        drawn: [],
        tricks: [],
        legal: [],
        ranks: null,
      },
      you: { id: 'Ann', seat: 0, muted: [] },
    } as unknown as RoomView,
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('chat notices', () => {
  it('show a line on a phone for a moment, and a count until the chat is opened', () => {
    screenIs('phone');
    render(<Table />);
    say('Bob', 'ahoy');
    expect(line()?.textContent).toBe('Bob: ahoy');
    expect(bubble()).toBeNull();
    expect(tab().getAttribute('aria-label')).toBe('Chat, 1 unread');
    act(() => vi.advanceTimersByTime(NOTICE_MS));
    expect(line()).toBeNull();
    expect(tab().textContent).toBe('Chat1');
    fireEvent.click(tab());
    expect(tab().textContent).toBe('Chat');
  });
  it('give each new message its full time', () => {
    screenIs('phone');
    render(<Table />);
    say('Bob', 'one');
    act(() => vi.advanceTimersByTime(NOTICE_MS - 100));
    say('Bob', 'two');
    act(() => vi.advanceTimersByTime(NOTICE_MS - 100));
    expect(line()?.textContent).toBe('Bob: two');
  });
  it('open the chat when tapped, and stay away while it is on screen', () => {
    screenIs('phone');
    render(<Table />);
    say('Bob', 'ahoy');
    fireEvent.click(line()!);
    expect(tab().getAttribute('aria-selected')).toBe('true');
    expect(document.querySelector('.side.open')).toBeTruthy();
    say('Bob', 'again');
    expect(line()).toBeNull();
    expect(tab().textContent).toBe('Chat');
    // Folded away with the chat still chosen, it is no longer being read.
    fireEvent.click(tab());
    say('Bob', 'still there?');
    expect(line()).toBeTruthy();
    expect(tab().textContent).toBe('Chat1');
  });
  it('hang on the speaker’s seat on a computer', () => {
    screenIs('computer');
    render(<Table />);
    say('Bob', 'ahoy');
    expect(line()).toBeNull();
    expect(bubble()?.closest('.seat')?.getAttribute('aria-label')).toBe('Bob');
    fireEvent.click(bubble()!);
    expect(screen.getByLabelText('Chat message')).toBeTruthy();
    expect(bubble()).toBeNull();
  });
  it('ignore your own messages, and do not count what bots say', () => {
    screenIs('phone');
    render(<Table />);
    say('Ann', 'mine');
    expect(line()).toBeNull();
    say('Cy', 'arr');
    expect(line()?.textContent).toBe('Cy: arr');
    expect(tab().textContent).toBe('Chat');
  });
  it('stop, sound included, when switched off, and stay off', () => {
    screenIs('phone');
    render(<Table />);
    say('Bob', 'ahoy');
    expect(vi.mocked(playCue).mock.calls).toEqual([['chat']]);
    fireEvent.click(tab());
    fireEvent.click(screen.getByRole('switch', { name: 'Notify me' }));
    fireEvent.click(tab());
    say('Bob', 'hello?');
    expect(line()).toBeNull();
    expect(tab().textContent).toBe('Chat');
    expect(playCue).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('sk:chat-notify')).toBe('off');
    fireEvent.click(tab());
    expect(screen.getByText('hello?')).toBeTruthy();
  });
});
