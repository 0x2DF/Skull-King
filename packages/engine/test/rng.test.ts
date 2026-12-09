import { describe, expect, it } from 'vitest';
import { nextFloat, nextInt, seedToState, shuffle } from '../src/index.ts';

describe('rng', () => {
  it('is deterministic for a seed and differs across seeds', () => {
    expect(seedToState('a')).toBe(seedToState('a'));
    expect(seedToState('a')).not.toBe(seedToState('b'));
    expect(nextFloat(5)).toEqual(nextFloat(5));
  });
  it('floats are in [0,1) and ints in [0,n)', () => {
    let s = seedToState('x');
    for (let i = 0; i < 1000; i++) {
      let f: number;
      [f, s] = nextFloat(s);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      let n: number;
      [n, s] = nextInt(s, 7);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(7);
    }
  });
  it('shuffle is a permutation, does not mutate, and is reproducible', () => {
    const items = Array.from({ length: 74 }, (_, i) => i + 1);
    const [a, s1] = shuffle(items, 123);
    const [b, s2] = shuffle(items, 123);
    expect(a).toEqual(b);
    expect(s1).toBe(s2);
    expect([...a].sort((x, y) => x - y)).toEqual(items);
    expect(a).not.toEqual(items);
    expect(items[0]).toBe(1);
  });
  it('shuffle is roughly uniform on a 3-item deck', () => {
    const counts = new Map<string, number>();
    let s = 1;
    for (let i = 0; i < 6000; i++) {
      let out: number[];
      [out, s] = shuffle([1, 2, 3], s);
      counts.set(out.join(), (counts.get(out.join()) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    for (const c of counts.values()) expect(c).toBeGreaterThan(800);
  });
});
