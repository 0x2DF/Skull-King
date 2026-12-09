import { cardKind, type CardId } from '@skull-king/engine';

/**
 * The only place that maps our CardIds to the card art. Files in /cards are named by the
 * reference Node project's ids (0 = card back); see tools/assets.
 */
const PIRATE_ART = { rosie: 6, bendt: 2, rascal: 5, juanita: 4, harry: 3 } as const;
const MERMAID_ART = { alyra: 8, sirena: 9 } as const;
const SUIT_ART_BASE = { parrot: 24, chest: 38, map: 52, roger: 10 } as const;

export const CARD_BACK = 0;
/** The Node project's escape art, shown for a Tigress played as an escape. */
export const TIGRESS_ESCAPE_ART = 66;

export function artId(card: CardId, as?: 'pirate' | 'escape'): number {
  const k = cardKind(card);
  switch (k.kind) {
    case 'number':
      return SUIT_ART_BASE[k.suit] + k.value - 1;
    case 'escape':
      return 66 + ((card - 57) % 5);
    case 'pirate':
      return PIRATE_ART[k.name];
    case 'tigress':
      return as === 'escape' ? TIGRESS_ESCAPE_ART : 7;
    case 'skullKing':
      return 1;
    case 'mermaid':
      return MERMAID_ART[k.name];
    case 'loot':
      return 71 + ((card - 71) % 2);
    case 'kraken':
      return 73;
    case 'whale':
      return 74;
  }
}

export const artUrl = (art: number): string => `/cards/${art}.webp`;

const SUIT_NAME = { parrot: 'Parrot', chest: 'Chest', map: 'Map', roger: 'Jolly Roger' } as const;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Accessible name for a card. */
export function cardLabel(card: CardId, as?: 'pirate' | 'escape'): string {
  const k = cardKind(card);
  switch (k.kind) {
    case 'number':
      return `${SUIT_NAME[k.suit]} ${k.value}`;
    case 'escape':
      return 'Escape';
    case 'pirate':
      return `Pirate ${cap(k.name)}`;
    case 'tigress':
      return as ? `Tigress (as ${as})` : 'Tigress';
    case 'skullKing':
      return 'Skull King';
    case 'mermaid':
      return `Mermaid ${cap(k.name)}`;
    case 'loot':
      return 'Loot';
    case 'kraken':
      return 'Kraken';
    case 'whale':
      return 'White Whale';
  }
}
