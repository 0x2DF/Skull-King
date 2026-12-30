import { CURSED_CARDS } from './types.ts';
import type {
  CardId,
  CardKind,
  CursedCard,
  GameConfig,
  MermaidName,
  PirateName,
  Suit,
} from './types.ts';

const SUITS: Suit[] = ['parrot', 'chest', 'map', 'roger'];
const PIRATES: PirateName[] = ['rosie', 'bendt', 'rascal', 'juanita', 'harry'];
const MERMAIDS: MermaidName[] = ['alyra', 'sirena'];

/**
 * Card layout (stable ids):
 *   1–14 parrot, 15–28 chest, 29–42 map, 43–56 roger (id = base + value - 1)
 *   57–61 escape, 62–66 pirates, 67 tigress, 68 skull king, 69–70 mermaids,
 *   71–72 loot, 73 kraken, 74 white whale,
 *   75–87 the Cursed Seas cards, in the order of `CURSED_CARDS`
 */
export const CARDS: ReadonlyMap<CardId, CardKind> = (() => {
  const m = new Map<CardId, CardKind>();
  let id = 1;
  for (const suit of SUITS) {
    for (let v = 1; v <= 14; v++) m.set(id++, { kind: 'number', suit, value: v as never });
  }
  for (let i = 0; i < 5; i++) m.set(id++, { kind: 'escape' });
  for (const name of PIRATES) m.set(id++, { kind: 'pirate', name });
  m.set(id++, { kind: 'tigress' });
  m.set(id++, { kind: 'skullKing' });
  for (const name of MERMAIDS) m.set(id++, { kind: 'mermaid', name });
  m.set(id++, { kind: 'loot' });
  m.set(id++, { kind: 'loot' });
  m.set(id++, { kind: 'kraken' });
  m.set(id++, { kind: 'whale' });
  for (const kind of CURSED_CARDS) m.set(id++, { kind });
  return m;
})();

export const FULL_DECK_SIZE = CARDS.size; // 87

/** Ids from here on belong to the Cursed Seas. */
const FIRST_CURSED = 75;

/** Whether a card belongs to the Cursed Seas, from its id alone. */
export const isCursedId = (id: CardId): boolean => id >= FIRST_CURSED;

/** What stands for a card that is face down to whoever is looking. Never a real card. */
export const HIDDEN_CARD: CardId = 0;

export const isCursed = (kind: CardKind['kind']): kind is CursedCard =>
  (CURSED_CARDS as readonly string[]).includes(kind);

/** The id of a Cursed Seas card. */
export const cursedCard = (kind: CursedCard): CardId => FIRST_CURSED + CURSED_CARDS.indexOf(kind);

/** Whether any Cursed Seas card is in this game's deck. */
export const cursedSeasOn = (config: Pick<GameConfig, 'cursed'>): boolean =>
  CURSED_CARDS.some((kind) => config.cursed?.[kind]);

export function cardKind(id: CardId): CardKind {
  const k = CARDS.get(id);
  if (!k) throw new Error(`unknown card id ${id}`);
  return k;
}

/** The cards in play for a config, in id order. */
export function buildDeck(config: GameConfig): CardId[] {
  const out: CardId[] = [];
  for (const [id, k] of CARDS) {
    if (k.kind === 'tigress' && !config.cards.tigress) continue;
    if (k.kind === 'loot' && !config.cards.loot) continue;
    if (k.kind === 'kraken' && !config.cards.kraken) continue;
    if (k.kind === 'whale' && !config.cards.whale) continue;
    if (isCursed(k.kind) && !config.cursed?.[k.kind]) continue;
    out.push(id);
  }
  return out;
}
