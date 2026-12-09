import { ranks } from './scoring.ts';
import { legalPlaysFor } from './trick.ts';
import type {
  CardId,
  GameConfig,
  Phase,
  RoundResult,
  Seat,
  SeatIdx,
  GameState,
  Trick,
} from './types.ts';

/** Redacted projection of the game for one seat or a spectator. Never includes seed/rngState. */
export interface GameView {
  viewer: SeatIdx | 'spectator';
  config: GameConfig;
  seats: Seat[];
  round: number;
  dealer: SeatIdx;
  phase: Phase;
  turnId: number;
  scores: number[];
  history: RoundResult[];
  /** Own hand only; empty for spectators. */
  hand: CardId[];
  handCounts: number[];
  /** Bids are null until everyone has bid, except your own. */
  bids: (number | null)[];
  hasBid: boolean[];
  tricks: Trick[];
  /** Cards you may play right now (derived with the shared rules). */
  legal: CardId[];
  /** Final ranks, once the game is over. */
  ranks: number[] | null;
}

export function viewFor(state: GameState, viewer: SeatIdx | 'spectator'): GameView {
  const allBid = state.bids.every((b) => b !== null);
  const mine = viewer === 'spectator' ? [] : (state.hands[viewer] ?? []);
  const trick = state.tricks[state.tricks.length - 1];
  const myTurn =
    viewer !== 'spectator' && state.phase.t === 'playing' && state.phase.turn === viewer;
  return {
    viewer,
    config: state.config,
    seats: state.seats,
    round: state.round,
    dealer: state.dealer,
    phase: state.phase,
    turnId: state.turnId,
    scores: state.scores,
    history: state.history,
    hand: [...mine],
    handCounts: state.hands.map((h) => h.length),
    bids: state.bids.map((b, i) => (allBid || i === viewer ? b : null)),
    hasBid: state.bids.map((b) => b !== null),
    tricks: state.tricks,
    legal: myTurn ? legalPlaysFor(mine, trick && !trick.done ? trick.plays : []) : [],
    ranks: state.phase.t === 'gameOver' ? ranks(state.scores) : null,
  };
}
