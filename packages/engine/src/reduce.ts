import { buildDeck, cardKind } from './cards.ts';
import { validateConfig } from './config.ts';
import { nextInt, seedToState, shuffle } from './rng.ts';
import { ranks, scoreRound } from './scoring.ts';
import { legalPlaysFor, trickOutcome } from './trick.ts';
import type {
  AbilityPayload,
  Action,
  CardId,
  GameConfig,
  GameEvent,
  GameState,
  Load,
  PirateName,
  ReduceResult,
  RuleError,
  PlayedCard,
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
    loaded: Array(n).fill(false),
    drawn: [],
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
    loaded: Array(n).fill(false),
    drawn: [],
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
  const revealed = { ...state, bids };
  if (state.config.scoring === 'rascal' && state.config.cannon) {
    return {
      state: {
        ...revealed,
        phase: { t: 'cannon', deadline: now + state.config.timeouts.abilityMs },
        turnId: state.turnId + 1,
      },
      events,
    };
  }
  return { state: beginPlay(revealed, now), events };
}

/** Open the first trick of a round, led by the player to the dealer's left. */
function beginPlay(state: GameState, now: number): GameState {
  const leader = left(state, state.dealer);
  return {
    ...state,
    tricks: [{ leader, plays: [], done: false, winner: null }],
    phase: { t: 'playing', turn: leader, deadline: now + state.config.timeouts.playMs },
    turnId: state.turnId + 1,
  };
}

function chooseLoad(state: GameState, seat: SeatIdx, load: Load, now: number): ReduceResult {
  if (state.phase.t !== 'cannon') return err('wrongPhase', 'not the cannon phase');
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.seats.length) {
    return err('badSeat', 'no such seat');
  }
  if (load !== 'cannonball' && load !== 'grapeshot') return err('invalidAbility', 'unknown load');
  if (state.loaded[seat]) return err('alreadyChosen', 'load already chosen');
  const loads = state.loads.slice();
  loads[seat] = load;
  const loaded = state.loaded.slice();
  loaded[seat] = true;
  const events: GameEvent[] = [{ e: 'loadChosen', seat }];
  const next = { ...state, loads, loaded };
  if (loaded.some((l) => !l)) return { state: next, events };
  events.push({ e: 'loadsRevealed', loads });
  return { state: beginPlay(next, now), events };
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

  const outcome = trickOutcome(plays, n);
  const winner = outcome.winner === null ? null : (plays[outcome.winner] as PlayedCard).seat;
  tricks[idx] = { ...current, plays, done: true, winner };
  events.push({ e: 'trickWon', trick: idx, winner });
  const handSize = state.config.handSizes[state.round] as number;

  if (tricks.length >= handSize) {
    // Final trick of the round: score it. No pirate ability on the final trick.
    const result = scoreRound(state.round, handSize, state.bids as number[], tricks, {
      scoring: state.config.scoring,
      loads: state.loads,
      wagers: state.wagers,
    });
    events.push({ e: 'roundScored', result });
    return {
      state: {
        ...state,
        hands,
        tricks,
        history: [...state.history, result],
        scores: state.scores.map((sc, i) => sc + (result.seats[i] as { total: number }).total),
        phase: { t: 'roundEnd' },
        turnId: state.turnId + 1,
      },
      events,
    };
  }

  const after: GameState = { ...state, hands, tricks };
  const winnerCard =
    outcome.winner === null ? null : cardKind((plays[outcome.winner] as PlayedCard).card);
  if (state.config.pirateAbilities && winner !== null && winnerCard?.kind === 'pirate') {
    const opened = openAbility(after, winnerCard.name, winner, now, events);
    if (opened) return { state: opened, events };
  }
  return { state: nextTrick(after, outcome.nextLeader ?? (winner as SeatIdx), now), events };
}

/** Open the next trick under `leader`. */
function nextTrick(state: GameState, leader: SeatIdx, now: number): GameState {
  return {
    ...state,
    tricks: [...state.tricks, { leader, plays: [], done: false, winner: null }],
    phase: { t: 'playing', turn: leader, deadline: now + state.config.timeouts.playMs },
    turnId: state.turnId + 1,
  };
}

/**
 * The pirate won the trick: open its ability phase. Returns null when there is nothing to do
 * (Bendt or Juanita with too few undealt cards), in which case play simply continues.
 */
function openAbility(
  state: GameState,
  pirate: PirateName,
  actor: SeatIdx,
  now: number,
  events: GameEvent[],
): GameState | null {
  const deadline = now + state.config.timeouts.abilityMs;
  const turnId = state.turnId + 1;
  switch (pirate) {
    case 'rosie':
      return { ...state, phase: { t: 'ability', ability: 'rosie', actor, deadline }, turnId };
    case 'rascal':
      return { ...state, phase: { t: 'wager', actor, deadline }, turnId };
    case 'harry':
      return { ...state, phase: { t: 'bidAdjust', actor, deadline }, turnId };
    case 'juanita':
      if (state.undealt.length === 0) return null;
      events.push({ e: 'undealtSeen', seat: actor, cards: state.undealt, to: actor });
      return { ...state, phase: { t: 'ability', ability: 'juanita', actor, deadline }, turnId };
    case 'bendt': {
      if (state.undealt.length < 2) return null;
      // Draw exactly two cards at random from the undealt pile, once.
      let rng = state.rngState;
      const pile = state.undealt.slice();
      const drawn: CardId[] = [];
      for (let k = 0; k < 2; k++) {
        let i: number;
        [i, rng] = nextInt(rng, pile.length);
        drawn.push(...pile.splice(i, 1));
      }
      drawn.sort((a, b) => a - b);
      const hands = state.hands.slice();
      hands[actor] = [...(hands[actor] as CardId[]), ...drawn].sort((a, b) => a - b);
      events.push({ e: 'cardsDrawn', seat: actor, cards: drawn, to: actor });
      return {
        ...state,
        rngState: rng,
        hands,
        undealt: pile,
        drawn,
        phase: { t: 'ability', ability: 'bendt', actor, deadline },
        turnId,
      };
    }
  }
}

