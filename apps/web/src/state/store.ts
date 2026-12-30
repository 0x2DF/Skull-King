import { create } from 'zustand';
import type {
  Avatar,
  ClientMessageType,
  ClientPayload,
  RoomView,
  ServerMessage,
  WireEvent,
} from '@skull-king/protocol';
import {
  GameSocket,
  type ConnectionStatus,
  type SocketHandlers,
  type Transport,
} from '../net/socket.ts';
import { cardLabel } from '../cards.ts';
import { cueFor, playCue } from '../sound.ts';
import { applyEvent } from './events.ts';
import { describeAll, type LogEntry } from './log.ts';

/** How long a chat message shows over the table. */
export const NOTICE_MS = 4000;
const NOTIFY_KEY = 'sk:chat-notify';

export interface ChatNotice {
  id: number;
  line: ChatLine;
}

export interface ChatLine {
  from: string;
  name: string;
  avatar: Avatar;
  text: string;
  at: number;
}
export interface Toast {
  id: number;
  text: string;
}
export interface LogLine extends LogEntry {
  id: number;
}

interface State {
  status: ConnectionStatus;
  playerId: string | null;
  view: RoomView | null;
  seq: number;
  /** Set while we wait for a snapshot after noticing a gap. */
  desynced: boolean;
  log: LogLine[];
  chat: ChatLine[];
  /** Chat lines from other people that have not been on screen yet. Bots talk too much to count. */
  unread: number;
  /** What was just said, shown over the table for a moment. */
  notice: ChatNotice | null;
  /** Whether chat may draw attention to itself. Remembered on this device. */
  notify: boolean;
  toasts: Toast[];
  /** serverTime - clientTime, from pings. */
  skew: number;
  /** Playing alone inside the Android app, with no server. */
  solo: boolean;
  connect(open?: (handlers: SocketHandlers) => Transport): void;
  send<T extends ClientMessageType>(type: T, payload: ClientPayload<T>): void;
  /** Bid and show it at once; a rejection triggers a resync that corrects the screen. */
  placeBid(n: number): void;
  /** Leave the room (before the start) or step away from the table (mid-game). */
  leave(): void;
  /** Single player only. */
  setPaused(on: boolean): void;
  /** The chat is on screen: nothing in it is unread any more. */
  readChat(): void;
  setNotify(on: boolean): void;
  dismissToast(id: number): void;
  handle(msg: ServerMessage): void;
}

/** Once out of a room its code leaves the address, or the title would take it for an invitation. */
const forgetRoom = () => globalThis.history?.replaceState(null, '', location.pathname);

/** What a Cursed Seas card just did to your own hand or bid, which is easy to miss otherwise. */
function changeOf(view: RoomView, e: WireEvent): string | null {
  const g = view.game;
  if (!g || g.viewer === 'spectator') return null;
  if (e.e === 'ownSwap') return `You gave ${cardLabel(e.gave)} and got ${cardLabel(e.got)}`;
  if (e.e === 'handReceived') {
    const n = g.seats.length;
    return `The Maelstrom: you now hold the hand of ${g.seats[(g.viewer + n - 1) % n]?.name}`;
  }
  if (e.e === 'bidsPassed') return `Davy Jones’ Ledger: your bid is now ${e.bids[g.viewer]}`;
  return null;
}

let nextId = 1;
let socket: Transport | null = null;
let pingTimer: ReturnType<typeof setInterval> | undefined;

