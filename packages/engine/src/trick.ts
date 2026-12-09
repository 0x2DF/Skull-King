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

/** Index into `plays` of the winning play, or null if nobody wins. Base-game cards only. */
export function resolveTrick(plays: readonly PlayedCard[]): number | null {
  const eff = plays.map(effective);
  const first = (kind: Effective['kind']) => eff.findIndex((e) => e.kind === kind);

  const sk = first('skullKing');
  const mermaid = first('mermaid');
  const pirate = first('pirate');
  // Skull King beats pirates, a mermaid beats the Skull King (and, with all three, the first
  // mermaid wins), a pirate beats a mermaid.
  if (sk >= 0) return mermaid >= 0 ? mermaid : sk;
  if (pirate >= 0) return pirate;
  if (mermaid >= 0) return mermaid;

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
  if (best >= 0) return best;
  // Only escapes and loot: the first one played wins.
  return plays.length > 0 ? 0 : null;
}

/** Seat that won the trick, or null. */
export function trickWinner(plays: readonly PlayedCard[]): SeatIdx | null {
  const i = resolveTrick(plays);
  return i === null ? null : (plays[i] as PlayedCard).seat;
}

/**
 * Cards a player may play. Pure on purpose: the client calls it with the data in its view.
 * Written per card kind so M5 can extend it without growing one big conditional.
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
  return hand.filter((c) => {
    const k = cardKind(c);
    return k.kind !== 'number' || k.suit === suit; // special cards may always be played
  });
}