/** Close an ability phase: the next trick is led by the trick's winner unless Rosie says otherwise. */
function closeAbility(state: GameState, now: number, leader?: SeatIdx): GameState {
  const last = state.tricks[state.tricks.length - 1] as Trick;
  return nextTrick({ ...state, drawn: [] }, leader ?? (last.winner as SeatIdx), now);
}

function useAbility(
  state: GameState,
  seat: SeatIdx,
  payload: AbilityPayload,
  now: number,
): ReduceResult {
  const p = state.phase;
  if (p.t !== 'ability' && p.t !== 'bidAdjust') return err('wrongPhase', 'no ability to use');
  if (p.actor !== seat) return err('notYourTurn', 'it is not your ability');
  const wrong = () => err('invalidAbility', 'that is not the ability in play');
  if (p.t === 'bidAdjust') {
    if (payload.ability !== 'harry') return wrong();
    const handSize = state.config.handSizes[state.round] as number;
    const bid = (state.bids[seat] as number) + payload.delta;
    if (![-1, 0, 1].includes(payload.delta) || bid < 0 || bid > handSize) {
      return err('invalidBid', `bid must stay between 0 and ${handSize}`);
    }
    const bids = state.bids.slice();
    bids[seat] = bid;
    const events: GameEvent[] = payload.delta === 0 ? [] : [{ e: 'bidAdjusted', seat, bid }];
    return { state: closeAbility({ ...state, bids }, now), events };
  }
  if (payload.ability !== p.ability) return wrong();
  switch (payload.ability) {
    case 'rosie': {
      const leader = payload.leader;
      if (!Number.isInteger(leader) || leader < 0 || leader >= state.seats.length) {
        return err('badSeat', 'no such seat');
      }
      return {
        state: closeAbility(state, now, leader),
        events: [{ e: 'leaderChosen', by: seat, leader }],
      };
    }
    case 'juanita':
      return { state: closeAbility(state, now), events: [] };
    case 'bendt': {
      const [a, b] = payload.discard;
      const hand = state.hands[seat] as CardId[];
      if (a === b || !hand.includes(a) || !hand.includes(b)) {
        return err('cardNotInHand', 'discard two different cards from your hand');
      }
      const hands = state.hands.slice();
      hands[seat] = hand.filter((c) => c !== a && c !== b);
      const undealt = [...state.undealt, a, b].sort((x, y) => x - y);
      return {
        state: closeAbility({ ...state, hands, undealt }, now),
        events: [{ e: 'cardsDiscarded', seat, cards: [a, b], to: seat }],
      };
    }
  }
}

function placeWager(state: GameState, seat: SeatIdx, amount: number, now: number): ReduceResult {
  const p = state.phase;
  if (p.t !== 'wager') return err('wrongPhase', 'no wager to place');
  if (p.actor !== seat) return err('notYourTurn', 'it is not your wager');
  if (amount !== 0 && amount !== 10 && amount !== 20) {
    return err('invalidAbility', 'wager 0, 10 or 20 points');
  }
  const wagers = state.wagers.slice();
  wagers[seat] = amount;
  return {
    state: closeAbility({ ...state, wagers }, now),
    events: [{ e: 'wagerPlaced', seat, amount }],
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
  const p = state.phase;
  if (p.t === 'cannon') {
    let cur: GameState = state;
    const events: GameEvent[] = [];
    for (let seat = 0; seat < state.seats.length; seat++) {
      if (cur.loaded[seat]) continue;
      const r = chooseLoad(cur, seat, 'grapeshot', now);
      if ('error' in r) return r;
      cur = r.state;
      events.push(...r.events);
    }
    return { state: cur, events };
  }
  if (p.t === 'wager') return placeWager(state, p.actor, 0, now);
  if (p.t === 'bidAdjust') {
    return useAbility(state, p.actor, { ability: 'harry', delta: 0 }, now);
  }
  if (p.t === 'ability') {
    // Defaults: Rosie leaves the normal leader, Juanita closes, Bendt discards what he drew.
    const payload: AbilityPayload =
      p.ability === 'bendt'
        ? { ability: 'bendt', discard: state.drawn as [CardId, CardId] }
        : p.ability === 'rosie'
          ? {
              ability: 'rosie',
              leader: (state.tricks[state.tricks.length - 1] as Trick).winner as SeatIdx,
            }
          : { ability: 'juanita' };
    return useAbility(state, p.actor, payload, now);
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
      return chooseLoad(state, action.seat, action.load, action.now);
    case 'wager':
      return placeWager(state, action.seat, action.amount, action.now);
    case 'ability':
      return useAbility(state, action.seat, action.payload, action.now);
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
