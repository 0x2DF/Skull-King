import {
  cardKind,
  destroyedPlay,
  HIDDEN_CARD,
  playedFaceDown,
  trickOwner,
  type GameView,
  type Trick,
} from '@skull-king/engine';
import { SUIT_NAME } from './cards.ts';

/** What to say on a played card: what its player chose, and what became of it. */
export function cardNote(
  seats: readonly { name: string }[],
  trick: Trick,
  i: number,
): string | undefined {
  const p = trick.plays[i];
  if (!p) return undefined;
  if (!trick.done && playedFaceDown(trick.plays, i)) {
    // The back of a card says enough. Your own shows its face to you alone.
    return p.card === HIDDEN_CARD ? undefined : 'face down';
  }
  if (trick.done && destroyedPlay(trick.plays) === i) return 'destroyed';
  if (p.suit) return SUIT_NAME[p.suit];
  if (p.target !== undefined) return `to ${seats[p.target]?.name}`;
  return undefined;
}

/** What the cards of a finished trick did besides deciding its winner. */
export function trickNotes(g: GameView, trick: Trick): string[] {
  const at = g.tricks.indexOf(trick);
  const played = (kind: string) => trick.plays.some((p) => cardKind(p.card).kind === kind);
  const notes: string[] = [];
  if (trick.worth === 2) notes.push('The Hydra: it counts as two');
  const before = g.tricks[at - 1];
  if (played('ghostShip') && before?.owner !== undefined && trickOwner(before) === trick.winner)
    notes.push('Ghost Ship: the trick before it too');
  if (played('maelstrom') && at + 1 < (g.config.handSizes[g.round] ?? 0))
    notes.push('The Maelstrom: hands move left');
  if (played('ledger')) notes.push('The Ledger: bids move right');
  return notes;
}
