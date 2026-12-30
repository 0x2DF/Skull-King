import type { Suit } from '@skull-king/engine';

// Colour-blind-safe (Okabe–Ito), and each suit has its own shape so colour is never needed.
export const SUITS: Record<Suit, { fill: string; ink: string; path: string }> = {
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

/** Suit icon and value, readable on a small card where the printed art is not. */
export function SuitBadge({ suit, value }: { suit: Suit; value: number }) {
  const s = SUITS[suit];
  return (
    <span className="suit-badge" data-suit={suit} style={{ background: s.fill, color: s.ink }}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={s.path} fill="currentColor" fillRule="evenodd" />
      </svg>
      <span aria-hidden="true">{value}</span>
    </span>
  );
}
