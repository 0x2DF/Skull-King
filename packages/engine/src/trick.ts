import { cardKind, cursedCard, HIDDEN_CARD, isCursedId } from './cards.ts';
import type { CardId, CardKind, ChoiceCard, PlayedCard, SeatIdx, Suit } from './types.ts';

/** What a played card counts as in its trick. Tigress resolves through the stored choice. */
export type Effective =
  | { kind: 'number'; suit: Suit; value: number }
  | { kind: 'escape' }
  | { kind: 'loot' }
  | { kind: 'pirate' }
  | { kind: 'skullKing' }
  | { kind: 'mermaid' }
  | { kind: 'kraken' }
  | { kind: 'whale' }
  | { kind: 'shipsRat' }
  /** The Nethersea: it can never win, so it is not even an Escape. */
  | { kind: 'nethersea' }
  /** Face down to whoever is looking. */
  | { kind: 'hidden' };

/** What decides how a card counts. */
export type Played = Pick<PlayedCard, 'card' | 'as' | 'suit'>;

/** A card as it reads on its own, before the Kraken or the Whale change anything. */
export function effective(play: Played): Effective {
  if (play.card === HIDDEN_CARD) return { kind: 'hidden' };
  const k: CardKind = cardKind(play.card);
  switch (k.kind) {
    case 'tigress':
      return { kind: play.as === 'pirate' ? 'pirate' : 'escape' };
    case 'number':
      return { kind: 'number', suit: k.suit, value: k.value };
    case 'pirate':
      return { kind: 'pirate' };
    case 'mermaid':
      return { kind: 'mermaid' };
    case 'lookout':
    case 'navigator':
    case 'fogBank':
    case 'siren':
    case 'underTheTable':
    case 'powderKeg':
    case 'hydra':
    case 'ghostShip':
    case 'maelstrom':
    case 'ledger':
    case 'bottle':
      return { kind: 'escape' };
    default:
      return { kind: k.kind };
  }
}

/** Which beast, if any, decides the trick: when both are in it, the one played second wins. */
export function decidingBeast(plays: readonly Played[]): 'kraken' | 'whale' | null {
  let beast: 'kraken' | 'whale' | null = null;
  for (const p of plays) {
    const e = effective(p).kind;
    if (e === 'kraken' || e === 'whale') beast = e;
  }
  return beast;
}

/**
 * Cards as they count once the whole trick is known. Under the White Whale every special card
 * (and a beaten Kraken) becomes an Escape; Loot keeps its identity so its alliance still reads
 * from the plays. Used for winners and for bonuses.
 */
export function effectiveTrick(plays: readonly Played[]): Effective[] {
  const eff = plays.map(effective);
  if (decidingBeast(plays) !== 'whale') return eff;
  return eff.map((e) => (e.kind === 'number' || e.kind === 'loot' ? e : { kind: 'escape' }));
}

/** Cards that leave it to the next one to set the suit. */
const UNSUITED = new Set<Effective['kind']>(['escape', 'loot', 'shipsRat', 'nethersea', 'hidden']);

/**
 * The suit that must be followed, or null when there is none (yet).
 * The first numbered card sets it, unless a character/beast card came first (no suit for the
 * trick). Escapes and Loot are skipped: the next card sets the suit. So are the Cursed Seas cards,
 * except a Navigator that led, which named one.
 */
export function ledSuit(plays: readonly Played[]): Suit | null {
  const named = plays[0]?.suit;
  if (named) return named;
  for (const p of plays) {
    const e = effective(p);
    if (UNSUITED.has(e.kind)) continue;
    return e.kind === 'number' ? e.suit : null;
  }
  return null;
}

const has = (plays: readonly Played[], card: CardId): boolean => plays.some((p) => p.card === card);

const WHALE: CardId = 74;
const NETHERSEA = cursedCard('nethersea');
const FOG_BANK = cursedCard('fogBank');
const SIREN = cursedCard('siren');
const POWDER_KEG = cursedCard('powderKeg');

/** Whether the Nethersea turns this trick upside down. */
export const isReversed = (plays: readonly Played[]): boolean => has(plays, NETHERSEA);

/**
 * The play the Powder Keg destroys, or null: the number with the highest face value. Ties go to
 * Jolly Roger, then the led suit, then the card played first.
 */
