import { buildDeck, cardKind } from './cards.ts';
import { validateConfig } from './config.ts';
import { nextInt, seedToState, shuffle } from './rng.ts';
import { ranks, scoreRound } from './scoring.ts';
import { legalPlaysFor, trickWinner } from './trick.ts';
import type {
  Action,
  CardId,
  GameConfig,
  GameEvent,
  GameState,
  ReduceResult,
  RuleError,
  Seat,
  SeatIdx,
  Trick,
} from './types.ts';

const err = (code: RuleError['code'], message: string): { error: RuleError } => ({
  error: { code, message },
});

export function createGame(config: GameConfig, seats: Seat[], seed: string): GameState | RuleError {
  const bad = validateConfig(config, seats.length);
  if (bad) return bad;
  const n = seats.length;
  return {
    config,
    seed,
    rngState: seedToState(seed),
    seats,
    round: 0,
    dealer: 0,
    loads: Array(n).fill('grapeshot'),
    hands: Array.from({ length: n }, () => []),
    undealt: [],
    bids: Array(n).fill(null),
    wagers: Array(n).fill(0),
    tricks: [],
    history: [],
    scores: Array(n).fill(0),
    phase: { t: 'lobby' },
    turnId: 0,
  };
}

export function isError(r: GameState | RuleError): r is RuleError {
  return 'code' in r && 'message' in r && !('phase' in r);
}

/** Seats are in play order, so the player to a seat's left is the next index. */
const left = (state: GameState, seat: SeatIdx): SeatIdx => (seat + 1) % state.seats.length;

/** Cards the seat may play right now (empty if it is not their turn). */
export function legalPlays(state: GameState, seat: SeatIdx): CardId[] {
  if (state.phase.t !== 'playing' || state.phase.turn !== seat) return [];
  const trick = state.tricks[state.tricks.length - 1];
  return legalPlaysFor(state.hands[seat] ?? [], trick && !trick.done ? trick.plays : []);
}

function dealRound(state: GameState, now: number, events: GameEvent[]): GameState {
  const n = state.seats.length;
  const handSize = state.config.handSizes[state.round] as number;
  const [deck, rngState] = shuffle(buildDeck(state.config), state.rngState);
  const hands: CardId[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    const seat = (state.dealer + 1 + i) % n;
    hands[seat] = deck.slice(i * handSize, (i + 1) * handSize).sort((a, b) => a - b);
  }
  events.push({ e: 'roundStarted', round: state.round, dealer: state.dealer, handSize });
  hands.forEach((cards, seat) => events.push({ e: 'handDealt', seat, cards, to: seat }));
  return {
    ...state,
    rngState,
    hands,
    undealt: deck.slice(n * handSize).sort((a, b) => a - b),
    bids: Array(n).fill(null),
    wagers: Array(n).fill(0),
    loads: Array(n).fill('grapeshot'),
    tricks: [],
    phase: { t: 'bidding', deadline: now + state.config.timeouts.bidMs },
    turnId: state.turnId + 1,
  };
}

function placeBid(state: GameState, seat: SeatIdx, n: number, now: number): ReduceResult {
  if (state.phase.t !== 'bidding') return err('wrongPhase', 'not the bidding phase');
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.seats.length) {
    return err('badSeat', 'no such seat');
  }
  const handSize = state.config.handSizes[state.round] as number;
  if (!Number.isInteger(n) || n < 0 || n > handSize) {
    return err('invalidBid', `bid must be between 0 and ${handSize}`);
  }
  if (state.bids[seat] !== null) return err('alreadyBid', 'bid already placed');

  const bids = state.bids.slice();
  bids[seat] = n;
  const events: GameEvent[] = [{ e: 'bidPlaced', seat }];
  if (bids.some((b) => b === null)) {
    return { state: { ...state, bids }, events };
  }
  events.push({ e: 'bidsRevealed', bids: bids as number[] });
  const leader = left(state, state.dealer);
  return {
    state: {
      ...state,
      bids,
      tricks: [{ leader, plays: [], done: false, winner: null }],
      phase: { t: 'playing', turn: leader, deadline: now + state.config.timeouts.playMs },
      turnId: state.turnId + 1,
    },
    events,
  };
}

