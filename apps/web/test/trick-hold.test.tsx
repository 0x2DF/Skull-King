// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Trick } from '@skull-king/engine';
import { TRICK_HOLD_MS } from '@skull-king/protocol';
import { useTrickDisplay } from '../src/hooks.ts';

const open: Trick = { leader: 1, plays: [], done: false, winner: null };
const half: Trick = { leader: 0, plays: [{ seat: 0, card: 1 }], done: false, winner: null };
const done: Trick = {
  leader: 0,
  plays: [
    { seat: 0, card: 1 },
    { seat: 1, card: 2 },
  ],
  done: true,
  winner: 1,
};
const show = (tricks: Trick[]) =>
  renderHook((p: { tricks: Trick[] }) => useTrickDisplay(p.tricks, 0), {
    initialProps: { tricks },
  });

describe('useTrickDisplay', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('holds a trick even when the next one opened in the same render', () => {
    const { result, rerender } = show([half]);
    rerender({ tricks: [done, open] });
    expect(result.current).toEqual({ trick: done, held: true });
    act(() => void vi.advanceTimersByTime(TRICK_HOLD_MS));
    expect(result.current).toEqual({ trick: open, held: false });
  });

  it('does not bring back a trick that was cleared before the table appeared', () => {
    expect(show([done, open]).result.current).toEqual({ trick: open, held: false });
  });
});
