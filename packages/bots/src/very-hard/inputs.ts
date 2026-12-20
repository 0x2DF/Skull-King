import {
  cardKind,
  effective,
  decidingBeast,
  ledSuit,
  trickBonuses,
  trickOutcome,
  type CardId,
  type PlayedCard,
  type Suit,
} from '@skull-king/engine';
import { knownVoids } from '../knowledge.ts';
import { CARDS, FACTS, IN, MAX_HAND, NEED_COUNTS, OUT, SEATS } from './layout.ts';
import { surelyUndealt, type Position } from './position.ts';

const SUIT: Record<Suit, number> = { parrot: 0, chest: 1, map: 2, roger: 3 };

/** Everything the seat can see, as the inputs that are not 0 with their values. */
export function encode(v: Position): [number, number][] {
  const out: [number, number][] = [];
  const set = (at: number, x = 1) => out.push([at, x]);
  const n = v.players;
  const seat = (s: number) => (s + n - v.me) % n;
  const card = (c: CardId) => c - 1;

  const seen = new Set<CardId>(v.hand);
  for (const c of v.hand) set(IN.hand + card(c));
  const all = v.tricks.map((t) => t.plays);
  if (v.plays.length > 0) all.push(v.plays);
  all.forEach((plays, t) => {
    for (const p of plays) {
      seen.add(p.card);
      set(IN.playedBy + seat(p.seat) * CARDS + card(p.card));
      set(IN.playedIn + t * CARDS + card(p.card));
      if (cardKind(p.card).kind === 'tigress') set(IN.tigressAs + (p.as === 'escape' ? 1 : 0));
    }
    set(IN.led + t * SEATS + seat((plays[0] as PlayedCard).seat));
  });
  if (v.plays.length === 0 && v.tricks.length < v.handSize) {
    // Left of the dealer leads the first trick; after that the one asked with nothing on the
    // table is the one leading.
    const leader = v.tricks.length === 0 ? (v.dealer + 1) % n : v.me;
    set(IN.led + v.tricks.length * SEATS + seat(leader));
  }
  v.tricks.forEach((trick, t) => {
    if (trick.winner !== null) set(IN.took + t * SEATS + seat(trick.winner));
  });
  for (const p of v.plays) set(IN.table + seat(p.seat) * CARDS + card(p.card));
  for (const c of v.deck) {
    if (seen.has(c)) continue;
    if (!surelyUndealt(v, c)) set(IN.unseen + card(c));
    if (v.known.has(c)) set(IN.undealt + card(c));
  }
  if (v.stale) set(IN.stale);

  const voids = knownVoids({
    seats: Array.from({ length: n }),
    tricks: all.map((plays) => ({ plays })),
  } as unknown as Parameters<typeof knownVoids>[0]);
  for (let s = 0; s < n; s++) {
    const at = seat(s);
    for (const suit of voids[s] as Set<Suit>) set(IN.voids + at * 4 + SUIT[suit]);
    const bid = v.bids[s] as number;
    const won = v.won[s] as number;
    if (!v.bidsHidden) set(IN.bids + at * (MAX_HAND + 1) + bid);
    set(IN.won + at * (MAX_HAND + 1) + won);
    if (!v.bidsHidden) set(IN.needs + at * NEED_COUNTS + Math.max(bid - won, -2) + 2);
    const behind = (v.scores[s] as number) - (v.scores[v.me] as number);
    if (behind !== 0) set(IN.scores + at, Math.fround(behind / 100));
    if (v.cannonball[s]) set(IN.cannonball + at);
    const wager = v.wagers[s] as number;
    if (wager > 0) set(IN.wagers + at * 2 + wager / 10 - 1);
    const changed = v.changed[s] as number;
    if (changed !== 0) set(IN.changed + at * 2 + (changed > 0 ? 1 : 0));
  }
  if (v.bidsHidden) set(IN.bidsHidden);

  set(IN.left + v.handSize - v.tricks.length - 1);
  set(IN.behind + n - 1 - v.plays.length);
  const winning = trickOutcome(v.plays, n).winner;
  if (winning !== null) set(IN.winning + seat((v.plays[winning] as PlayedCard).seat));
  if (!v.bidsHidden) {
    const bids = v.bids.reduce((a, b) => a + b, 0);
    set(IN.balance + Math.max(-10, Math.min(10, bids - v.handSize)) + 10);
  }

  set(IN.players + n - 3);
  set(IN.dealer + seat(v.dealer));
  set(IN.handSize + v.handSize - 1);
  set(IN.round + v.round);
  v.later.forEach((h, i) => set(IN.later + i, Math.fround(h / 10)));
  if (v.rascal) set(IN.rascal);
  if (v.cannonsHidden) set(IN.cannonsHidden);
  if (v.asked !== null) set(IN.asked + v.asked);
  return out;
}

/** Something a seat can decide to do. */
export type Choice =
  | { t: 'bid'; n: number }
  | { t: 'card'; card: CardId; as?: 'pirate' | 'escape' }
  | { t: 'cannon'; ball: boolean }
  /** Rosie: who leads, in steps to the left. */
  | { t: 'leader'; steps: number }
  | { t: 'discard'; card: CardId }
  | { t: 'wager'; amount: 0 | 10 | 20 }
  | { t: 'change'; delta: -1 | 0 | 1 };