function playCard(
  state: GameState,
  seat: SeatIdx,
  card: CardId,
  as: 'pirate' | 'escape' | undefined,
  now: number,
): ReduceResult {
  if (state.phase.t !== 'playing') return err('wrongPhase', 'not the playing phase');
  if (state.phase.turn !== seat) return err('notYourTurn', 'it is not your turn');
  const hand = state.hands[seat] as CardId[];
  if (!hand.includes(card)) return err('cardNotInHand', 'you do not hold that card');
  if (!legalPlays(state, seat).includes(card)) {
    return err('illegalCard', 'you must follow the led suit');
  }
  if (cardKind(card).kind === 'tigress' && as !== 'pirate' && as !== 'escape') {
    return err('tigressChoiceRequired', 'declare the Tigress as pirate or escape');
  }

  const n = state.seats.length;
  const events: GameEvent[] = [];
  const play = cardKind(card).kind === 'tigress' ? { seat, card, as } : { seat, card };
  events.push(
    play.as ? { e: 'cardPlayed', seat, card, as: play.as } : { e: 'cardPlayed', seat, card },
  );

  const hands = state.hands.slice();
  hands[seat] = hand.filter((c) => c !== card);
  const tricks = state.tricks.slice();
  const idx = tricks.length - 1;
  const current = tricks[idx] as Trick;
  const plays = [...current.plays, play];

  if (plays.length < n) {
    tricks[idx] = { ...current, plays };
    const turn = left(state, seat);
    return {
      state: {
        ...state,
        hands,
        tricks,
        phase: { t: 'playing', turn, deadline: now + state.config.timeouts.playMs },
        turnId: state.turnId + 1,
      },
      events,
    };
  }

  const winner = trickWinner(plays);
  tricks[idx] = { ...current, plays, done: true, winner };
  events.push({ e: 'trickWon', trick: idx, winner });
  const handSize = state.config.handSizes[state.round] as number;

  if (tricks.length < handSize) {
    const leader = winner ?? left(state, seat);
    tricks.push({ leader, plays: [], done: false, winner: null });
    return {
      state: {
        ...state,
        hands,
        tricks,
        phase: { t: 'playing', turn: leader, deadline: now + state.config.timeouts.playMs },
        turnId: state.turnId + 1,
      },
      events,
    };
  }

  const result = scoreRound(state.round, handSize, state.bids as number[], tricks);
  events.push({ e: 'roundScored', result });
  return {
    state: {
      ...state,
      hands,
      tricks,
      history: [...state.history, result],
      scores: state.scores.map((s, i) => s + (result.seats[i] as { total: number }).total),
      phase: { t: 'roundEnd' },
      turnId: state.turnId + 1,
    },
    events,
  };
}

function advance(state: GameState, now: number): ReduceResult {
  if (state.phase.t !== 'roundEnd') return err('wrongPhase', 'the round is not over');
  if (state.round + 1 >= state.config.handSizes.length) {
    const events: GameEvent[] = [
      { e: 'gameOver', scores: state.scores, ranks: ranks(state.scores) },
    ];
    return { state: { ...state, phase: { t: 'gameOver' }, turnId: state.turnId + 1 }, events };
  }
  const events: GameEvent[] = [];
  const next = { ...state, round: state.round + 1, dealer: left(state, state.dealer) };
  return { state: dealRound(next, now, events), events };
}

function start(state: GameState, now: number): ReduceResult {
  if (state.phase.t !== 'lobby') return err('wrongPhase', 'the game has already started');
  const [dealer, rngState] = nextInt(state.rngState, state.seats.length);
  const events: GameEvent[] = [
    { e: 'gameStarted', seats: state.seats, dealer, config: state.config },
  ];
  return { state: dealRound({ ...state, rngState, dealer }, now, events), events };
}

/**
 * Engine fallback when a deadline passes: missing bids become 0 and the lowest legal card is
 * played. The server normally enqueues a smarter bot move before this fires.
 */
function timeout(state: GameState, turnId: number, now: number): ReduceResult {
  if (turnId !== state.turnId) return { state, events: [] }; // stale
  if (state.phase.t === 'bidding') {
    let cur: GameState = state;
    const events: GameEvent[] = [];
    for (let seat = 0; seat < state.seats.length; seat++) {
      if (cur.bids[seat] !== null) continue;
      const r = placeBid(cur, seat, 0, now);
      if ('error' in r) return r;
      cur = r.state;
      events.push(...r.events);
    }
    return { state: cur, events };
  }
  if (state.phase.t === 'playing') {
    const seat = state.phase.turn;
    const card = legalPlays(state, seat)[0] as CardId;
    return playCard(
      state,
      seat,
      card,
      cardKind(card).kind === 'tigress' ? 'escape' : undefined,
      now,
    );
  }
  return { state, events: [] };
}

/** Give the current phase a fresh deadline. Phases without a clock are left alone. */
function resume(state: GameState, now: number): ReduceResult {
  const t = state.config.timeouts;
  const p = state.phase;
  let phase = p;
  switch (p.t) {
    case 'bidding':
      phase = { ...p, deadline: now + t.bidMs };
      break;
    case 'playing':
      phase = { ...p, deadline: now + t.playMs };
      break;
    case 'cannon':
    case 'ability':
    case 'wager':
    case 'bidAdjust':
      phase = { ...p, deadline: now + t.abilityMs };
      break;
    default:
      return { state, events: [] };
  }
  return { state: { ...state, phase, turnId: state.turnId + 1 }, events: [] };
}

function reduceInner(state: GameState, action: Action): ReduceResult {
  switch (action.t) {
    case 'start':
      return start(state, action.now);
    case 'bid':
      return placeBid(state, action.seat, action.n, action.now);
    case 'play':
      return playCard(state, action.seat, action.card, action.as, action.now);
    case 'advance':
      return advance(state, action.now);
    case 'timeout':
      return timeout(state, action.turnId, action.now);
    case 'resume':
      return resume(state, action.now);
    case 'cannon':
    case 'wager':
    case 'ability':
      return err('unsupported', `${action.t} arrives with the special cards (M5)`);
  }
}

/** Apply an action. Appends a `phaseChanged` event whenever the phase or turn moved. */
export function reduce(state: GameState, action: Action): ReduceResult {
  const r = reduceInner(state, action);
  if ('error' in r || r.state.turnId === state.turnId) return r;
  return {
    state: r.state,
    events: [...r.events, { e: 'phaseChanged', phase: r.state.phase, turnId: r.state.turnId }],
  };
}