export function destroyedPlay(plays: readonly Played[]): number | null {
  if (!has(plays, POWDER_KEG)) return null;
  const suit = ledSuit(plays);
  let at: number | null = null;
  let top = -1;
  plays.forEach((p, i) => {
    const e = effective(p);
    if (e.kind !== 'number') return;
    const key = e.value * 3 + (e.suit === 'roger' ? 2 : e.suit === suit ? 1 : 0);
    if (key > top) {
      top = key;
      at = i;
    }
  });
  return at;
}

/** The winning play of a trick with Cursed Seas cards in it, when the Kraken does not decide. */
function cursedWinner(plays: readonly Played[], whale: boolean): number | null {
  const eff = effectiveTrick(plays);
  const reversed = isReversed(plays);
  const destroyed = destroyedPlay(plays);
  const suit = ledSuit(plays);
  /** The best of the plays with a score, the first of equals (in the Nethersea, the last). */
  const best = (score: (e: Effective) => number | null): number | null => {
    let at: number | null = null;
    let top = -Infinity;
    eff.forEach((e, i) => {
      const s = i === destroyed ? null : score(e);
      if (s === null || s < top || (s === top && !reversed)) return;
      top = s;
      at = i;
    });
    return at;
  };
  const kind = (...kinds: Effective['kind'][]) => best((e) => (kinds.includes(e.kind) ? 1 : null));
  const number = (score: (value: number, suit: Suit) => number | null) =>
    best((e) => (e.kind === 'number' ? score(e.value, e.suit) : null));

  if (whale) return number((v) => (reversed ? -v : v));

  const skullKing = kind('skullKing');
  const mermaid = kind('mermaid');
  const pirate = kind('pirate');
  const rat = kind('shipsRat');

  if (reversed) {
    if (rat !== null && skullKing === null) return rat;
    return (
      kind('escape', 'loot') ??
      // Off-suit beats the led suit, and both beat Jolly Roger; then low beats high.
      number((v, s) => (s === 'roger' ? 0 : s === suit ? 100 : 200) - v) ??
      // Skull King over mermaid over pirate over Skull King, and the Skull King if all are there.
      (skullKing !== null && (mermaid !== null || pirate === null)
        ? skullKing
        : skullKing !== null
          ? pirate
          : (mermaid ?? pirate))
    );
  }

  if (skullKing !== null) return mermaid ?? rat ?? skullKing;
  return (
    pirate ??
    mermaid ??
    number((v, s) => (s === 'roger' ? 100 + v : s === suit ? v : null)) ??
    // Nobody followed the suit the Navigator named.
    (plays[0]?.suit ? 0 : null) ??
    // The Powder Keg took the only card of the led suit: the next best number.
    number((v) => v) ??
    kind('escape', 'loot') ??
    rat
  );
}

/** How a finished trick resolved. `winner` is an index into `plays`, null when nobody wins. */
export interface TrickOutcome {
  winner: number | null;
  /** Set when the next leader is not the winner (Kraken, or a Whale trick with no numbers). */
  nextLeader: SeatIdx | null;
}

/**
 * Resolve a complete trick. `seats` is the number of players, used to find the player to the
 * left of the Kraken.
 */
export function trickOutcome(plays: readonly PlayedCard[], seats: number): TrickOutcome {
  const beast = decidingBeast(plays);
  if (beast === 'kraken') {
    const i = plays.findLastIndex((p) => effective(p).kind === 'kraken');
    const krakenSeat = (plays[i] as PlayedCard).seat;
    return { winner: null, nextLeader: (krakenSeat + 1) % seats };
  }
  if (plays.some((p) => p.card === HIDDEN_CARD || isCursedId(p.card))) {
    const winner = cursedWinner(plays, beast === 'whale');
    if (winner !== null || beast !== 'whale') return { winner, nextLeader: null };
    return { winner, nextLeader: (plays.find((p) => p.card === WHALE) as PlayedCard).seat };
  }
  const eff = effectiveTrick(plays);
  if (beast === 'whale') {
    let best = -1;
    let bestValue = -1;
    eff.forEach((e, i) => {
      if (e.kind === 'number' && e.value > bestValue) {
        bestValue = e.value;
        best = i;
      }
    });
    if (best >= 0) return { winner: best, nextLeader: null };
    const i = plays.findLastIndex((p) => effective(p).kind === 'whale');
    return { winner: null, nextLeader: (plays[i] as PlayedCard).seat };
  }

  const first = (kind: Effective['kind']) => eff.findIndex((e) => e.kind === kind);
  const sk = first('skullKing');
  const mermaid = first('mermaid');
  const pirate = first('pirate');
  // Skull King beats pirates, a mermaid beats the Skull King (and, with all three, the first
  // mermaid wins), a pirate beats a mermaid.
  if (sk >= 0) return { winner: mermaid >= 0 ? mermaid : sk, nextLeader: null };
  if (pirate >= 0) return { winner: pirate, nextLeader: null };
  if (mermaid >= 0) return { winner: mermaid, nextLeader: null };

  const suit = ledSuit(plays);
  let best = -1;
  let bestKey = -1;
  eff.forEach((e, i) => {
    if (e.kind !== 'number') return;
    // Jolly Roger trumps everything; otherwise only the led suit competes.
    const key = e.suit === 'roger' ? 100 + e.value : e.suit === suit ? e.value : -1;
    if (key > bestKey) {
      bestKey = key;
      best = i;
    }
  });
  if (best >= 0) return { winner: best, nextLeader: null };
  // Only escapes and loot: the first one played wins.
  return { winner: plays.length > 0 ? 0 : null, nextLeader: null };
}

