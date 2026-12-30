import type { ReactElement } from 'react';
import { isCursed } from '@skull-king/engine';
import type { CardKind, CursedCard, Suit } from '@skull-king/engine';

// Colour-blind-safe (Okabe–Ito), and each suit has its own shape so colour is never needed.
const SUITS: Record<Suit, { fill: string; ink: string; path: string }> = {
  // feather
  parrot: { fill: '#009E73', ink: '#fff', path: 'M17 3C9 4 6 9 6 15l-3 6 2 1 3-5c6 0 10-6 9-14z' },
  // chest
  chest: { fill: '#F0E442', ink: '#1a1405', path: 'M3 10c0-6 18-6 18 0zM3 12h7v3h4v-3h7v8H3z' },
  // folded map
  map: { fill: '#CC79A7', ink: '#1a1405', path: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z' },
  // skull
  roger: {
    fill: '#111',
    ink: '#fff',
    path: 'M12 2c-5 0-9 3.500-9 8 0 3 1.500 4.500 3 5.500V20h3v-2h2v2h2v-2h2v2h3v-4.500c1.500-1 3-2.500 3-5.500 0-4.500-4-8-9-8zM8.500 13a2 2 0 110-4 2 2 0 010 4zm7 0a2 2 0 110-4 2 2 0 010 4z',
  },
};

export type SpecialKind = Exclude<CardKind['kind'], 'number'>;

/** A plain silhouette in the current colour. */
const shape = (d: string) => <path fill="currentColor" fillRule="evenodd" d={d} />;
const lines = (d: string) => (
  <path
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    d={d}
  />
);

/** The Cursed Seas cards share their colours: the icon tells them apart. Placeholders for now. */
const CURSED: Record<CursedCard, [name: string, icon: ReactElement]> = {
  // spyglass
  lookout: [
    'Lookout',
    shape('M2 15l9-5 2 4-9 5zM12 9l5-3 2.500 5-5 3zM18 4.500l3-1.500 3 6-3 1.500z'),
  ],
  // compass
  navigator: [
    'Navigator',
    shape(
      'M12 1a11 11 0 100 22 11 11 0 000-22zm0 3a8 8 0 110 16 8 8 0 010-16zM17 7l-3.500 6.500L7 17l3.500-6.500z',
    ),
  ],
  // banks of fog
  fogBank: ['Fog Bank', lines('M3 6h12M8 11h13M2 16h14M9 21h11')],
  // a note
  siren: ['Siren', shape('M8 3l13-2v15a3.500 3 0 11-3-3V6L11 7.500V19a3.500 3 0 11-3-3z')],
  // two arrows
  underTheTable: ['Table swap', lines('M3 8h17l-5-5M21 16H4l5 5')],
  // a keg
  powderKeg: [
    'Powder Keg',
    shape('M6 2h12c3 6 3 14 0 20H6C3 16 3 8 6 2zM5 7v2h14V7zM5 15v2h14v-2z'),
  ],
  // up and down
  nethersea: ['Nethersea', lines('M7 21V3L3 7M7 3l4 4M17 3v18l-4-4M17 21l4-4')],
  // a rat
  shipsRat: [
    'Rat',
    shape(
      'M2 15c1-5 5-8 10-8a3 3 0 015-1c3 1 5 4 6 7l-3 3h-9c-3 0-4 2-2 4l-2 1c-3-2-5-3-5-6zM18 10a1 1 0 100 2 1 1 0 000-2z',
    ),
  ],
  // three heads
  hydra: ['Hydra', lines('M12 22V4M12 22C5 20 3 14 5 7M12 22c7-2 9-8 7-15M10 4h4M3 7h4M17 7h4')],
  // a ship
  ghostShip: [
    'Ghost Ship',
    shape('M11 1h2v2c5 2 7 6 7 11h-7v2h9c-1 4-3 6-5 6H7c-2 0-4-2-5-6h9v-2H4c0-5 2-9 7-11z'),
  ],
  // a whirl
  maelstrom: [
    'Maelstrom',
    lines('M12 12c2-1 3 2 0 3-4 1-6-4-2-7 6-3 11 3 8 9-4 6-15 4-16-4C2 6 8 2 14 3'),
  ],
  // a book
  ledger: [
    'Ledger',
    shape('M4 2h15v16H6.500a1.500 1.500 0 000 2H19v2H6a3 3 0 01-3-3V3zM7 6v2h8V6zM7 10v2h8v-2z'),
  ],
  // a bottle
  bottle: ['Bottle', shape('M9 1h6v3h-1v4c3 1 4 3 4 6v9H6v-9c0-3 1-5 4-6V4H9zM9 14v5h6v-5z')],
};

/** Name, colours and icon of each special card, the way SUITS has them for numbered cards. */
const SPECIALS: Record<
  Exclude<SpecialKind, CursedCard>,
  { name: string; fill: string; ink: string; icon: ReactElement }
> = {
  escape: {
    name: 'Escape',
    fill: '#2f6fc4',
    ink: '#fff',
    icon: (
      <>
        <path
          fill="currentColor"
          d="M4 2h2.200v20H4zM7.500 3.500c4.500-2.500 7 2 13 0v10.500c-6 2-8.500-2.500-13 0z"
        />
      </>
    ),
  },
  pirate: {
    name: 'Pirate',
    fill: '#c62828',
    ink: '#fff',
    icon: (
      <>
        <g
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3.500 2.500c.5 7 5 11.500 12 14.500M20.500 2.500c-.5 7-5 11.500-12 14.500" />
          <path d="M13.300 19.600l4.400-4.800M10.700 19.600l-4.400-4.800M17 18.200l3.200 3.300M7 18.200l-3.200 3.300" />
        </g>
      </>
    ),
  },
  tigress: {
    name: 'Tigress',
    fill: 'linear-gradient(135deg,#c62828 50%,#2f6fc4 50%)',
    ink: '#fff',
    icon: (
      <>
        <g fill="currentColor">
          <ellipse cx="4.600" cy="11" rx="2.300" ry="3" />
          <ellipse cx="9" cy="5.800" rx="2.400" ry="3.300" />
          <ellipse cx="15" cy="5.800" rx="2.400" ry="3.300" />
          <ellipse cx="19.400" cy="11" rx="2.300" ry="3" />
          <path d="M12 11c-3.500 0-7 4.500-7 7.500 0 2 1.500 3 3.300 3 1.500 0 2.400-.7 3.700-.7s2.200.7 3.700.7c1.800 0 3.300-1 3.300-3 0-3-3.500-7.500-7-7.500z" />
        </g>
      </>
    ),
  },
  skullKing: {
    name: 'Skull King',
    fill: '#111',
    ink: '#ffc531',
    icon: (
      <>
        <g fill="currentColor">
          <path d="M4 1.500l4 3.300L12 .8l4 4 4-3.300-1.200 7.200H5.200z" />
          <path
            fillRule="evenodd"
            d="M4.800 10h14.400c.5 1 .6 2 .6 3 0 2.400-1.200 3.800-2.800 4.700V22h-2.400v-1.800h-1.600V22h-2v-1.800H9.400V22H7v-4.300c-1.600-.9-2.800-2.300-2.800-4.700 0-1 .1-2 .6-3zM8.700 16.300a2 2 0 100-4 2 2 0 000 4zm6.600 0a2 2 0 100-4 2 2 0 000 4z"
          />
        </g>
      </>
    ),
  },
  mermaid: {
    name: 'Mermaid',
    fill: '#1fb5ad',
    ink: '#06282b',
    icon: (
      <>
        <path
          fill="currentColor"
          d="M12 3C6 3 2 7.500 2 12.500c0 2 1 3.500 2.500 4.300L9 19l-1.500 2.500h9L15 19l4.500-2.200c1.500-.8 2.500-2.300 2.500-4.300C22 7.500 18 3 12 3z"
        />
        <g fill="none" stroke="#1fb5ad" strokeWidth="1.500" strokeLinecap="round">
          <path d="M12 6v11M7.500 7.500l3 9.500M16.500 7.500l-3 9.500M4.700 11.500l4.300 5M19.300 11.500l-4.300 5" />
        </g>
      </>
    ),
  },
  loot: {
    name: 'Loot',
    fill: '#d99a1c',
    ink: '#2a1405',
    icon: (
      <>
        <g fill="currentColor">
          <rect x="1.2" y="18.9" width="6.400" height="2.900" rx="1.200" />
          <rect x="1.2" y="15.3" width="6.400" height="2.900" rx="1.200" />
          <rect x="1.2" y="11.8" width="6.400" height="2.900" rx="1.200" />
          <rect x="8.8" y="18.9" width="6.400" height="2.900" rx="1.200" />
          <rect x="8.8" y="15.3" width="6.400" height="2.900" rx="1.200" />
          <rect x="8.8" y="11.8" width="6.400" height="2.900" rx="1.200" />
          <rect x="8.8" y="8.2" width="6.400" height="2.900" rx="1.200" />
          <rect x="8.8" y="4.7" width="6.400" height="2.900" rx="1.200" />
          <rect x="8.8" y="1.1" width="6.400" height="2.900" rx="1.200" />
          <rect x="16.4" y="18.9" width="6.400" height="2.900" rx="1.200" />
          <rect x="16.4" y="15.3" width="6.400" height="2.900" rx="1.200" />
          <rect x="16.4" y="11.8" width="6.400" height="2.900" rx="1.200" />
          <rect x="16.4" y="8.2" width="6.400" height="2.900" rx="1.200" />
        </g>
      </>
    ),
  },
  kraken: {
    name: 'Kraken',
    fill: '#7a1230',
    ink: '#fff',
    icon: (
      <>
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M4 21.500c7.500 0 15.500-2.500 15.500-10.500 0-5-3.500-8-7.500-8s-6.500 2.700-6.500 6 2.300 5 4.600 5 3.900-1.600 3.900-3.500-1.200-2.700-2.500-2.700"
        />
        <g fill="#7a1230">
          <circle cx="9.500" cy="20.600" r=".9" />
          <circle cx="14.500" cy="18.700" r=".9" />
          <circle cx="18.300" cy="15" r=".9" />
          <circle cx="19.200" cy="10" r=".9" />
          <circle cx="16.500" cy="5" r=".9" />
          <circle cx="11.500" cy="3.200" r=".9" />
          <circle cx="6.500" cy="6.300" r=".9" />
        </g>
      </>
    ),
  },
  whale: {
    name: 'White Whale',
    fill: '#f2f4f7',
    ink: '#24405c',
    icon: (
      <>
        <path
          fill="currentColor"
          d="M12 22.500c-1.800-3-2.300-6.500-2-10C5.500 12.300 2 9 1 2.500c4.500.3 9 1.800 11 6 2-4.200 6.500-5.700 11-6-1 6.500-4.500 9.800-9 10 .3 3.500-.2 7-2 10z"
        />
      </>
    ),
  },
};

export interface CardFace {
  fill: string;
  ink: string;
  icon: ReactElement;
  /** What stands next to the icon: a number's value, or a special card's name. */
  value?: number;
  name?: string;
}

/** The colours and icon that stand for a card wherever its art is too small to read. */
export function faceOf(
  kind: Extract<CardKind, { kind: 'number' }> | { kind: SpecialKind },
): CardFace {
  if (kind.kind !== 'number') {
    const { kind: special } = kind;
    if (!isCursed(special)) return SPECIALS[special];
    const [name, icon] = CURSED[special];
    return { name, icon, fill: '#17555a', ink: '#c9ffe9' };
  }
  const { fill, ink, path } = SUITS[kind.suit];
  const icon = <path d={path} fill="currentColor" fillRule="evenodd" />;
  return { fill, ink, icon, value: kind.value };
}
