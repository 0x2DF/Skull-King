import {
  buildDeck,
  cardKind,
  effective,
  ledSuit,
  type CardId,
  type GameView,
  type SeatIdx,
  type Suit,
} from '@skull-king/engine';
import type { Rng } from './types.ts';

/** What one seat can work out about the round from its own view and memory. */
export interface Knowledge {
  me: SeatIdx;
  seats: number;
  /** Cards that may be in an opponent's hand or still undealt. */
  unseen: CardId[];
  /** By seat: suits the seat is known to hold none of (it played off-suit when it had to follow). */
  voids: Set<Suit>[];
}

/**
 * Private information a seat sees for one moment and must remember: Juanita's look at the
 * undealt pile, and the two cards Bendt put back. Both say "this card is not in anyone's hand"
 * until another Bendt draws from the pile, which makes them uncertain again.
 */
export class Memory {
  private round = -1;
  private undealt = new Set<CardId>();
  /** Tricks completed when `undealt` was last known to be exact. */
  private asOf = 0;

  /** Call with every view the seat is shown. Starts afresh each round. */
  observe(view: GameView): void {
    if (view.round !== this.round) {
      this.round = view.round;
      this.undealt.clear();
      this.asOf = 0;
    }
    if (view.peek) this.learn(view, view.peek);
  }

  /** The seat (as Bendt) put these cards back under the pile. */
  discarded(view: GameView, cards: readonly CardId[]): void {
    this.learn(view, [...this.known(view), ...cards]);
  }

  /** Cards known to be undealt right now. */
  known(view: GameView): CardId[] {
    if (view.round !== this.round) return [];
    // Someone else's Bendt has drawn since: any of these may now be in their hand.
    if (bendtDrewSince(view, this.asOf)) return [];
    return [...this.undealt];
  }

  private learn(view: GameView, cards: readonly CardId[]): void {
    this.undealt = new Set(cards);
    this.asOf = view.tricks.filter((t) => t.done).length;
  }
}

/** Whether a Bendt ability (by anyone but the viewer) opened after the first `from` tricks. */
function bendtDrewSince(view: GameView, from: number): boolean {
  if (!view.config.pirateAbilities) return false;
  const done = view.tricks.filter((t) => t.done);
  const last = view.config.handSizes[view.round] as number;
  return done.some((t, i) => {
    if (i < from || i + 1 >= last || t.winner === null || t.winner === view.viewer) return false;
    const play = t.plays.find((p) => p.seat === t.winner);
    const k = play && cardKind(play.card);
    return k?.kind === 'pirate' && k.name === 'bendt';
  });
}

/** Seats known to be out of a suit: a numbered card of another suit means they could not follow. */
export function knownVoids(view: GameView): Set<Suit>[] {
  const voids = view.seats.map(() => new Set<Suit>());
  for (const t of view.tricks) {
    t.plays.forEach((p, i) => {
      const led = ledSuit(t.plays.slice(0, i));
      const e = effective(p);
      if (led && e.kind === 'number' && e.suit !== led) voids[p.seat]?.add(led);
    });
  }
  return voids;
}

export function knowledge(view: GameView, memory?: Memory): Knowledge {
  const me = view.viewer === 'spectator' ? -1 : view.viewer;
  const gone = new Set<CardId>(view.hand);
  for (const t of view.tricks) for (const p of t.plays) gone.add(p.card);
  for (const c of memory?.known(view) ?? []) gone.add(c);
  return {
    me,
    seats: view.seats.length,
    unseen: buildDeck(view.config).filter((c) => !gone.has(c)),
    voids: knownVoids(view),
  };
}

const fits = (card: CardId, voids: Set<Suit> | undefined): boolean => {
  if (!voids || voids.size === 0) return true;
  const k = cardKind(card);
  return k.kind !== 'number' || !voids.has(k.suit);
};

/**
 * Deal plausible hands to `seats` (sizes by seat) from the unseen cards, respecting known voids.
 * The most constrained seats are dealt first; if the voids can't all be met (rare), the rest is
 * dealt freely. Cards left over are, in this sample, undealt.
 */
export function sampleHands(
  k: Knowledge,
  seats: readonly SeatIdx[],
  sizes: readonly number[],
  rng: Rng,
): Map<SeatIdx, CardId[]> {
  const pool = k.unseen.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j] as CardId, pool[i] as CardId];
  }
  const order = seats.slice().sort((a, b) => (k.voids[b]?.size ?? 0) - (k.voids[a]?.size ?? 0));
  const hands = new Map<SeatIdx, CardId[]>();
  for (const seat of order) {
    const want = sizes[seat] ?? 0;
    const hand: CardId[] = [];
    for (let i = 0; i < pool.length && hand.length < want;) {
      if (fits(pool[i] as CardId, k.voids[seat])) hand.push(...pool.splice(i, 1));
      else i++;
    }
    while (hand.length < want && pool.length > 0) hand.push(pool.shift() as CardId);
    hands.set(seat, hand);
  }
  return hands;
}
