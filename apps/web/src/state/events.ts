import {
  HIDDEN_CARD,
  legalPlaysFor,
  type GameView,
  type Load,
  type PlayedCard,
  type Trick,
} from '@skull-king/engine';
import type { RoomView, WireEvent } from '@skull-king/protocol';

const zeros = (n: number) => Array<number>(n).fill(0);

function withLegal(g: GameView): GameView {
  const last = g.tricks[g.tricks.length - 1];
  const myTurn = g.phase.t === 'playing' && g.viewer !== 'spectator' && g.phase.turn === g.viewer;
  return {
    ...g,
    legal: myTurn ? legalPlaysFor(g.hand, last && !last.done ? last.plays : []) : [],
  };
}

function patchGame(view: RoomView, f: (g: GameView) => GameView): RoomView {
  return view.game ? { ...view, game: withLegal(f(view.game)) } : view;
}

const byId = (a: number, b: number) => a - b;

/** Put a card on the table, opening a trick if none is. */
function addPlay(g: GameView, play: PlayedCard): GameView {
  const tricks = g.tricks.slice();
  let last: Trick | undefined = tricks[tricks.length - 1];
  if (!last || last.done) {
    last = { leader: play.seat, plays: [], done: false, winner: null };
    tricks.push(last);
  }
  tricks[tricks.length - 1] = { ...last, plays: [...last.plays, play] };
  return {
    ...g,
    tricks,
    handCounts: g.handCounts.map((c, i) => (i === play.seat ? c - 1 : c)),
    hand: play.seat === g.viewer ? g.hand.filter((c) => c !== play.card) : g.hand,
  };
}

const patchTrick = (g: GameView, at: number, patch: Partial<Trick>): GameView => ({
  ...g,
  tricks: g.tricks.map((t, i) => (i === at ? { ...t, ...patch } : t)),
});

/** Change the last card on the table, such as by what its player chose. */
function patchLastPlay(g: GameView, patch: Partial<PlayedCard>): GameView {
  const plays = g.tricks[g.tricks.length - 1]?.plays ?? [];
  return patchTrick(g, g.tricks.length - 1, {
    plays: plays.map((p, i) => (i === plays.length - 1 ? { ...p, ...patch } : p)),
  });
}

/**
 * Applies one server event to the room view. Pure bookkeeping: all rules were decided by the
 * server's engine, which is why `phaseChanged` carries the phase. The only rule used here is
 * `legalPlaysFor`, shared from the engine, to highlight playable cards.
 */
