import { randomInt } from 'node:crypto';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, type RoomConfig } from '@skull-king/protocol';
import { Room, newSeed, type RoomDeps } from './room.ts';

export interface RegistryOptions {
  now?: () => number;
  roundEndMs?: number;
}

/** Owns all rooms and the session → room mapping. */
export class RoomRegistry {
  private rooms = new Map<string, Room>();
  private bySession = new Map<string, string>();
  private opts: Required<RegistryOptions>;

  constructor(opts: RegistryOptions = {}) {
    this.opts = { now: opts.now ?? Date.now, roundEndMs: opts.roundEndMs ?? 5000 };
  }

  newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
  }

  create(hostId: string, config: RoomConfig): Room {
    const code = this.newCode();
    const deps: RoomDeps = {
      now: this.opts.now,
      roundEndMs: this.opts.roundEndMs,
      newSeed,
      onMemberRemoved: (id) => {
        if (this.bySession.get(id) === code) this.bySession.delete(id);
      },
      onClosed: () => {
        this.rooms.delete(code);
      },
    };
    const room = new Room(code, hostId, config, deps);
    this.rooms.set(code, room);
    return room;
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  /** Record that a session is in a room (the room reports removals through its deps). */
  assign(sessionId: string, code: string): void {
    this.bySession.set(sessionId, code);
  }

  roomOf(sessionId: string): Room | undefined {
    const code = this.bySession.get(sessionId);
    return code ? this.rooms.get(code) : undefined;
  }

  get size(): number {
    return this.rooms.size;
  }

  all(): Room[] {
    return [...this.rooms.values()];
  }
}
