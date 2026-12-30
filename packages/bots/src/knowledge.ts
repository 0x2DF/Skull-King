import {
  buildDeck,
  cursedSeasOn,
  cardKind,
  cursedCard,
  effective,
  HIDDEN_CARD,
  ledSuit,
  playedFaceDown,
  type CardId,
  type GameView,
  type PlayedCard,
  type SeatIdx,
  type Suit,
  type Trick,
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
  /** Cards it knows to be in someone's hand: seen by the Lookout, swapped or passed on. */
  held?: ReadonlyMap<CardId, SeatIdx>;
}

const UNDER_THE_TABLE = cursedCard('underTheTable');
const MAELSTROM = cursedCard('maelstrom');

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
  /** Cards seen in, or given to, another player's hand, and who has them. */
  private held = new Map<CardId, SeatIdx>();
  /** The seat's own hand when last asked, less what it has played or given away since. */
  private mine = new Set<CardId>();
  /** How far into the round's tricks `held` has been followed. */
  private read = { trick: 0, play: 0 };
  /** The other player of a swap the seat has been asked for but not answered. */
  private owing: SeatIdx | null = null;

  /** Call with every view the seat is shown. Starts afresh each round. */
  observe(view: GameView): void {
    if (view.round !== this.round) {
      this.round = view.round;
      this.undealt.clear();
      this.asOf = 0;
      this.held.clear();
      this.mine.clear();
      this.read = { trick: 0, play: 0 };
      this.owing = null;
    }
    this.follow(view);
    if (view.peek) this.learn(view, view.peek);
  }

  /** The seat (as Bendt) put these cards back under the pile. */
  discarded(view: GameView, cards: readonly CardId[]): void {
    this.learn(view, [...this.known(view), ...cards]);
  }

  /** The seat gave this card away under the table. */
  gave(card: CardId, to: SeatIdx): void {
    this.owing = null;
    this.mine.delete(card);
    this.held.set(card, to);
  }

  /** Cards known to be in another player's hand right now. */
  whereabouts(view: GameView): ReadonlyMap<CardId, SeatIdx> {
    return view.round === this.round ? this.held : new Map();
  }

  /** This hand has changed out of sight, so nothing is certain about it any more. */
  private forget(seat: SeatIdx): void {
    for (const [card, s] of this.held) if (s === seat) this.held.delete(card);
  }

  /** Follow the known cards through what has happened since the seat was last asked. */
  private follow(view: GameView): void {
    const me = view.viewer;
    if (me === 'spectator' || !cursedSeasOn(view.config)) return;
    const n = view.seats.length;
    if (this.owing !== null && view.phase.t !== 'swap') {
      // The clock picked for the seat: it never saw which card went.
      this.forget(this.owing);
      this.mine.clear();
      this.owing = null;
    }
    for (
      ;
      this.read.trick < view.tricks.length;
      this.read = { trick: this.read.trick + 1, play: 0 }
    ) {
      const trick = view.tricks[this.read.trick] as Trick;
      for (; this.read.play < trick.plays.length; this.read.play++) {
        const { seat, card, target } = trick.plays[this.read.play] as PlayedCard;
        if (card === HIDDEN_CARD) this.forget(seat);
        this.held.delete(card);
        this.mine.delete(card);
        if (card === UNDER_THE_TABLE && target !== undefined && seat !== me && target !== me) {
          this.forget(seat);
          this.forget(target);
        }
      }
      if (!trick.done) break;
      if (this.read.trick + 1 === (view.config.handSizes[view.round] as number)) continue;
      if (trick.plays.some((p) => p.card === MAELSTROM)) {
        const before = [...this.held];
        this.held.clear();
        for (const card of this.mine) this.held.set(card, (me + 1) % n);
        for (const [card, seat] of before) this.held.set(card, (seat + 1) % n);
        this.mine.clear();
      }
      if (drewWithBendt(view, trick) && trick.winner !== me) this.forget(trick.winner as SeatIdx);
    }
    this.mine = new Set(view.hand);
    // Cards that have turned up: in the seat's own hand, or face up once the fog lifted.
    for (const card of view.hand) {
      this.held.delete(card);
      // Drawn with Bendt: it can still be passed on, so it no longer counts as undealt.
      this.undealt.delete(card);
    }
    for (const t of view.tricks) for (const p of t.plays) this.held.delete(p.card);
    if (view.phase.t === 'look' && view.peeked) this.held.set(view.peeked, view.phase.target);
    if (view.phase.t === 'swap' && [view.phase.actor, view.phase.target].includes(me)) {
      this.owing = view.phase.actor === me ? view.phase.target : view.phase.actor;
    }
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
    for (const card of cards) this.held.delete(card);
    this.asOf = view.tricks.filter((t) => t.done).length;
  }
}

