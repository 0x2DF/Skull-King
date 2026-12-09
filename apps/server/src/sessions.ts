import { createHash, randomBytes, randomUUID } from 'node:crypto';

export interface Session {
  id: string;
  lastSeen: number;
}

interface Entry {
  session: Session;
  /** Set on a token that has been rotated: it keeps working until this time. */
  expires?: number;
}

export interface SessionOptions {
  now?: () => number;
  /** Idle time after which a session is forgotten. */
  idleMs?: number;
  /** How long a rotated token keeps working. */
  graceMs?: number;
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Opaque random tokens. Only a hash is stored, so a memory dump or log can't be replayed.
 * A session is a guest identity (no password); seats belong to the session id, not the socket.
 */
export class SessionStore {
  private byHash = new Map<string, Entry>();
  private now: () => number;
  private idleMs: number;
  private graceMs: number;

  constructor(opts: SessionOptions = {}) {
    this.now = opts.now ?? Date.now;
    this.idleMs = opts.idleMs ?? 30 * 24 * 3600 * 1000;
    this.graceMs = opts.graceMs ?? 60_000;
  }

  create(): { token: string; session: Session } {
    const session: Session = { id: randomUUID(), lastSeen: this.now() };
    return { token: this.issue(session), session };
  }

  authenticate(token: string | undefined): Session | null {
    if (!token) return null;
    const h = hash(token);
    const entry = this.byHash.get(h);
    if (!entry) return null;
    const t = this.now();
    if (
      (entry.expires !== undefined && t > entry.expires) ||
      t - entry.session.lastSeen > this.idleMs
    ) {
      this.byHash.delete(h);
      return null;
    }
    entry.session.lastSeen = t;
    return entry.session;
  }

  /** Issue a fresh token for a valid session; the old one works for a short grace period. */
  rotate(token: string | undefined): { token: string; session: Session } | null {
    const session = this.authenticate(token);
    if (!session || !token) return null;
    const old = this.byHash.get(hash(token));
    if (old && old.expires === undefined) old.expires = this.now() + this.graceMs;
    return { token: this.issue(session), session };
  }

  private issue(session: Session): string {
    const token = randomBytes(32).toString('base64url');
    this.byHash.set(hash(token), { session });
    return token;
  }

  /** Drop expired entries. */
  sweep(): void {
    const t = this.now();
    for (const [h, e] of this.byHash) {
      if ((e.expires !== undefined && t > e.expires) || t - e.session.lastSeen > this.idleMs) {
        this.byHash.delete(h);
      }
    }
  }

  get size(): number {
    return this.byHash.size;
  }
}
