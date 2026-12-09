import { legalPlaysFor, type GameView, type Load, type Trick } from '@skull-king/engine';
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
      return patchGame(view, (g) => {
        const tricks = g.tricks.slice();
        let last: Trick | undefined = tricks[tricks.length - 1];
        if (!last || last.done) {
          last = { leader: e.seat, plays: [], done: false, winner: null };
          tricks.push(last);
        }
        const play = e.as
          ? { seat: e.seat, card: e.card, as: e.as }
          : { seat: e.seat, card: e.card };
        tricks[tricks.length - 1] = { ...last, plays: [...last.plays, play] };
        return {
          ...g,
          tricks,
          handCounts: g.handCounts.map((c, i) => (i === e.seat ? c - 1 : c)),
          hand: e.seat === g.viewer ? g.hand.filter((c) => c !== e.card) : g.hand,
        };
      });
    case 'trickWon':
      return patchGame(view, (g) => ({
        ...g,
        tricks: g.tricks.map((t, i) =>
          i === e.trick ? { ...t, done: true, winner: e.winner } : t,
        ),
      }));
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
        return {
          ...g,
          phase: e.phase,
          turnId: e.turnId,
          tricks,
          peek: keepsLook ? g.peek : null,
          drawn: keepsDraw ? g.drawn : [],
        };
      });
  }
}