/** Whether this trick's winner took it with Bendt, and so could draw from the pile. */
function drewWithBendt(view: GameView, trick: Trick): boolean {
  if (!view.config.pirateAbilities || trick.winner === null) return false;
  const play = trick.plays.find((p) => p.seat === trick.winner);
  const k = play && cardKind(play.card);
  return k?.kind === 'pirate' && k.name === 'bendt';
}

/** Whether a Bendt ability (by anyone but the viewer) opened after the first `from` tricks. */
function bendtDrewSince(view: GameView, from: number): boolean {
  if (!view.config.pirateAbilities) return false;
  const done = view.tricks.filter((t) => t.done);
  const last = view.config.handSizes[view.round] as number;
  return done.some(
    (t, i) => i >= from && i + 1 < last && t.winner !== view.viewer && drewWithBendt(view, t),
  );
}

/**
 * Seats known to be out of a suit: a numbered card of another suit means they could not follow,
 * unless it was played face down. A void belongs to the hand, so it moves with one that is passed
 * on and is uncertain once a card has been swapped into it.
 */
export function knownVoids(view: GameView): Set<Suit>[] {
  let voids = view.seats.map(() => new Set<Suit>());
  for (const t of view.tricks) {
    t.plays.forEach((p, i) => {
      if (p.card === UNDER_THE_TABLE && p.target !== undefined) {
        voids[p.seat]?.clear();
        voids[p.target]?.clear();
      }
      if (playedFaceDown(t.plays, i)) return;
      const led = ledSuit(t.plays.slice(0, i));
      const e = effective(p);
      if (led && e.kind === 'number' && e.suit !== led) voids[p.seat]?.add(led);
    });
    if (t.done && t.plays.some((p) => p.card === MAELSTROM)) {
      voids = voids.map((_, seat) => voids[(seat + voids.length - 1) % voids.length] as Set<Suit>);
    }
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
    ...(memory && { held: memory.whereabouts(view) }),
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
  const pool = k.held?.size ? k.unseen.filter((c) => !k.held?.has(c)) : k.unseen.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j] as CardId, pool[i] as CardId];
  }
  const order = seats.slice().sort((a, b) => (k.voids[b]?.size ?? 0) - (k.voids[a]?.size ?? 0));
  const hands = new Map<SeatIdx, CardId[]>();
  for (const seat of order) {
    const want = sizes[seat] ?? 0;
    const hand: CardId[] = [];
    for (const [card, holder] of k.held ?? []) {
      if (holder === seat && hand.length < want) hand.push(card);
    }
    for (let i = 0; i < pool.length && hand.length < want;) {
      if (fits(pool[i] as CardId, k.voids[seat])) hand.push(...pool.splice(i, 1));
      else i++;
    }
    while (hand.length < want && pool.length > 0) hand.push(pool.shift() as CardId);
    hands.set(seat, hand);
  }
  return hands;
}

/**
 * A plausible deal like `sampleHands`, with a guess at the cards lying face down on the table too:
 * for each, one its player might have held.
 */
export function sampleTable(
  k: Knowledge,
  seats: readonly SeatIdx[],
  sizes: readonly number[],
  plays: readonly PlayedCard[],
  rng: Rng,
): { hands: Map<SeatIdx, CardId[]>; plays: readonly PlayedCard[] } {
  const blind = plays.flatMap((p) => (p.card === HIDDEN_CARD ? [p.seat] : []));
  if (blind.length === 0) return { hands: sampleHands(k, seats, sizes, rng), plays };
  const all = [...new Set([...seats, ...blind])];
  const before = sizes.map((size, seat) => size + (blind.includes(seat) ? 1 : 0));
  const hands = sampleHands(k, all, before, rng);
  const shown = plays.map((p): PlayedCard => {
    if (p.card !== HIDDEN_CARD) return p;
    const hand = hands.get(p.seat) ?? [];
    const [card] = hand.splice(Math.floor(rng() * hand.length), 1);
    if (card === undefined) return p;
    return cardKind(card).kind === 'tigress'
      ? { seat: p.seat, card, as: rng() < 0.5 ? 'pirate' : 'escape' }
      : { seat: p.seat, card };
  });
  return { hands, plays: shown };
}
