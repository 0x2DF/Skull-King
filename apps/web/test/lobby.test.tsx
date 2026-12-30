// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultConfig } from '@skull-king/engine';
import type { RoomView, ServerMessage } from '@skull-king/protocol';
import { Lobby } from '../src/components/Lobby.tsx';
import { useStore } from '../src/state/store.ts';

const names = ['Ann', 'Bob', 'Cy'];
const screenIs = (phone: boolean) =>
  vi.stubGlobal('matchMedia', () => ({
    matches: phone,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

let seq = 0;
const say = (from: string, text: string) =>
  act(() =>
    useStore.getState().handle({
      type: 'event',
      seq: ++seq,
      payload: { e: 'chat', from, name: from, avatar: 'rosie', text },
    } as unknown as ServerMessage),
  );
const header = () => screen.getByRole('button', { name: /^Chat/ });
const isOpen = () => header().getAttribute('aria-expanded') === 'true';
const field = () => screen.queryByLabelText('Chat message');

beforeEach(() => {
  localStorage.clear();
  seq = 0;
  useStore.setState({
    chat: [],
    unread: 0,
    seq: 0,
    desynced: false,
    view: {
      code: 'ABCDE',
      hostId: 'Ann',
      status: 'lobby',
      members: names.map((name, seat) => ({
        id: name,
        name,
        avatar: 'rosie',
        ready: name !== 'Cy',
        connected: true,
        away: false,
        seat,
      })),
      config: defaultConfig(3),
      paused: false,
      game: null,
      you: { id: 'Ann', seat: 0, muted: [] },
    } as unknown as RoomView,
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('start button', () => {
  /** Whether the button comes before the crew, on screen and for a screen reader alike. */
  const startFirst = () =>
    !!(
      screen.getByText('Start game').compareDocumentPosition(screen.getByText(/^Crew/)) &
      Node.DOCUMENT_POSITION_FOLLOWING
    );

  it('comes before the crew on a phone, with the reason it is locked', () => {
    screenIs(true);
    render(<Lobby />);
    expect(startFirst()).toBe(true);
    expect(screen.getByText('Start game').parentElement?.textContent).toContain(
      'Waiting for Cy to be ready.',
    );
  });
  it('stays with the settings on a computer', () => {
    screenIs(false);
    render(<Lobby />);
    expect(startFirst()).toBe(false);
  });
});

describe('lobby chat', () => {
  it('starts folded on a phone, counting and previewing what others say', () => {
    screenIs(true);
    render(<Lobby />);
    expect(isOpen()).toBe(false);
    expect(field()).toBeNull();
    say('Ann', 'mine');
    expect(header().getAttribute('aria-label')).toBe('Chat');
    say('Bob', 'hello');
    say('Cy', 'one minute');
    expect(header().getAttribute('aria-label')).toBe('Chat, 2 unread');
    expect(header().textContent).toContain('Cy: one minute');

    fireEvent.click(header());
    expect(field()).toBeTruthy();
    say('Bob', 'read at once');
    fireEvent.click(header());
    expect(header().getAttribute('aria-label')).toBe('Chat');
  });
  it('starts open on a computer, and stays as it was left', () => {
    screenIs(false);
    render(<Lobby />);
    expect(isOpen()).toBe(true);
    fireEvent.click(header());
    cleanup();
    render(<Lobby />);
    expect(isOpen()).toBe(false);
  });
});
