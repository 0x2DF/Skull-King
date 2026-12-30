import { describe, expect, it } from 'vitest';
import { TRICK_GAP, trickCardWidth, trickGrid } from '../src/layout.ts';

describe('played cards on a phone', () => {
  it('fit inside the room under the players, whatever the table size', () => {
    for (let n = 2; n <= 8; n++) {
      const grid = trickGrid(n);
      expect(grid.cols * grid.rows).toBeGreaterThanOrEqual(n);
      for (const height of [150, 190, 340]) {
        const w = trickCardWidth({ width: 394, height }, grid);
        expect(grid.cols * (w + TRICK_GAP) + TRICK_GAP).toBeLessThanOrEqual(394.001);
        expect(grid.rows * ((w * 430) / 300 + TRICK_GAP) + TRICK_GAP).toBeLessThanOrEqual(
          height + 0.001,
        );
      }
    }
  });

  it('stay readable at a full table with the address bar showing', () => {
    expect(trickCardWidth({ width: 394, height: 180 }, trickGrid(8))).toBeGreaterThan(50);
  });
});
