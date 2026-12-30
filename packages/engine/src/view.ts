import { HIDDEN_CARD } from './cards.ts';
import { ranks } from './scoring.ts';
import { isFoggy, legalPlaysFor, playedFaceDown } from './trick.ts';
import type {
  CardId,
  GameConfig,
  Load,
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
  /** Rascal wagers placed so far this round (public). */
  wagers: (0 | 10 | 20)[];
  /** Cannonball/Grapeshot choices, hidden from everyone (you included) until all have chosen. */
  loads: (Load | null)[];
  hasLoaded: boolean[];
  /** The undealt cards, for Juanita while her ability is open; otherwise null. */
  peek: CardId[] | null;
  /** The cards Bendt drew while his ability is open (also in `hand`); otherwise empty. */
  drawn: CardId[];
  /** The Lookout's player, while looking: the card they were shown. Otherwise null or missing. */
  peeked?: CardId | null;
  /** Under the Table, while both are picking: who already has, by seat. */
  picked?: boolean[] | null;
  /** Another player's face-down card (Fog Bank) reads as `HIDDEN_CARD` until the trick is done. */
  tricks: Trick[];
  /** Cards you may play right now (derived with the shared rules). */
  legal: CardId[];
  /** Final ranks, once the game is over. */
  ranks: number[] | null;
}

/** The tricks as one seat sees them: cards others have played face down are blanked out. */
function tricksFor(tricks: Trick[], viewer: SeatIdx | 'spectator'): Trick[] {
  const last = tricks[tricks.length - 1];
  if (!last || last.done || !isFoggy(last.plays)) return tricks;
  const plays = last.plays.map((p, i) =>
    playedFaceDown(last.plays, i) && p.seat !== viewer ? { seat: p.seat, card: HIDDEN_CARD } : p,
  );
  return [...tricks.slice(0, -1), { ...last, plays }];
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
    // Bendt's two drawn cards are not announced: others keep seeing his hand size unchanged.
    handCounts: state.hands.map((h, i) =>
      state.phase.t === 'ability' &&
      state.phase.ability === 'bendt' &&
      state.phase.actor === i &&
      viewer !== i
        ? h.length - state.drawn.length
        : h.length,
    ),
    bids: state.bids.map((b, i) => (allBid || i === viewer ? b : null)),
    hasBid: state.bids.map((b) => b !== null),
    wagers: state.wagers,
    loads: state.loads.map((l, i) => (state.loaded[i] && state.phase.t !== 'cannon' ? l : null)),
    hasLoaded: state.loaded,
    peek:
      viewer !== 'spectator' &&
      state.phase.t === 'ability' &&
      state.phase.ability === 'juanita' &&
      state.phase.actor === viewer
        ? state.undealt
        : null,
    drawn:
      viewer !== 'spectator' &&
      state.phase.t === 'ability' &&
      state.phase.ability === 'bendt' &&
      state.phase.actor === viewer
        ? state.drawn
        : [],
    ...(state.phase.t === 'look' && {
      peeked: state.phase.actor === viewer ? (state.peeked ?? null) : null,
    }),
    ...(state.phase.t === 'swap' && {
      picked: state.seats.map((_, seat) => state.picks?.[seat] != null),
    }),
    tricks: tricksFor(state.tricks, viewer),
    legal: myTurn ? legalPlaysFor(mine, trick && !trick.done ? trick.plays : []) : [],
    ranks: state.phase.t === 'gameOver' ? ranks(state.scores) : null,
  };
}
