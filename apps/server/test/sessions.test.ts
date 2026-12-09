import { describe, expect, it } from 'vitest';
import { SessionStore } from '../src/sessions.ts';

describe('SessionStore', () => {
  it('issues opaque tokens that authenticate', () => {
    const s = new SessionStore();
    const { token, session } = s.create();
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(s.authenticate(token)).toBe(session);
    expect(s.authenticate('nope')).toBeNull();
    expect(s.authenticate(undefined)).toBeNull();
  });
  it('rotates tokens; the old one works only for a grace period', () => {
    let t = 0;
    const s = new SessionStore({ now: () => t, graceMs: 1000 });
    const first = s.create();
    const second = s.rotate(first.token)!;
    expect(second.token).not.toBe(first.token);
    expect(second.session.id).toBe(first.session.id);
    t = 500;
    expect(s.authenticate(first.token)?.id).toBe(first.session.id);
    t = 1500;
    expect(s.authenticate(first.token)).toBeNull();
    expect(s.authenticate(second.token)?.id).toBe(first.session.id);
  });
  it('cannot rotate an unknown token', () => {
    expect(new SessionStore().rotate('x')).toBeNull();
  });
  it('expires idle sessions and sweeps them', () => {
    let t = 0;
    const s = new SessionStore({ now: () => t, idleMs: 1000 });
    const { token } = s.create();
    t = 900;
    expect(s.authenticate(token)).not.toBeNull(); // activity refreshes it
    t = 1800;
    expect(s.authenticate(token)).not.toBeNull();
    t = 3000;
    expect(s.authenticate(token)).toBeNull();
    const again = s.create();
    t = 9000;
    s.sweep();
    expect(s.size).toBe(0);
    expect(s.authenticate(again.token)).toBeNull();
  });
});
