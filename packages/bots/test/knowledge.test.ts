import { describe, expect, it } from 'vitest';
import {
  buildDeck,
  cardKind,
  createGame,
  defaultConfig,
  isError,
  reduce,
  viewFor,
  type CardId,
  type GameView,
  type PlayedCard,
  type Trick,
} from '@skull-king/engine';
import { knowledge, knownVoids, Memory, sampleHands, seededRng } from '../src/index.ts';

// Card ids: parrot 1–14, chest 15–28, map 29–42, roger 43–56, escapes 57–61,
// pirates 62 Rosie, 63 Bendt, 64 Rascal, 65 Juanita, 66 Harry.
const PARROT = (v: number) => v;
const CHEST = (v: number) => 14 + v;
const MAP = (v: number) => 28 + v;
const ESCAPE = 57;
const BENDT = 63;

/** Seat 0's view of a three-player round of five cards, with the given hand and tricks. */
function view(over: Partial<GameView> = {}): GameView {
  const config = { ...defaultConfig(3), handSizes: [5], pirateAbilities: true };
  const created = createGame(
    config,
    [0, 1, 2].map((i) => ({ id: `${i}`, name: `${i}` })),
    'k',
  );
  if (isError(created)) throw new Error(created.message);
  const r = reduce(created, { t: 'start', now: 0 });
  if ('error' in r) throw new Error(r.error.message);
  return { ...viewFor(r.state, 0), hand: [PARROT(9), CHEST(1)], ...over };
}

const trick = (plays: [number, CardId][], winner: number | null = null): Trick => ({
  leader: plays[0]?.[0] ?? 0,
  plays: plays.map(([seat, card]): PlayedCard => ({ seat, card })),
  done: winner !== null,
  winner,
});

describe('knownVoids', () => {
  it('marks a seat out of the led suit when it plays another numbered suit', () => {
    const v = view({
      tricks: [
        trick([
          [0, PARROT(5)],
          [1, CHEST(3)], // could not follow parrot
          [2, ESCAPE], // special cards say nothing
        ]),
      ],
    });
    const voids = knownVoids(v);
    expect([...(voids[1] ?? [])]).toEqual(['parrot']);
    expect(voids[2]?.size).toBe(0);
  });

  it('reads the led suit past an opening Escape', () => {
    const v = view({
      tricks: [
        trick([
          [0, ESCAPE],
          [1, MAP(4)],
          [2, PARROT(2)],
        ]),
      ],
    });
    expect([...(knownVoids(v)[2] ?? [])]).toEqual(['map']);
    expect(knownVoids(v)[1]?.size).toBe(0);
  });
});

describe('knowledge', () => {
  it('counts every card not in hand, played or known to be undealt as unseen', () => {
    const v = view({ tricks: [trick([[1, PARROT(14)]])] });
    const memory = new Memory();
    memory.observe({ ...v, peek: [MAP(14), CHEST(14)] });
    const k = knowledge(v, memory);
    const deck = buildDeck(v.config);
    for (const gone of [PARROT(9), CHEST(1), PARROT(14), MAP(14), CHEST(14)]) {
      expect(k.unseen).not.toContain(gone);
    }
    expect(k.unseen).toHaveLength(deck.length - 5);
  });
});

describe('Memory', () => {
  it("keeps Juanita's look and Bendt's discards for the round only", () => {
    const memory = new Memory();
    const v = view();
    memory.observe({ ...v, peek: [MAP(14)] });
    memory.observe(v); // the look is over, the memory stays
    expect(memory.known(v)).toEqual([MAP(14)]);
    memory.discarded(v, [PARROT(1), PARROT(2)]);
    expect(memory.known(v).sort((a, b) => a - b)).toEqual([PARROT(1), PARROT(2), MAP(14)]);
    const next = { ...v, round: 1 };
    memory.observe(next);
    expect(memory.known(next)).toEqual([]);
  });

  it("forgets once another player's Bendt has drawn from the pile", () => {
    const memory = new Memory();
    const v = view();
    memory.observe({ ...v, peek: [MAP(14)] });
    const later = view({
      tricks: [
        trick(
          [
            [1, BENDT],
            [2, PARROT(3)],
            [0, PARROT(4)],
          ],
          1,
        ),
      ],
    });
    expect(memory.known(later)).toEqual([]);
    // The viewer's own Bendt doesn't count: it sees what it draws.
    const own = view({
      tricks: [
        trick(
          [
            [0, BENDT],
            [1, PARROT(3)],
          ],
          0,
        ),
      ],
    });
    expect(memory.known(own)).toEqual([MAP(14)]);
  });
});

describe('sampleHands', () => {
  it('deals distinct unseen cards in the right sizes, honouring voids', () => {
    const v = view({
      tricks: [
        trick([
          [0, PARROT(5)],
          [1, CHEST(3)],
        ]),
      ],
    });
    const k = knowledge(v);
    const rng = seededRng(7);
    for (let i = 0; i < 50; i++) {
      const hands = sampleHands(k, [1, 2], [0, 4, 5], rng);
      const one = hands.get(1) ?? [];
      const two = hands.get(2) ?? [];
      expect(one).toHaveLength(4);
      expect(two).toHaveLength(5);
      const all = [...one, ...two];
      expect(new Set(all).size).toBe(all.length);
      for (const c of all) expect(k.unseen).toContain(c);
      for (const c of one) {
        const kind = cardKind(c);
        expect(kind.kind === 'number' && kind.suit === 'parrot').toBe(false);
      }
    }
  });
});
