import { describe, expect, it } from 'vitest';
import { baseScore, ranks, scoreRound, trickBonuses, type Trick } from '../src/index.ts';
import {
  chest,
  escape,
  map,
  mermaid,
  parrot,
  pirate,
  plays,
  roger,
  skullKing,
  tigress,
} from './helpers.ts';

const trick = (winner: number | null, ...cards: Parameters<typeof plays>): Trick => ({
  leader: 0,
  plays: plays(...cards),
  done: true,
  winner,
});

describe('base score', () => {
  it('exact bid: +20 per trick', () => {
    expect(baseScore(1, 1, 1)).toBe(20);
    expect(baseScore(3, 3, 5)).toBe(60);
  });
  it('missed bid: -10 per trick of difference, over or under', () => {
    expect(baseScore(3, 1, 5)).toBe(-20);
    expect(baseScore(1, 4, 5)).toBe(-30);
  });
  it('zero bid scores by cards dealt, not the round number', () => {
    expect(baseScore(0, 0, 7)).toBe(70);
    expect(baseScore(0, 2, 9)).toBe(-90);
    expect(baseScore(0, 0, 8)).toBe(80); // round 9 in an 8-player game deals 8
  });
});

describe('bonuses', () => {
  it('+10 per standard 14, +20 for the Roger 14', () => {
    expect(trickBonuses(trick(0, parrot(14), chest(14), map(14)), 0).map((b) => b.points)).toEqual([
      10, 10, 10,
    ]);
    expect(trickBonuses(trick(0, roger(14), parrot(14)), 0).map((b) => b.points)).toEqual([20, 10]);
  });
  it('+20 per mermaid captured by a pirate, tigress-as-pirate included', () => {
    expect(trickBonuses(trick(1, mermaid(0), pirate(), mermaid(1)), 0)).toHaveLength(2);
    expect(trickBonuses(trick(0, [tigress(), 'pirate'], mermaid()), 0)[0]?.points).toBe(20);
  });
  it('+30 per pirate captured by the skull king, tigress-as-pirate included', () => {
    const items = trickBonuses(trick(1, pirate(), skullKing(), [tigress(), 'pirate']), 0);
    expect(items.map((b) => b.points)).toEqual([30, 30]);
  });
  it('+40 for a mermaid capturing the skull king, plus any 14 in the trick', () => {
    const items = trickBonuses(trick(0, mermaid(), skullKing(), pirate(), roger(14)), 0);
    expect(items.map((b) => b.points).sort()).toEqual([20, 40]);
  });
  it('tigress as escape gives nothing', () => {
    expect(trickBonuses(trick(1, [tigress(), 'escape'], skullKing()), 0)).toEqual([]);
  });
  it('nothing for escapes or when nobody wins', () => {
    expect(trickBonuses(trick(0, escape(), escape(1)), 0)).toEqual([]);
    expect(trickBonuses(trick(null, parrot(14)), 0)).toEqual([]);
  });
});

describe('scoreRound', () => {
  it('bonus points count only when the bid was made', () => {
    const tricks = [trick(0, parrot(14), chest(2))];
    const r = scoreRound(0, 1, [1, 0], tricks);
    expect(r.seats[0]).toMatchObject({ base: 20, bonus: 10, total: 30 });
    const missed = scoreRound(0, 1, [0, 1], tricks);
    expect(missed.seats[0]).toMatchObject({ base: -10, bonus: 0, total: -10, bonuses: [] });
    expect(missed.seats[1]).toMatchObject({ base: -10, total: -10 });
  });
  it('ports the Go examples (round of 2, two tricks)', () => {
    const t = [trick(0, parrot(1), parrot(2)), trick(0, chest(1), chest(2))];
    const r = scoreRound(1, 2, [2, 0], t);
    expect(r.seats.map((s) => s.total)).toEqual([40, 20]);
    const r2 = scoreRound(1, 2, [0, 1], t);
    expect(r2.seats.map((s) => s.total)).toEqual([-20, -10]);
  });
  it('zero bid with no tricks won scores 10 x cards dealt', () => {
    expect(scoreRound(6, 7, [0, 0], []).seats[0]?.total).toBe(70);
  });
});

describe('ranks', () => {
  it('highest total wins even when negative', () => {
    expect(ranks([-10, -50, -30])).toEqual([1, 3, 2]);
  });
  it('equal totals share a rank and the next rank is skipped', () => {
    expect(ranks([50, 50, 20, 70])).toEqual([2, 2, 4, 1]);
    expect(ranks([80, 80, 10])).toEqual([1, 1, 3]);
  });
});
