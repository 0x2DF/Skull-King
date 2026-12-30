import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameView, Trick } from '@skull-king/engine';
import { TRICK_HOLD_MS } from '@skull-king/protocol';
import { playCue } from './sound.ts';
import { serverNow, useStore } from './state/store.ts';

/** Re-renders every `ms` and returns the current server time. */
export function useServerNow(ms = 200): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** How long before a deadline the player is warned that their time is running out. */
export const HURRY_MS = 5000;

/** When the time to move runs out for a seat the game is waiting on; null for any other seat. */
export function seatDeadline(g: GameView, seat: number): number | null {
  const p = g.phase;
  switch (p.t) {
    case 'bidding':
      return g.hasBid[seat] ? null : p.deadline;
    case 'cannon':
      return g.hasLoaded[seat] ? null : p.deadline;
    case 'playing':
      return p.turn === seat ? p.deadline : null;
    case 'ability':
    case 'wager':
    case 'bidAdjust':
    case 'choice':
    case 'look':
      return p.actor === seat ? p.deadline : null;
    case 'swap':
      return (p.actor === seat || p.target === seat) && !g.picked?.[seat] ? p.deadline : null;
    default:
      return null;
  }
}

/** Sounds a warning, once per deadline, when your own time to move is about to run out. */
export function useHurryCue(g: GameView | null | undefined, paused: boolean): void {
  const deadline = g && g.viewer !== 'spectator' && !paused ? seatDeadline(g, g.viewer) : null;
  // The estimate of the server's clock can improve while we wait.
  const skew = useStore((s) => s.skew);
  const warned = useRef<number | null>(null);
  useEffect(() => {
    if (deadline === null || warned.current === deadline) return;
    const left = deadline - (Date.now() + skew);
    if (left <= 0) return;
    const id = setTimeout(() => {
      warned.current = deadline;
      playCue('hurry');
    }, left - HURRY_MS);
    return () => clearTimeout(id);
  }, [deadline, skew]);
}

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
  const last = tricks[tricks.length - 1];
  // The newest finished trick is not always the last one: the events that finish a trick and
  // open the next can arrive before a single render.
  const done = last?.done ? tricks.length - 1 : tricks.length - 2;
  const finished = tricks[done]?.done ? tricks[done] : undefined;
  const key = `${round}:${done}`;
  // A trick that was already cleared away when the table appeared is not shown again.
  const [dismissed, setDismissed] = useState<string | null>(() =>
    finished && finished !== last ? key : null,
  );

  // Start holding a trick the moment it finishes (derived state, adjusted during render).
  if (finished && held?.key !== key && dismissed !== key) setHeld({ key, trick: finished });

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

  // The newest version of it: what its cards do next still changes how it counts.
  if (held) return { trick: (held.key === key && finished) || held.trick, held: true };
  return { trick: last && !last.done ? last : null, held: false };
}

/** How long the scores of a finished round stay up unless they are clicked away. */
export const SCOREBOARD_MS = 15_000;

/**
 * Whether to show the last finished round's scores, and a way to close them. They outlast the
 * server's pause between rounds: the next round starts underneath, and nobody waits for anyone.
 */
export function useRoundScores(
  g: GameView | null | undefined,
  { held, paused }: { held: boolean; paused: boolean },
): [boolean, () => void] {
  const finished = g?.history.length ?? 0;
  // Joining or reloading mid-round, scores from before are old news.
  const [seen, setSeen] = useState(() => (g?.phase.t === 'roundEnd' ? finished - 1 : finished));
  // The round's last trick is shown first. Tricks held in the round after don't hide the scores.
  const settling = held && g?.round === g?.history.at(-1)?.round;
  const show = finished > 0 && finished !== seen && !settling && !paused;
  const close = useCallback(() => setSeen(finished), [finished]);
  useEffect(() => {
    if (!show) return;
    const id = setTimeout(close, SCOREBOARD_MS);
    return () => clearTimeout(id);
  }, [show, close]);
  return [show, close];
}

const replayFromHash = (): string | null => /^#replay=([\w-]+)$/.exec(location.hash)?.[1] ?? null;

/** The replay named in the URL (`#replay=<id>`), and a way back out of it. */
export function useReplayId(): [string | null, () => void] {
  const [id, setId] = useState(replayFromHash);
  useEffect(() => {
    const read = () => setId(replayFromHash());
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  const close = useCallback(() => {
    history.replaceState(null, '', location.pathname);
    setId(null);
  }, []);
  return [id, close];
}

const typing = (el: EventTarget | null): boolean =>
  el instanceof HTMLElement && el.matches('input, textarea, select');

/** A page-wide key handler that stays out of the way of text fields, shortcuts and dialogs. */
export function useGameKeys(handler: (e: KeyboardEvent) => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      handler(e);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handler]);
}

/** Whether a CSS media query matches now, following changes such as the phone turning. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) return;
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}