export const useStore = create<State>((set, get) => ({
  status: 'connecting',
  playerId: null,
  view: null,
  seq: 0,
  desynced: false,
  log: [],
  chat: [],
  unread: 0,
  notice: null,
  notify: globalThis.localStorage?.getItem(NOTIFY_KEY) !== 'off',
  toasts: [],
  skew: 0,
  solo: false,

  connect(open = (handlers) => new GameSocket(handlers)) {
    if (socket) return;
    socket = open({
      onMessage: (m) => get().handle(m),
      onStatus: (status) => {
        set({ status, playerId: socket?.playerId ?? null });
        clearInterval(pingTimer);
        if (status === 'open') {
          const ping = () => socket?.send('ping', { clientTime: Date.now() });
          ping();
          pingTimer = setInterval(ping, 10_000);
        }
      },
    });
    socket.start();
  },

  send(type, payload) {
    if (!socket?.send(type, payload)) {
      set((s) => ({ toasts: [...s.toasts, { id: nextId++, text: 'Not connected' }] }));
    }
  },

  placeBid(n) {
    const { view } = get();
    const seat = view?.you.seat;
    if (view?.game && seat != null) {
      const g = view.game;
      set({
        view: {
          ...view,
          game: {
            ...g,
            bids: g.bids.map((b, i) => (i === seat ? n : b)),
            hasBid: g.hasBid.map((b, i) => b || i === seat),
          },
        },
      });
    }
    get().send('bid', { n });
  },

  leave() {
    get().send('leaveRoom', {});
    set({ view: null, seq: 0, log: [], chat: [], unread: 0, notice: null });
    forgetRoom();
  },

  setPaused(on) {
    socket?.setPaused?.(on);
  },

  readChat() {
    set({ unread: 0, notice: null });
  },

  setNotify(on) {
    globalThis.localStorage?.setItem(NOTIFY_KEY, on ? 'on' : 'off');
    set({ notify: on, unread: 0, notice: null });
  },

  dismissToast(id) {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  handle(msg) {
    switch (msg.type) {
      case 'snapshot':
        if (!msg.payload.view && get().view) forgetRoom();
        set({ view: msg.payload.view, seq: msg.seq ?? 0, desynced: false });
        if (!msg.payload.view) set({ log: [], chat: [], unread: 0, notice: null });
        return;
      case 'event': {
        const { view, seq, desynced } = get();
        const n = msg.seq ?? 0;
        if (!view || desynced || n <= seq) return;
        if (n !== seq + 1) {
          set({ desynced: true });
          socket?.send('resync', {});
          return;
        }
        const e = msg.payload;
        const next = applyEvent(view, e);
        const entries = describeAll(next, e);
        const change = changeOf(next, e);
        const cue = cueFor(next, e);
        const { notify } = get();
        if (cue && (cue !== 'chat' || notify)) playCue(cue);
        const heard = notify && e.e === 'chat' && e.from !== view.you.id ? e : null;
        const fromBot = !!heard && !!view.members.find((m) => m.id === heard.from)?.bot;
        // The lobby has no table to show it over.
        const notice = heard && next.status === 'playing' ? { id: nextId++, line: heard } : null;
        if (notice) {
          const over = () => set((s) => (s.notice?.id === notice.id ? { notice: null } : s));
          setTimeout(over, NOTICE_MS);
        }
        if (e.e === 'roomClosed') forgetRoom();
        set((s) => ({
          view: e.e === 'roomClosed' ? null : next,
          seq: n,
          // A new game starts a new log. The limit leaves room for ten rounds at a full table.
          log:
            e.e === 'gameStarted'
              ? []
              : entries.length
                ? [...s.log, ...entries.map((x) => ({ id: nextId++, ...x }))].slice(-1000)
                : s.log,
          chat: e.e === 'chat' ? [...s.chat, e].slice(-200) : s.chat,
          unread: heard && !fromBot ? s.unread + 1 : s.unread,
          notice: notice ?? s.notice,
          toasts:
            e.e === 'roomClosed'
              ? [...s.toasts, { id: nextId++, text: 'The room was closed' }]
              : change
                ? [...s.toasts, { id: nextId++, text: change }]
                : s.toasts,
        }));
        return;
      }
      case 'error':
        set((s) => ({ toasts: [...s.toasts, { id: nextId++, text: msg.payload.message }] }));
        // A rejected move may leave an optimistic value on screen; the snapshot is the truth.
        // Outside a room there is nothing to correct, and asking would only earn another error.
        if (get().view) socket?.send('resync', {});
        return;
      case 'pong': {
        const t1 = Date.now();
        const { clientTime, serverTime } = msg.payload;
        if (clientTime !== undefined)
          set({ skew: serverTime - (clientTime + (t1 - clientTime) / 2) });
        return;
      }
    }
  },
}));

/** Current server time, corrected for clock skew. */
export const serverNow = (): number => Date.now() + useStore.getState().skew;
