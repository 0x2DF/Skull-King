import type {
  Action,
  CardId,
  GameConfig,
  GameEvent,
  GameView,
  Seat,
  SeatIdx,
} from '@skull-king/engine';
import { PROTOCOL_VERSION, type Avatar, type BotLevel, type RoomConfig } from './messages.ts';

export type ErrorCode =
  // Rule errors from the engine
  | 'wrongPhase'
  | 'notYourTurn'
  | 'badSeat'
  | 'invalidBid'
  | 'alreadyBid'
  | 'cardNotInHand'
  | 'illegalCard'
  | 'tigressChoiceRequired'
  | 'invalidConfig'
  | 'invalidAbility'
  | 'invalidChoice'
  | 'alreadyChosen'
  | 'unsupported'
  // Room and transport errors
  | 'badMessage'
  | 'unauthorized'
  | 'roomNotFound'
  | 'roomFull'
  | 'alreadyInRoom'
  | 'notInRoom'
  | 'notHost'
  | 'notEnoughPlayers'
  | 'notReady'
  | 'gameStarted'
  | 'avatarTaken'
  | 'notSeated'
  | 'serverBusy'
  | 'rateLimited'
  | 'kicked';

export interface Member {
  id: string;
  name: string;
  avatar: Avatar;
  ready: boolean;
  connected: boolean;
  /** Marked after repeated timeouts; the seat is auto-played until the player returns. */
  away: boolean;
  /** Seat index once the game has started. */
  seat: SeatIdx | null;
  /** Set for a computer player, which is always connected and never away. */
  bot?: BotLevel;
}

export type RoomStatus = 'lobby' | 'playing' | 'finished';

export interface RoomView {
  code: string;
  hostId: string;
  status: RoomStatus;
  members: Member[];
  config: RoomConfig;
  /** Timers are suspended while no human is present (connected and not away). */
  paused: boolean;
  /** Present once the game has started. */
  game: GameView | null;
  /** Set once the game has finished: the id under which its replay can be fetched. */
  replayId?: string;
  /** The recipient's own id and seat. */
  you: { id: string; seat: SeatIdx | null; muted: string[] };
}

/** Engine event as sent on the wire: hands dealt to other seats are reduced to a count. */
export type WireGameEvent =
  | Exclude<GameEvent, { e: 'handDealt' }>
  | { e: 'handDealt'; seat: SeatIdx; count: number; cards?: CardId[] };

export type RoomEvent =
  | { e: 'memberJoined'; member: Member }
  | { e: 'memberLeft'; id: string }
  | {
      e: 'memberUpdated';
      id: string;
      ready?: boolean;
      connected?: boolean;
      away?: boolean;
      bot?: BotLevel;
      avatar?: Avatar;
    }
  | { e: 'pausedChanged'; paused: boolean }
  /** Sent only to the muter. */
  | { e: 'muteChanged'; playerId: string; muted: boolean }
  /** Stands in for an event this recipient may not see, so sequence numbers stay contiguous. */
  | { e: 'noop' }
  | { e: 'hostChanged'; id: string }
  | { e: 'configChanged'; config: RoomConfig }
  /** `avatar` is the sender's at the time, for when they have since left. */
  | { e: 'chat'; from: string; name: string; avatar: Avatar; text: string; at: number }
  | { e: 'replayReady'; id: string }
  | { e: 'roomClosed' };

export type WireEvent = WireGameEvent | RoomEvent;

/**
 * Everything needed to re-run a finished game with the shared engine (`GET /api/replays/:id`).
 * The seed reveals every hand, so it is only served once the game is over. Seat ids are
 * replaced by seat numbers: session identities never appear in a replay.
 */
export interface Replay {
  config: GameConfig;
  seats: Seat[];
  seed: string;
  actions: Action[];
}

type Envelope<T extends string, P> = {
  v: typeof PROTOCOL_VERSION;
  type: T;
  seq?: number;
  payload: P;
};

export type ServerMessage =
  | Envelope<'snapshot', { view: RoomView | null }>
  | Envelope<'event', WireEvent>
  | Envelope<'error', { code: ErrorCode; message: string }>
  | Envelope<'pong', { serverTime: number; clientTime?: number }>;

export const snapshotMsg = (seq: number, view: RoomView | null): ServerMessage => ({
  v: PROTOCOL_VERSION,
  type: 'snapshot',
  seq,
  payload: { view },
});
export const eventMsg = (seq: number, e: WireEvent): ServerMessage => ({
  v: PROTOCOL_VERSION,
  type: 'event',
  seq,
  payload: e,
});
export const errorMsg = (code: ErrorCode, message: string): ServerMessage => ({
  v: PROTOCOL_VERSION,
  type: 'error',
  payload: { code, message },
});
export const pongMsg = (serverTime: number, clientTime?: number): ServerMessage => ({
  v: PROTOCOL_VERSION,
  type: 'pong',
  payload: clientTime === undefined ? { serverTime } : { serverTime, clientTime },
});