/** Index into `plays` of the winning play, or null if nobody wins. */
export function resolveTrick(plays: readonly PlayedCard[], seats = 8): number | null {
  return trickOutcome(plays, seats).winner;
}

/** Seat that won the trick, or null. */
export function trickWinner(plays: readonly PlayedCard[], seats = 8): SeatIdx | null {
  const i = resolveTrick(plays, seats);
  return i === null ? null : (plays[i] as PlayedCard).seat;
}

/**
 * Whether a card is a numbered card of the suit that has to be followed. Per card kind, so a
 * new card type is one more case: every special card (Pirate, Tigress, Skull King, Mermaid,
 * Escape, Loot, Kraken, Whale, Cursed Seas) can always be played, only numbered cards are restricted.
 */
function breaksSuit(kind: CardKind, suit: Suit): boolean {
  switch (kind.kind) {
    case 'number':
      return kind.suit !== suit;
    default:
      return false;
  }
}

/** Where the cards played face down start: right after the Fog Bank. -1 when there is none. */
const fogAt = (plays: readonly Pick<PlayedCard, 'card'>[]): number =>
  plays.findIndex((p) => p.card === FOG_BANK);

/** Whether the next card is played face down, whatever suit was led. */
export const isFoggy = (plays: readonly Pick<PlayedCard, 'card'>[]): boolean => fogAt(plays) >= 0;

/** Whether this play of a trick was made face down. It stays so until the trick is done. */
export const playedFaceDown = (plays: readonly Pick<PlayedCard, 'card'>[], i: number): boolean => {
  const fog = fogAt(plays);
  return fog >= 0 && i > fog;
};

/** The player a Siren's Song in this trick is calling, who plays a random card. */
export const enchanted = (plays: readonly PlayedCard[]): SeatIdx | null =>
  plays.find((p) => p.card === SIREN)?.target ?? null;

/**
 * Who a Cursed Seas card can be aimed at. Pure like `legalPlaysFor`: the client and the bots
 * call it with what is in their view. Empty means the card does nothing.
 */
export function choiceTargets(
  card: Exclude<ChoiceCard, 'navigator'>,
  actor: SeatIdx,
  handCounts: readonly number[],
  plays: readonly Pick<PlayedCard, 'seat'>[],
): SeatIdx[] {
  // Nothing to give away: there is no swap to make.
  if (card === 'underTheTable' && handCounts[actor] === 0) return [];
  return handCounts.flatMap((count, seat) => {
    if (seat === actor || count === 0) return [];
    return card === 'siren' && plays.some((p) => p.seat === seat) ? [] : [seat];
  });
}

/**
 * Cards a player may play. Pure on purpose: the client calls it with the data in its view.
 */
export function legalPlaysFor(hand: readonly CardId[], trickPlays: readonly Played[]): CardId[] {
  const suit = isFoggy(trickPlays) ? null : ledSuit(trickPlays);
  if (suit === null) return [...hand];
  const mustFollow = hand.some((c) => {
    const k = cardKind(c);
    return k.kind === 'number' && k.suit === suit;
  });
  if (!mustFollow) return [...hand];
  return hand.filter((c) => !breaksSuit(cardKind(c), suit));
}
