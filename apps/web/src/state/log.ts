import { cardLabel } from '../cards.ts';
import type { CardId, GameEvent } from '@skull-king/engine';
import type { Avatar, Member, WireEvent } from '@skull-king/protocol';

interface Names {
  game: { seats: { id: string; name: string }[] } | null;
  members: Member[];
}

export interface LogPlayer {
  id: string;
  name: string;
  /** Their portrait at the time, for when they have since left. */
  avatar?: Avatar | undefined;
}
/** A piece of a log line: plain text, or a player or card to draw with their picture. */
export type LogPart =
  string | { player: LogPlayer } | { card: CardId; as?: 'pirate' | 'escape' | undefined };

export interface LogEntry {
  /** Which kind of news it is, so rounds, winners and scores stand out. */
  kind?: 'round' | 'win' | 'scores';
  parts: LogPart[];
}

/** A log line as plain text. */
export const logText = ({ parts }: LogEntry): string =>
  parts
    .map((p) =>
      typeof p === 'string' ? p : 'player' in p ? p.player.name : cardLabel(p.card, p.as),
    )
    .join('');

/** One-line description of an event for the round log, or null if it isn't log-worthy. */
export function describeEvent(view: Names, e: WireEvent | GameEvent): LogEntry | null {
  const member = ({ id, name, avatar }: Member): LogPart => ({ player: { id, name, avatar } });
  const name = (seat: number | null): LogPart => {
    if (seat === null) return 'Nobody';
    const s = view.game?.seats[seat];
    if (!s) return `Seat ${seat + 1}`;
    const avatar = view.members.find((m) => m.id === s.id)?.avatar;
    return { player: { id: s.id, name: s.name, avatar } };
  };
  /** `Title: Ann 1, Bob 2` */
  const perSeat = (title: string, values: (number | string)[]): LogPart[] => [
    `${title}: `,
    ...values.flatMap((v, i) => [...(i ? [', '] : []), name(i), ` ${v}`]),
  ];
  switch (e.e) {
    case 'roundStarted':
      return {
        kind: 'round',
        parts: [
          `Round ${e.round + 1}: ${e.handSize} card${e.handSize === 1 ? '' : 's'} each. `,
          name(e.dealer),
          ' deals.',
        ],
      };
    case 'bidsRevealed':
      return { parts: perSeat('Bids', e.bids) };
    case 'cardPlayed':
      return { parts: [name(e.seat), ' played ', { card: e.card, as: e.as }] };
    case 'trickWon':
      return { kind: 'win', parts: [name(e.winner), ' won the trick'] };
    case 'roundScored': {
      const totals = e.result.seats.map((s) => `${s.total >= 0 ? '+' : ''}${s.total}`);
      return { kind: 'scores', parts: perSeat('Scores', totals) };
    }
    case 'loadsRevealed':
      return { parts: perSeat('Loads', e.loads) };
    case 'wagerPlaced':
      return { parts: [name(e.seat), ` wagers ${e.amount} points`] };
    case 'bidAdjusted':
      return { parts: [name(e.seat), ` changes their bid to ${e.bid}`] };
    case 'leaderChosen':
      return { parts: [name(e.by), ' chooses ', name(e.leader), ' to lead'] };
    case 'gameOver':
      return { parts: ['The game is over'] };
    case 'memberJoined':
      return { parts: [member(e.member), ' joined'] };
    case 'hostChanged': {
      const host = view.members.find((m) => m.id === e.id);
      return { parts: [host ? member(host) : 'Someone', ' is now the host'] };
    }
    default:
      return null;
  }
}
