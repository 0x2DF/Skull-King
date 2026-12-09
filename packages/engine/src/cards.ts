import type { CardId, CardKind, GameConfig, MermaidName, PirateName, Suit } from './types.ts';

const SUITS: Suit[] = ['parrot', 'chest', 'map', 'roger'];
const PIRATES: PirateName[] = ['rosie', 'bendt', 'rascal', 'juanita', 'harry'];
const MERMAIDS: MermaidName[] = ['syrena', 'sirena'];

/**
 * Card layout (stable ids):
 *   1–14 parrot, 15–28 chest, 29–42 map, 43–56 roger (id = base + value - 1)
 *   57–61 escape, 62–66 pirates, 67 tigress, 68 skull king, 69–70 mermaids,
 *   71–72 loot, 73 kraken, 74 white whale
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
  return m;
})();

export const FULL_DECK_SIZE = CARDS.size; // 74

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
    out.push(id);
  }
  return out;
}
