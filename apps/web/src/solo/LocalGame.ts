import type {
  ClientMessageType,
  ClientPayload,
  ClientMessage,
  ServerMessage,
} from '@skull-king/protocol';
import {
  DEFAULT_LIMITS,
  Room,
  defaultRoomConfig,
  newSeed,
  type Connection,
  type RoomDeps,
} from '../../../server/src/room.ts';
import { Metrics } from '../../../server/src/metrics.ts';
import { silentLog } from '../../../server/src/persistence.ts';
import type { SocketHandlers, Transport } from '../net/socket.ts';

const PLAYER_ID = 'solo';
const ROOM_CODE = 'SOLO';

/**
 * The single-player stand-in for GameSocket (Android app only): the server's own Room runs in
 * the page, so the rules, bots and timers are the ones a LAN game has. Leaving a room, or the
 * room closing on its own, puts the player straight into a new empty lobby.
 */
export class LocalGame implements Transport {
  readonly playerId = PLAYER_ID;
  private room: Room | null = null;
  private handlers: SocketHandlers;
  private name: string;

  constructor(handlers: SocketHandlers, name: string) {
    this.handlers = handlers;
    this.name = name;
  }

  start(): void {
    this.handlers.onStatus('open');
    this.openLobby();
  }

  stop(): void {
    this.room?.dispose();
    this.room = null;
  }

  send<T extends ClientMessageType>(type: T, payload: ClientPayload<T>): boolean {
    const room = this.room;
    if (!room) return false;
    if (type === 'leaveRoom') {
      this.stop();
      this.openLobby();
    } else if (type !== 'ping') {
      // No clock to sync with: the game runs on this one.
      const msg = { v: 1, type, payload } as ClientMessage;
      void room.enqueue(() => room.handle(PLAYER_ID, msg));
    }
    return true;
  }

  setPaused(on: boolean): void {
    const room = this.room;
    if (room) void room.enqueue(() => room.hold(on));
  }

  private openLobby(): void {
    const deps: RoomDeps = {
      now: Date.now,
      roundEndMs: 5000,
      newSeed,
      onMemberRemoved: () => {},
      // Only a room that closes by itself (an abandoned game) still counts as the current one.
      onClosed: () => {
        if (this.room === room) this.openLobby();
      },
      persist: null,
      log: silentLog,
      metrics: new Metrics(),
      // Never away: with nobody else at the table an away player would pause the game for good.
      limits: { ...DEFAULT_LIMITS, awayAfter: Infinity },
    };
    const room = new Room(ROOM_CODE, PLAYER_ID, defaultRoomConfig(), deps);
    this.room = room;
    const conn: Connection = {
      send: (msg: ServerMessage) => {
        // A copy, as over a real socket: the page must never share the room's own objects.
        if (this.room === room) this.handlers.onMessage(JSON.parse(JSON.stringify(msg)));
      },
      close: () => {},
    };
    void room.enqueue(() => room.join(PLAYER_ID, this.name, conn));
  }
}
