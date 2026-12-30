import { CURSED_NAMES, cardLabel, SUIT_NAME } from '../cards.ts';
import { playedFaceDown, type CardId, type GameEvent } from '@skull-king/engine';
import type { Avatar, Member, WireEvent } from '@skull-king/protocol';

interface Names {
  game: {
    seats: { id: string; name: string }[];
    round?: number;
    tricks?: readonly unknown[];
  } | null;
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
  kind?: 'round' | 'play' | 'win' | 'scores';
  /** The whole line as a sentence. */
  parts: LogPart[];
  /** Where in the game it happened, both counted from 0. */
  round?: number | undefined;
  trick?: number | undefined;
  /** Who played or won, and with which card, for drawing a trick as a table. */
  who?: LogPart;
  card?: LogPart;
  /** News with a value for every player, such as the bids. */
  title?: string;
  seats?: { who: LogPart; value: string }[];
}

/** A trick's lines gathered together. */
export interface LogTrick<T extends LogEntry = LogEntry> {
  trick: number;
  plays: T[];
  won?: T;
}

const roundOf = (e: LogEntry) => e.round ?? 0;

/** The rounds the log knows about, in order. */
export const logRounds = (log: readonly LogEntry[]): number[] =>
  [...new Set(log.map(roundOf))].sort((a, b) => a - b);

/** One round's lines in order, with each trick's cards gathered where the trick began. */
export function groupLog<T extends LogEntry>(
  log: readonly T[],
  round: number,
): (T | LogTrick<T>)[] {
  const items: (T | LogTrick<T>)[] = [];
  const tricks = new Map<number, LogTrick<T>>();
  for (const line of log) {
    if (roundOf(line) !== round) continue;
    if (line.trick === undefined) {
      items.push(line);
      continue;
    }
    let trick = tricks.get(line.trick);
    if (!trick) {
      trick = { trick: line.trick, plays: [] };
      tricks.set(line.trick, trick);
      items.push(trick);
    }
    if (line.kind === 'win') trick.won = line;
    else trick.plays.push(line);
  }
  return items;
}

/** A log line as plain text. */
export const logText = ({ parts }: LogEntry): string =>
  parts
    .map((p) =>
      typeof p === 'string' ? p : 'player' in p ? p.player.name : cardLabel(p.card, p.as),
    )
    .join('');

/** An event for the round log, or null if it isn't log-worthy. `view` already includes it. */
export function describeEvent(view: Names, e: WireEvent | GameEvent): LogEntry | null {
  const entry = describe(view, e);
  return entry && { round: view.game?.round, ...entry };
}

/** All the lines of an event: turning over the face-down cards of a trick gives one for each. */
export function describeAll(view: Names, e: WireEvent | GameEvent): LogEntry[] {
  if (e.e !== 'cardsRevealed') return [describeEvent(view, e)].filter((x) => x !== null);
  return e.plays.flatMap((p, i) => {
    if (!playedFaceDown(e.plays, i)) return [];
    const line = describeEvent(view, { ...p, e: 'cardPlayed' });
    return line ? [{ ...line, trick: view.game?.tricks ? e.trick : line.trick }] : [];
  });
}

function describe(view: Names, e: WireEvent | GameEvent): LogEntry | null {
  const member = ({ id, name, avatar }: Member): LogPart => ({ player: { id, name, avatar } });
  const name = (seat: number | null): LogPart => {
    if (seat === null) return 'Nobody';
    const s = view.game?.seats[seat];
    if (!s) return `Seat ${seat + 1}`;
    const avatar = view.members.find((m) => m.id === s.id)?.avatar;
    return { player: { id: s.id, name: s.name, avatar } };
  };
  /** `Title: Ann 1, Bob 2` */
  const perSeat = (title: string, values: (number | string)[]): LogEntry => ({
    title,
    seats: values.map((v, i) => ({ who: name(i), value: `${v}` })),
    parts: [`${title}: `, ...values.flatMap((v, i) => [...(i ? [', '] : []), name(i), ` ${v}`])],
  });
  switch (e.e) {
    case 'roundStarted':
      return {
        kind: 'round',
        round: e.round,
        parts: [
          `Round ${e.round + 1}: ${e.handSize} card${e.handSize === 1 ? '' : 's'} each. `,
          name(e.dealer),
          ' deals.',
        ],
      };
    case 'bidsRevealed':
      return perSeat('Bids', e.bids);
    case 'cardPlayed': {
      const who = name(e.seat);
      const card: LogPart = { card: e.card, as: e.as };
      const trick = Math.max(0, (view.game?.tricks?.length ?? 1) - 1);
      return { kind: 'play', trick, who, card, parts: [who, ' played ', card] };
    }
    case 'trickWon': {
      const who = name(e.winner);
      return { kind: 'win', trick: e.trick, who, parts: [who, ' won the trick'] };
    }
    case 'suitNamed':
      return { parts: [name(e.seat), ` names ${SUIT_NAME[e.suit]} as the suit to follow`] };
    case 'playerChosen': {
      const did = {
        lookout: ' looks at a card of ',
        siren: ' has the Siren call ',
        underTheTable: ' offers a swap to ',
      }[e.card];
      return { parts: [name(e.seat), did, name(e.target)] };
    }
    // The next two are only ever sent to the player they are about.
    case 'cardSeen':
      return {
        parts: [name(e.seat), ' saw ', { card: e.card }, ' in the hand of ', name(e.target)],
      };
    case 'ownSwap':
      return {
        parts: [name(e.seat), ' gave ', { card: e.gave }, ' and got ', { card: e.got }],
      };
    case 'cardsSwapped':
      return { parts: [name(e.seat), ' and ', name(e.target), ' swapped a card'] };
    case 'cardDestroyed':
      return { parts: ['The Powder Keg destroys ', { card: e.card }, ' of ', name(e.seat)] };
    case 'trickDoubled':
      return { parts: ['The Hydra makes it two tricks for ', name(e.seat)] };
    case 'trickStolen':
      return {
        parts: [
          `The Ghost Ship takes trick ${e.trick + 1} from `,
          name(e.from),
          ' to ',
          name(e.seat),
        ],
      };
    case 'handsPassed':
      return { parts: ['The Maelstrom passes every hand to the left'] };
    case 'bidsPassed':
      return perSeat(`Bids after ${CURSED_NAMES.ledger}`, e.bids);
    case 'roundScored': {
      const totals = e.result.seats.map((s) => `${s.total >= 0 ? '+' : ''}${s.total}`);
      return { kind: 'scores', ...perSeat('Scores', totals) };
    }
    case 'loadsRevealed':
      return perSeat('Loads', e.loads);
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
