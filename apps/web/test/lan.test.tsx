// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomView } from '@skull-king/protocol';
import { Lobby } from '../src/components/Lobby.tsx';
import { inviteLink, isLoopbackHost } from '../src/net/lan.ts';
import { useStore } from '../src/state/store.ts';

const where = (hostname: string, port = '5173') => ({
  protocol: 'http:',
  hostname,
  port,
  pathname: '/',
});

describe('inviteLink', () => {
  it('swaps localhost for the LAN address and keeps the port', () => {
    expect(inviteLink(where('localhost'), 'ABCDE', '192.168.1.20')).toBe(
      'http://192.168.1.20:5173/#ABCDE',
    );
    expect(inviteLink(where('127.0.0.1', '3000'), 'ABCDE', '10.0.0.4')).toBe(
      'http://10.0.0.4:3000/#ABCDE',
    );
  });
  it('leaves a LAN address alone', () => {
    expect(inviteLink(where('192.168.1.20'), 'ABCDE', '10.0.0.4')).toBe(
      'http://192.168.1.20:5173/#ABCDE',
    );
  });
  it('falls back to the page address when no LAN address is known', () => {
    expect(inviteLink(where('localhost', ''), 'ABCDE')).toBe('http://localhost/#ABCDE');
  });
  it('knows loopback hosts', () => {
    expect(['localhost', '127.0.0.1', '[::1]', 'pc.local'].map(isLoopbackHost)).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });
});

const room: RoomView = {
  code: 'ABCDE',
  hostId: 'a',
  status: 'lobby',
  members: [
    {
      id: 'a',
      name: 'Ann',
      avatar: 'bendt',
      ready: false,
      connected: true,
      away: false,
      seat: 0,
    },
  ],
  config: {
    scoring: 'classic',
    cards: { tigress: false, loot: false, kraken: false, whale: false },
    pirateAbilities: false,
    cannon: false,
    timeouts: { bidMs: 30000, playMs: 20000, abilityMs: 20000 },
  },
  paused: false,
  game: null,
  you: { id: 'a', seat: 0, muted: [] },
};

// jsdom pages live on http://localhost:3000, like a host playing on the PC itself.
const fetchMock = vi.fn(async () => Response.json({ addresses: ['192.168.1.20'] }));
const lanLink = 'http://192.168.1.20:3000/#ABCDE';

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  useStore.setState({ view: room, status: 'open', log: [], chat: [], toasts: [] });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.assign(navigator, { clipboard: undefined, share: undefined });
});

async function renderLobby() {
  render(<Lobby />);
  await act(async () => {}); // let the LAN lookup land
}

describe('Lobby invite', () => {
  it('shows a QR code and the LAN link, not localhost', async () => {
    await renderLobby();
    expect(fetchMock).toHaveBeenCalledWith('/api/lan-info');
    fireEvent.click(screen.getByRole('button', { name: 'Show invite QR code' }));
    expect((screen.getByLabelText('Invite link') as HTMLInputElement).value).toBe(lanLink);
    expect(screen.getByRole('img', { name: `QR code for ${lanLink}` })).toBeTruthy();
  });

  it('copies the LAN link when there is a clipboard', async () => {
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    await renderLobby();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy invite link' }));
    });
    expect(writeText).toHaveBeenCalledWith(lanLink);
    expect(screen.getByRole('status').textContent).toBe('Link copied');
  });

  it('uses the share sheet when there is no clipboard', async () => {
    const share = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: undefined, share });
    await renderLobby();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy invite link' }));
    });
    expect(share).toHaveBeenCalledWith({ title: 'Skull King', url: lanLink });
    expect(screen.queryByLabelText('Invite link')).toBeNull();
  });

  it('shows the link to copy by hand when there is neither', async () => {
    Object.assign(navigator, { clipboard: undefined, share: undefined });
    await renderLobby();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy invite link' }));
    });
    expect((screen.getByLabelText('Invite link') as HTMLInputElement).value).toBe(lanLink);
    expect(screen.getByRole('status').textContent).toBe('Copy the link below');
  });
});
