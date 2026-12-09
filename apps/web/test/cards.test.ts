import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CARDS, cardKind } from '@skull-king/engine';
import { artId, cardLabel, TIGRESS_ESCAPE_ART } from '../src/cards.ts';

describe('card art mapping', () => {
  it('gives every card its own art file, which exists', () => {
    const seen = new Map<number, number>();
    for (const id of CARDS.keys()) {
      const art = artId(id);
      seen.set(art, (seen.get(art) ?? 0) + 1);
      expect(
        existsSync(new URL(`../public/cards/${art}.webp`, import.meta.url)),
        `art ${art}`,
      ).toBe(true);
    }
    expect(seen.size).toBe(74);
    expect(existsSync(new URL('../public/cards/0.webp', import.meta.url))).toBe(true);
  });
  it('maps named cards to the reference art ids', () => {
    const find = (f: (k: ReturnType<typeof cardKind>) => boolean) =>
      [...CARDS].find(([, k]) => f(k))![0];
    expect(artId(find((k) => k.kind === 'skullKing'))).toBe(1);
    expect(artId(find((k) => k.kind === 'pirate' && k.name === 'rosie'))).toBe(6);
    expect(artId(find((k) => k.kind === 'number' && k.suit === 'roger' && k.value === 1))).toBe(10);
    expect(artId(find((k) => k.kind === 'number' && k.suit === 'parrot' && k.value === 14))).toBe(
      37,
    );
    expect(artId(find((k) => k.kind === 'number' && k.suit === 'map' && k.value === 14))).toBe(65);
    const tig = find((k) => k.kind === 'tigress');
    expect(artId(tig)).toBe(7);
    expect(artId(tig, 'pirate')).toBe(7);
    expect(artId(tig, 'escape')).toBe(TIGRESS_ESCAPE_ART);
  });
  it('has readable labels', () => {
    expect(cardLabel(1)).toBe('Parrot 1');
    expect(cardLabel(43)).toBe('Jolly Roger 1');
    expect(new Set([...CARDS.keys()].map((c) => cardLabel(c))).size).toBeGreaterThan(60);
  });
});
