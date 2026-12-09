import { useEffect, useState } from 'react';
import type { Trick } from '@skull-king/engine';
import { serverNow } from './state/store.ts';

/** Re-renders every `ms` and returns the current server time. */
export function useServerNow(ms = 200): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export const TRICK_HOLD_MS = 1600;

/**
 * What to show in the middle of the table. A finished trick stays on screen for a moment so
 * players can see who won it, even if the next trick has already started on the server.
 * Returns the trick to display and whether it is a held (finished) one.
 */
export function useTrickDisplay(
  tricks: Trick[],
  round: number,
  holdMs = TRICK_HOLD_MS,
): { trick: Trick | null; held: boolean } {
  const [held, setHeld] = useState<{ key: string; trick: Trick } | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const last = tricks[tricks.length - 1];
  const key = `${round}:${tricks.length - 1}`;

  // Start holding a trick the moment it finishes (derived state, adjusted during render).
  if (last?.done && held?.key !== key && dismissed !== key) setHeld({ key, trick: last });

  const heldKey = held?.key;
  useEffect(() => {
    if (!heldKey) return;
    // Keyed on the held trick only, so a new trick starting does not cancel the hold.
    const id = setTimeout(() => {
      setHeld(null);
      setDismissed(heldKey);
    }, holdMs);
    return () => clearTimeout(id);
  }, [heldKey, holdMs]);

  if (held) return { trick: held.trick, held: true };
  return { trick: last && !last.done ? last : null, held: false };
}