/** Which output of the network scores a choice. */
export function outputOf(c: Choice): number {
  switch (c.t) {
    case 'bid':
      return c.n;
    case 'card':
      return c.as === 'escape' ? OUT.card + CARDS : OUT.card + c.card - 1;
    case 'cannon':
      return OUT.cannon + (c.ball ? 1 : 0);
    case 'leader':
      return OUT.leader + c.steps;
    case 'discard':
      return OUT.discard + c.card - 1;
    case 'wager':
      return OUT.wager + c.amount / 10;
    case 'change':
      return OUT.change + c.delta + 1;
  }
}

/** The cards that would take the trick from the play winning it if they came next. */
function beats(plays: readonly PlayedCard[], win: number): (card: CardId) => boolean {
  const mine = effective(plays[win] as PlayedCard);
  const values = plays.map((p) => {
    const e = effective(p);
    return e.kind === 'number' ? e.value : 0;
  });
  const whaleDecides = decidingBeast(plays) === 'whale';
  // Under the Whale the first of the highest numbers wins.
  const top = Math.max(0, ...values);
  const survives = top > 0 && values.indexOf(top) === win;
  const skullKingPlayed = plays.some((p) => effective(p).kind === 'skullKing');

  return (card) => {
    const k = cardKind(card);
    if (k.kind === 'kraken') return true;
    if (whaleDecides) return k.kind === 'number' && k.value > (values[win] as number);
    if (k.kind === 'whale') return !survives;
    // Pirates, the Tigress (as a pirate), the Skull King and mermaids.
    const character =
      k.kind === 'pirate' || k.kind === 'tigress' || k.kind === 'skullKing' || k.kind === 'mermaid';
    switch (mine.kind) {
      case 'skullKing':
        return k.kind === 'mermaid';
      case 'mermaid':
        return !skullKingPlayed && (k.kind === 'pirate' || k.kind === 'tigress');
      case 'pirate':
        return k.kind === 'skullKing';
      case 'number':
        if (character) return true;
        if (k.kind !== 'number') return false;
        if (k.suit === mine.suit) return k.value > mine.value;
        return k.suit === 'roger' && mine.suit !== 'roger';
      default:
        // So far there are only Escapes and Loot.
        return character || k.kind === 'number';
    }
  };
}

/** Facts of each move the rules allow: what the trainer's `Describer` works out. */
export function describer(v: Position): (choice: Choice) => Float32Array {
  const gone = new Set<CardId>(v.hand);
  for (const t of v.tricks) for (const p of t.plays) gone.add(p.card);
  for (const p of v.plays) gone.add(p.card);
  const unseen = v.deck.filter((c) => !gone.has(c) && (v.stale || !v.known.has(c)));

  const strength = (card: CardId, as?: 'pirate' | 'escape') => {
    const lone: PlayedCard[] = [{ seat: 0, card, ...(as && { as }) }];
    return unseen.filter(beats(lone, 0)).length;
  };
  const needs = (s: number) => (v.bids[s] as number) - (v.won[s] as number);

  return (choice) => {
    const f = new Float32Array(FACTS);
    // The seat it hands the trick or the lead to: still short of its bid, on it, or past it.
    const goesTo = (s: number) => {
      f[9 + (1 - Math.sign(needs(s)))] = 1;
    };
    // How many unseen cards beat it if it is led, and the share of the hand that is weaker.
    const own = (card: CardId, as?: 'pirate' | 'escape') => {
      const s = strength(card, as);
      f[6] = s / 60;
      const weaker = v.hand.filter((c) => c !== card && strength(c) > s).length;
      f[7] = weaker / Math.max(v.hand.length, 2);
    };
    switch (choice.t) {
      case 'card': {
        const { card, as } = choice;
        own(card, as);
        const led = ledSuit(v.plays);
        const plays: PlayedCard[] = [...v.plays, { seat: v.me, card, ...(as && { as }) }];
        const winner = trickOutcome(plays, v.players).winner;
        const wants = needs(v.me) > 0;
        if (winner === plays.length - 1) {
          f[0] = 1;
          f[wants ? 13 : 14] = 1;
          if (plays.length === v.players) {
            f[1] = 1;
          } else {
            const n = unseen.filter(beats(plays, winner)).length;
            f[2] = n / 20;
            f[n === 0 ? 1 : n <= 2 ? 3 : n <= 6 ? 4 : 5] = 1;
          }
        } else {
          f[wants ? 15 : 16] = 1;
          if (winner === null) f[8] = 1;
          else goesTo((plays[winner] as PlayedCard).seat);
        }
        const seat = winner === null ? null : (plays[winner] as PlayedCard).seat;
        const trick = { leader: (plays[0] as PlayedCard).seat, plays, done: true, winner: seat };
        f[17] = trickBonuses(trick, 0).reduce((sum, b) => sum + b.points, 0) / 40;
        f[18] = (v.players - plays.length) / 7;
        const k = cardKind(card);
        if (led && k.kind === 'number') f[19] = k.suit !== led ? 1 : 0;
        break;
      }
      case 'discard':
        own(choice.card);
        break;
      case 'leader':
        goesTo((v.me + choice.steps) % v.players);
        break;
      case 'bid':
        f[12] = choice.n / v.handSize;
        break;
      case 'change':
        f[12] = ((v.bids[v.me] as number) + choice.delta) / v.handSize;
        break;
    }
    return f;
  };
}
