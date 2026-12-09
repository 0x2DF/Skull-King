import { cardKind } from './cards.ts';
import type { CardId, CardKind, PlayedCard, SeatIdx, Suit } from './types.ts';

/** What a played card counts as in its trick. Tigress resolves through the stored choice. */
export type Effective =
  | { kind: 'number'; suit: Suit; value: number }
  | { kind: 'escape' }
  | { kind: 'loot' }
  | { kind: 'pirate' }
  | { kind: 'skullKing' }
  | { kind: 'mermaid' }
  | { kind: 'kraken' }
  | { kind: 'whale' };

/** A card as it reads on its own, before the Kraken or the Whale change anything. */
export function effective(play: Pick<PlayedCard, 'card' | 'as'>): Effective {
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
    default:
      return { kind: k.kind };
  }
}

/** Which beast, if any, decides the trick: when both are in it, the one played second wins. */
export function decidingBeast(
  plays: readonly Pick<PlayedCard, 'card' | 'as'>[],
): 'kraken' | 'whale' | null {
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
export function effectiveTrick(plays: readonly Pick<PlayedCard, 'card' | 'as'>[]): Effective[] {
  const eff = plays.map(effective);
  if (decidingBeast(plays) !== 'whale') return eff;
  return eff.map((e) => (e.kind === 'number' || e.kind === 'loot' ? e : { kind: 'escape' }));
}

/**
 * The suit that must be followed, or null when there is none (yet).
 * The first numbered card sets it, unless a character/beast card came first (no suit for the
 * trick). Escapes and Loot are skipped: the next card sets the suit.
 */
export function ledSuit(plays: readonly Pick<PlayedCard, 'card' | 'as'>[]): Suit | null {
  for (const p of plays) {
    const e = effective(p);
    if (e.kind === 'escape' || e.kind === 'loot') continue;
    return e.kind === 'number' ? e.suit : null;
  }
  return null;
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
 * Escape, Loot, Kraken, Whale) can always be played, only numbered cards are restricted.
 */
function breaksSuit(kind: CardKind, suit: Suit): boolean {
  switch (kind.kind) {
    case 'number':
      return kind.suit !== suit;
    default:
      return false;
  }
}

/**
 * Cards a player may play. Pure on purpose: the client calls it with the data in its view.
 */
export function legalPlaysFor(
  hand: readonly CardId[],
  trickPlays: readonly Pick<PlayedCard, 'card' | 'as'>[],
): CardId[] {
  const suit = ledSuit(trickPlays);
  if (suit === null) return [...hand];
  const mustFollow = hand.some((c) => {
    const k = cardKind(c);
    return k.kind === 'number' && k.suit === suit;
  });
  if (!mustFollow) return [...hand];
  return hand.filter((c) => !breaksSuit(cardKind(c), suit));
}
