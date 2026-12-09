import { cardLabel } from '../cards.ts';
import type { GameEvent } from '@skull-king/engine';
import type { Member, WireEvent } from '@skull-king/protocol';

interface Names {
  game: { seats: { name: string }[] } | null;
  members: Member[];
}

/** One-line description of an event for the round log, or null if it isn't log-worthy. */
export function describeEvent(view: Names, e: WireEvent | GameEvent): string | null {
  const name = (seat: number | null) =>
    seat === null ? 'Nobody' : (view.game?.seats[seat]?.name ?? `Seat ${seat + 1}`);
  switch (e.e) {
    case 'roundStarted':
      return `Round ${e.round + 1}: ${e.handSize} card${e.handSize === 1 ? '' : 's'} each. ${name(e.dealer)} deals.`;
    case 'bidsRevealed':
      return `Bids: ${e.bids.map((b, i) => `${name(i)} ${b}`).join(', ')}`;
    case 'cardPlayed':
      return `${name(e.seat)} played ${cardLabel(e.card, e.as)}`;
    case 'trickWon':
      return e.winner === null ? 'Nobody won the trick' : `${name(e.winner)} won the trick`;
    case 'roundScored':
      return `Scores: ${e.result.seats.map((s, i) => `${name(i)} ${s.total >= 0 ? '+' : ''}${s.total}`).join(', ')}`;
    case 'loadsRevealed':
      return `Loads: ${e.loads.map((l, i) => `${name(i)} ${l}`).join(', ')}`;
    case 'wagerPlaced':
      return `${name(e.seat)} wagers ${e.amount} points`;
    case 'bidAdjusted':
      return `${name(e.seat)} changes their bid to ${e.bid}`;
    case 'leaderChosen':
      return `${name(e.by)} chooses ${name(e.leader)} to lead`;
    case 'gameOver':
      return 'The game is over';
    case 'memberJoined':
      return `${e.member.name} joined`;
    case 'hostChanged':
      return `${view.members.find((m) => m.id === e.id)?.name ?? 'Someone'} is now the host`;
    default:
      return null;
  }
}
