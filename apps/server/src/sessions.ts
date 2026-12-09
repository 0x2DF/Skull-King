import { createHash, randomBytes, randomUUID } from 'node:crypto';

export interface Session {
  id: string;
  lastSeen: number;
}

interface Entry {
  session: Session;
  /** Set on a token that has been rotated: it keeps working until this time. */
  expires?: number;
  /** When this entry was last written to the backend (activity is saved at most hourly). */
  savedAt: number;
}

export interface SessionRow {
  hash: string;
  sessionId: string;
  lastSeen: number;
  expires: number | null;
}

/** Optional durable copy, so sessions (and so seats) survive a restart. */
export interface SessionBackend {
  save(row: SessionRow): void;
}

export interface SessionOptions {
  now?: () => number;
  /** Idle time after which a session is forgotten. */
  idleMs?: number;
  /** How long a rotated token keeps working. */
  graceMs?: number;
  backend?: SessionBackend;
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
  private backend: SessionBackend | undefined;

  constructor(opts: SessionOptions = {}) {
    this.now = opts.now ?? Date.now;
    this.idleMs = opts.idleMs ?? 30 * 24 * 3600 * 1000;
    this.graceMs = opts.graceMs ?? 60_000;
    this.backend = opts.backend;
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
    if (t - entry.savedAt > 3600_000) this.save(h, entry);
    return entry.session;
  }

  /** Issue a fresh token for a valid session; the old one works for a short grace period. */
  rotate(token: string | undefined): { token: string; session: Session } | null {
    const session = this.authenticate(token);
    if (!session || !token) return null;
    const old = this.byHash.get(hash(token));
    if (old && old.expires === undefined) {
      old.expires = this.now() + this.graceMs;
      this.save(hash(token), old);
    }
    return { token: this.issue(session), session };
  }

  private issue(session: Session): string {
    const token = randomBytes(32).toString('base64url');
    const entry: Entry = { session, savedAt: this.now() };
    this.byHash.set(hash(token), entry);
    this.save(hash(token), entry);
    return token;
  }

  private save(h: string, entry: Entry): void {
    entry.savedAt = this.now();
    this.backend?.save({
      hash: h,
      sessionId: entry.session.id,
      lastSeen: entry.session.lastSeen,
      expires: entry.expires ?? null,
    });
  }

  /** Load rows saved by an earlier run. Rows of the same session share one Session object. */
  restore(rows: SessionRow[]): void {
    const sessions = new Map<string, Session>();
    for (const r of rows) {
      let s = sessions.get(r.sessionId);
      if (!s) sessions.set(r.sessionId, (s = { id: r.sessionId, lastSeen: r.lastSeen }));
      s.lastSeen = Math.max(s.lastSeen, r.lastSeen);
      this.byHash.set(r.hash, {
        session: s,
        savedAt: this.now(),
        ...(r.expires !== null && { expires: r.expires }),
      });
    }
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
