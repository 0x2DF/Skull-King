import type {
  AbilityPayload,
  Action,
  CardId,
  ChoiceCard,
  ChoicePayload,
  GameView,
  Load,
} from '@skull-king/engine';

/** The difficulties a host can pick in the lobby, easiest first. */
export type BotLevel = 'easy' | 'medium' | 'hard' | 'veryHard';
export const BOT_LEVELS: readonly BotLevel[] = ['easy', 'medium', 'hard', 'veryHard'];

/** Every bot there is: the lobby levels plus the random bot that stress-tests the engine. */
export type BotKind = BotLevel | 'random';
export const BOT_KINDS: readonly BotKind[] = [...BOT_LEVELS, 'random'];

/** A decision, without the seat or the clock: the caller turns it into an engine action. */
export type BotMove =
  | { t: 'bid'; n: number }
  | { t: 'cannon'; load: Load }
  | { t: 'wager'; amount: 0 | 10 | 20 }
  | { t: 'play'; card: CardId; as?: 'pirate' | 'escape' }
  | { t: 'ability'; payload: AbilityPayload }
  | { t: 'choose'; payload: ChoicePayload };

/** Uniform float in [0, 1). Injected so games are reproducible. */
export type Rng = () => number;

/**
 * A bot sees only the redacted view of its own seat, so it cannot cheat. `move` returns null
 * when the game is not waiting for this seat.
 */
export interface Bot {
  readonly level: BotKind;
  move(view: GameView, rng: Rng): BotMove | null;
}

export function toAction(move: BotMove, seat: number, now: number): Action {
  switch (move.t) {
    case 'bid':
      return { t: 'bid', seat, n: move.n, now };
    case 'cannon':
      return { t: 'cannon', seat, load: move.load, now };
    case 'wager':
      return { t: 'wager', seat, amount: move.amount, now };
    case 'play':
      return move.as
        ? { t: 'play', seat, card: move.card, as: move.as, now }
        : { t: 'play', seat, card: move.card, now };
    case 'ability':
      return { t: 'ability', seat, payload: move.payload, now };
    case 'choose':
      return { t: 'choose', seat, payload: move.payload, now };
  }
}

/** What the game is waiting on from this seat, or null. */
export type Ask =
  | 'bid'
  | 'cannon'
  | 'play'
  | 'wager'
  | 'harry'
  | 'rosie'
  | 'bendt'
  | 'juanita'
  /** What a Cursed Seas card asks when it is played, and the two steps that can follow. */
  | ChoiceCard
  | 'look'
  | 'swap';

export function asked(view: GameView): Ask | null {
  const me = view.viewer;
  if (me === 'spectator') return null;
  const p = view.phase;
  switch (p.t) {
    case 'bidding':
      return view.hasBid[me] ? null : 'bid';
    case 'cannon':
      return view.hasLoaded[me] ? null : 'cannon';
    case 'playing':
      return p.turn === me ? 'play' : null;
    case 'wager':
      return p.actor === me ? 'wager' : null;
    case 'bidAdjust':
      return p.actor === me ? 'harry' : null;
    case 'ability':
      return p.actor === me ? p.ability : null;
    case 'choice':
      return p.actor === me ? p.card : null;
    case 'look':
      return p.actor === me ? 'look' : null;
    case 'swap':
      return (p.actor === me || p.target === me) && !view.picked?.[me] ? 'swap' : null;
    default:
      return null;
  }
}

/** The round's hand size (the highest legal bid). */
export const handSizeOf = (view: GameView): number => view.config.handSizes[view.round] as number;

export const pick = <T>(items: readonly T[], rng: Rng): T =>
  items[Math.floor(rng() * items.length)] as T;

/** mulberry32, for seeded bots in tests and simulations. */
export function seededRng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