export function applyEvent(view: RoomView, e: WireEvent): RoomView {
  switch (e.e) {
    case 'memberJoined':
      return { ...view, members: [...view.members.filter((m) => m.id !== e.member.id), e.member] };
    case 'memberLeft':
      return { ...view, members: view.members.filter((m) => m.id !== e.id) };
    case 'memberUpdated':
      return {
        ...view,
        members: view.members.map((m) =>
          m.id === e.id
            ? {
                ...m,
                ...(e.ready !== undefined && { ready: e.ready }),
                ...(e.connected !== undefined && { connected: e.connected }),
                ...(e.away !== undefined && { away: e.away }),
                ...(e.bot !== undefined && { bot: e.bot }),
                ...(e.avatar !== undefined && { avatar: e.avatar }),
              }
            : m,
        ),
      };
    case 'hostChanged':
      return { ...view, hostId: e.id };
    case 'configChanged':
      return { ...view, config: e.config };
    case 'pausedChanged':
      return { ...view, paused: e.paused };
    case 'muteChanged':
      return {
        ...view,
        you: {
          ...view.you,
          muted: e.muted
            ? [...new Set([...view.you.muted, e.playerId])]
            : view.you.muted.filter((id) => id !== e.playerId),
        },
      };
    case 'replayReady':
      return { ...view, replayId: e.id };
    case 'chat':
    case 'roomClosed':
    case 'noop':
      return view; // handled by the store, or nothing to show
    case 'gameStarted': {
      const n = e.seats.length;
      const members = view.members.map((m) => {
        const i = e.seats.findIndex((s) => s.id === m.id);
        return { ...m, seat: i >= 0 ? i : null };
      });
      const seat = members.find((m) => m.id === view.you.id)?.seat ?? null;
      const game: GameView = {
        viewer: seat ?? 'spectator',
        config: e.config,
        seats: e.seats,
        round: 0,
        dealer: e.dealer,
        phase: { t: 'lobby' },
        turnId: 0,
        scores: zeros(n),
        history: [],
        hand: [],
        handCounts: zeros(n),
        bids: Array<number | null>(n).fill(null),
        hasBid: Array<boolean>(n).fill(false),
        wagers: Array<0 | 10 | 20>(n).fill(0),
        loads: Array<Load | null>(n).fill(null),
        hasLoaded: Array<boolean>(n).fill(false),
        peek: null,
        drawn: [],
        tricks: [],
        legal: [],
        ranks: null,
      };
      return { ...view, status: 'playing', members, you: { ...view.you, seat }, game };
    }
    case 'roundStarted':
      return patchGame(view, (g) => ({
        ...g,
        round: e.round,
        dealer: e.dealer,
        tricks: [],
        bids: g.bids.map(() => null),
        hasBid: g.hasBid.map(() => false),
        wagers: g.wagers.map(() => 0 as const),
        loads: g.loads.map(() => null),
        hasLoaded: g.hasLoaded.map(() => false),
        peek: null,
        drawn: [],
        hand: [],
        handCounts: g.handCounts.map(() => e.handSize),
      }));
    case 'handDealt':
      return patchGame(view, (g) => ({
        ...g,
        handCounts: g.handCounts.map((c, i) => (i === e.seat ? e.count : c)),
        hand: e.cards ?? g.hand,
      }));
    case 'bidPlaced':
      return patchGame(view, (g) => ({
        ...g,
        hasBid: g.hasBid.map((b, i) => b || i === e.seat),
      }));
    case 'bidsRevealed':
      return patchGame(view, (g) => ({ ...g, bids: e.bids, hasBid: e.bids.map(() => true) }));
    case 'loadChosen':
      return patchGame(view, (g) => ({
        ...g,
        hasLoaded: g.hasLoaded.map((l, i) => l || i === e.seat),
      }));
    case 'loadsRevealed':
      return patchGame(view, (g) => ({
        ...g,
        loads: e.loads,
        hasLoaded: e.loads.map(() => true),
      }));
    case 'wagerPlaced':
      return patchGame(view, (g) => ({
        ...g,
        wagers: g.wagers.map((w, i) => (i === e.seat ? e.amount : w)),
      }));
    case 'bidAdjusted':
      return patchGame(view, (g) => ({
        ...g,
        bids: g.bids.map((b, i) => (i === e.seat ? e.bid : b)),
      }));
    case 'cardsDrawn':
      return patchGame(view, (g) => ({
        ...g,
        hand: [...g.hand, ...e.cards].sort((a, b) => a - b),
        drawn: e.cards,
        handCounts: g.handCounts.map((c, i) => (i === e.seat ? c + e.cards.length : c)),
      }));
    case 'cardsDiscarded':
      return patchGame(view, (g) => ({
        ...g,
        hand: g.hand.filter((c) => !e.cards.includes(c)),
        drawn: [],
        handCounts: g.handCounts.map((c, i) => (i === e.seat ? c - e.cards.length : c)),
      }));
    case 'undealtSeen':
      return patchGame(view, (g) => ({ ...g, peek: e.cards }));
    case 'leaderChosen':
      return view; // the next phaseChanged carries the new leader
    case 'cardPlayed':
      return patchGame(view, (g) =>
        addPlay(g, { seat: e.seat, card: e.card, ...(e.as && { as: e.as }) }),
      );
    case 'cardHidden':
      return patchGame(view, (g) => addPlay(g, { seat: e.seat, card: HIDDEN_CARD }));
    case 'ownCard':
      // Follows `cardHidden`: you alone are told which card that was.
      return patchGame(view, (g) => ({
        ...patchLastPlay(g, { card: e.card, ...(e.as && { as: e.as }) }),
        hand: g.hand.filter((c) => c !== e.card),
      }));
    case 'cardsRevealed':
      return patchGame(view, (g) => patchTrick(g, e.trick, { plays: e.plays }));
    case 'suitNamed':
      return patchGame(view, (g) => patchLastPlay(g, { suit: e.suit }));
    case 'playerChosen':
      return patchGame(view, (g) => patchLastPlay(g, { target: e.target }));
    case 'cardSeen':
      return patchGame(view, (g) => ({ ...g, peeked: e.card }));
    case 'swapPicked':
      return patchGame(view, (g) => ({
        ...g,
        picked: g.seats.map((_, i) => i === e.seat || !!g.picked?.[i]),
      }));
    case 'ownSwap':
      return patchGame(view, (g) => ({
        ...g,
        hand: [...g.hand.filter((c) => c !== e.gave), e.got].sort(byId),
      }));
    case 'trickDoubled':
      return patchGame(view, (g) => patchTrick(g, e.trick, { worth: 2 }));
    case 'trickStolen':
      return patchGame(view, (g) => patchTrick(g, e.trick, { owner: e.seat }));
    case 'handReceived':
      return patchGame(view, (g) => ({ ...g, hand: e.cards }));
    case 'bidsPassed':
      return patchGame(view, (g) => ({ ...g, bids: e.bids }));
    case 'cardsSwapped':
    case 'cardDestroyed':
    case 'handsPassed':
      return view; // for the log: everyone holds as many cards as before
    case 'trickWon':
      return patchGame(view, (g) => patchTrick(g, e.trick, { done: true, winner: e.winner }));
    case 'roundScored':
      return patchGame(view, (g) => ({
        ...g,
        history: [...g.history, e.result],
        scores: g.scores.map((s, i) => s + (e.result.seats[i]?.total ?? 0)),
      }));
    case 'gameOver':
      return patchGame({ ...view, status: 'finished' }, (g) => ({
        ...g,
        scores: e.scores,
        ranks: e.ranks,
      }));
    case 'phaseChanged':
      return patchGame(view, (g) => {
        // The engine opens an empty trick whenever play (re)starts; mirror that.
        const last = g.tricks[g.tricks.length - 1];
        const open = e.phase.t === 'playing' && (!last || last.done);
        const tricks = open
          ? [
              ...g.tricks,
              { leader: (e.phase as { turn: number }).turn, plays: [], done: false, winner: null },
            ]
          : g.tricks;
        const keepsLook = e.phase.t === 'ability' && e.phase.ability === 'juanita';
        const keepsDraw = e.phase.t === 'ability' && e.phase.ability === 'bendt';
        const { peeked, picked, ...rest } = g;
        return {
          ...rest,
          // Only there while someone looks or swaps, as in the server's own view.
          ...(e.phase.t === 'look' && { peeked: peeked ?? null }),
          ...(e.phase.t === 'swap' && {
            picked: (g.phase.t === 'swap' && picked) || g.seats.map(() => false),
          }),
          phase: e.phase,
          turnId: e.turnId,
          tricks,
          peek: keepsLook ? g.peek : null,
          drawn: keepsDraw ? g.drawn : [],
        };
      });
  }
}
