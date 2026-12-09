import { describe, expect, it } from 'vitest';
import { parseClientMessage, ROOM_CODE_ALPHABET } from '../src/index.ts';

const msg = (type: string, payload: unknown, extra: object = {}) =>
  JSON.stringify({ v: 1, type, payload, ...extra });

describe('parseClientMessage', () => {
  it('accepts valid messages', () => {
    expect(parseClientMessage(msg('ping', {}))?.type).toBe('ping');
    expect(parseClientMessage(msg('bid', { n: 2 }))?.type).toBe('bid');
    expect(parseClientMessage(msg('play', { card: 5, as: 'pirate' }))?.type).toBe('play');
    expect(
      parseClientMessage(msg('ability', { payload: { ability: 'harry', delta: -1 } }))?.type,
    ).toBe('ability');
    expect(parseClientMessage(msg('start', {}, { seq: 3 }))?.seq).toBe(3);
  });
  it('normalises names and room codes', () => {
    const m = parseClientMessage(msg('joinRoom', { code: ' abcde ', name: '  Ann ' }));
    expect(m?.type === 'joinRoom' && m.payload).toEqual({ code: 'ABCDE', name: 'Ann' });
  });
  it.each([
    ['not json', '{nope'],
    ['wrong version', JSON.stringify({ v: 2, type: 'ping', payload: {} })],
    ['unknown type', msg('hack', {})],
    ['extra payload field', msg('bid', { n: 1, seat: 2 })],
    ['extra envelope field', msg('ping', {}, { admin: true })],
    ['bad bid', msg('bid', { n: -1 })],
    ['bad card id', msg('play', { card: 75 })],
    ['confusable room code', msg('joinRoom', { code: 'ABCD0', name: 'x' })],
    ['empty name', msg('joinRoom', { code: 'ABCDE', name: '   ' })],
    ['long name', msg('createRoom', { name: 'x'.repeat(21) })],
    ['long chat', msg('chat', { text: 'x'.repeat(201) })],
    ['bad wager', msg('wager', { amount: 5 })],
    ['array', '[]'],
  ])('rejects %s', (_label, raw) => {
    expect(parseClientMessage(raw)).toBeNull();
  });
  it('room code alphabet has no confusable characters', () => {
    for (const c of 'ILO01') expect(ROOM_CODE_ALPHABET).not.toContain(c);
  });
});
