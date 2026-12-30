import {
  cardKind,
  choiceTargets,
  tricksWonBy,
  type CardId,
  type ChoiceCard,
  type ChoicePayload,
  type GameView,
  type PlayedCard,
  type SeatIdx,
  type Suit,
} from '@skull-king/engine';
import type { Knowledge } from './knowledge.ts';
import type { Rng } from './types.ts';

export const NAMED_SUITS: readonly Suit[] = ['parrot', 'chest', 'map', 'roger'];

/** The cards on the table: the trick in progress, or none. */
export const onTable = (view: GameView): PlayedCard[] => {
  const last = view.tricks[view.tricks.length - 1];
  return last && !last.done ? last.plays : [];
};

/** Who the seat may aim the Cursed Seas card it just played at. */
export const targetsFor = (view: GameView, card: Exclude<ChoiceCard, 'navigator'>): SeatIdx[] =>
  choiceTargets(card, view.viewer as SeatIdx, view.handCounts, onTable(view));

/** Tricks a seat still needs for its bid: below 0 once it has too many. */
const needOf = (view: GameView, seat: SeatIdx): number =>
  (view.bids[seat] ?? 0) - tricksWonBy(view.tricks, seat);

/** The option with the highest score, one of the equals at random. */
function top<T>(options: readonly T[], score: (option: T) => number, rng: Rng): T {
  const best = Math.max(...options.map(score));
  const equals = options.filter((o) => score(o) === best);
  return equals[Math.floor(rng() * equals.length)] as T;
}

/**
 * A quick, sensible answer to what a Cursed Seas card asks when it is played, from public
 * information and what the seat remembers.
 */
export function sensibleChoice(
  view: GameView,
  k: Knowledge,
  card: ChoiceCard,
  rng: Rng,
): ChoicePayload {
  const need = needOf(view, k.me);
  const targets = card === 'navigator' ? [] : targetsFor(view, card);
  switch (card) {
    case 'navigator': {
      // The Navigator wins if nobody has the suit: a rare one to win, a common one to lose.
      const out = (suit: Suit) =>
        k.unseen.filter((c) => {
          const kind = cardKind(c);
          return kind.kind === 'number' && kind.suit === suit;
        }).length;
      return {
        choice: card,
        suit: top(NAMED_SUITS, (s) => (need > 0 ? -out(s) : out(s)), rng),
      };
    }
    case 'lookout':
      // A card that may still land on this trick is worth the most; then those who want tricks.
      return {
        choice: card,
        target: top(
          targets,
          (s) => (onTable(view).some((p) => p.seat === s) ? 0 : 100) + needOf(view, s),
          rng,
        ),
      };
    case 'siren':
      // Spoil the plans of whoever is ahead.
      return { choice: card, target: top(targets, (s) => view.scores[s] ?? 0, rng) };
    case 'underTheTable':
      // Someone who wants no more tricks parts with a strong card, someone who does with a weak one.
      return {
        choice: card,
        target: top(targets, (s) => (need > 0 ? -needOf(view, s) : needOf(view, s)), rng),
      };
  }
}

/** The other player of a swap that is waiting for this seat, or null. */
export function swapPartner(view: GameView): SeatIdx | null {
  const p = view.phase;
  if (p.t !== 'swap') return null;
  return p.actor === view.viewer ? p.target : p.target === view.viewer ? p.actor : null;
}

/** `card` goes from one hand to another, and `got` comes back. */
export function swapped(
  hands: readonly CardId[][],
  from: SeatIdx,
  to: SeatIdx,
  card: CardId,
  got: CardId | undefined,
): CardId[][] {
  return hands.map((h, seat) => {
    if (seat === from) return [...h.filter((c) => c !== card), ...(got ? [got] : [])];
    return seat === to ? [...h.filter((c) => c !== got), card] : h;
  });
}
