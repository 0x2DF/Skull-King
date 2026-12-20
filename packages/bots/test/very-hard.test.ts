import {
  createGame,
  defaultConfig,
  isError,
  reduce,
  viewFor,
  type Action,
  type GameConfig,
  type GameState,
  type SeatIdx,
} from '@skull-king/engine';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  createBot,
  fitsNetwork,
  seededRng,
  storedBotLevel,
  toAction,
  type Bot,
  type BotMove,
} from '../src/index.ts';

/** One round of a game the trainer played with these weights (see update-very-hard.ts). */
interface Round {
  game: number;
  rascal: boolean;
  handSize: number;
  dealer: number;
  scores: number[];
  hands: number[][];
  bids: number[];
  cannonball: boolean[];
  tricks: { plays: [number, number, number][] }[];
  /** [tricks done, seat, pirate, four numbers about what was done] */
  skills: [number, number, number, number, number, number, number][];
}

const PIRATE = { rosie: 62, bendt: 63, rascal: 64, juanita: 65, harry: 66 };

const games = new Map<number, Round[]>();
const log = readFileSync(new URL('very-hard-games.jsonl', import.meta.url), 'utf8');
for (const line of log.split('\n').filter(Boolean)) {
  const round = JSON.parse(line) as Round;
  games.set(round.game, [...(games.get(round.game) ?? []), round]);
}

/** Play a recorded game again on the engine, asking a fresh bot for every move on the way. */
function replay(rounds: Round[], count: (kind: string) => void): void {
  const n = rounds[0]!.hands.length;
  const rascal = rounds[0]!.rascal;
  const created = createGame(
    {
      ...defaultConfig(n),
      handSizes: rounds.map((r) => r.handSize),
      scoring: rascal ? 'rascal' : 'classic',
      cannon: rascal,
      cards: { tigress: true, loot: true, kraken: true, whale: true },
      pirateAbilities: true,
    },
    Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })),
    'replay',
  );
  if (isError(created)) throw new Error(created.message);
  let state: GameState = created;
  const bots: Bot[] = Array.from({ length: n }, () => createBot('veryHard'));
  const now = 0;
  const step = (a: Action): void => {
    const next = reduce(state, a);
    if ('error' in next) throw new Error(`${JSON.stringify(a)}: ${next.error.message}`);
    state = next.state;
  };
  /** The bot must choose what the trainer's did. */
  const ask = (seat: SeatIdx, expected: BotMove) => {
    const view = viewFor(state, seat);
    const move = bots[seat]!.move(view, seededRng(1));
    if (move?.t === 'ability' && move.payload.ability === 'bendt') move.payload.discard.sort();
    expect(move, `round ${state.round + 1}, seat ${seat}`).toEqual(expected);
    count(move!.t === 'ability' ? move!.payload.ability : move!.t);
    step(toAction(expected, seat, now));
  };

  step({ t: 'start', now });
  for (const r of rounds) {
    const held = new Set(r.hands.flat());
    state = {
      ...state,
      dealer: r.dealer,
      hands: r.hands.map((h) => h.slice()),
      undealt: Array.from({ length: 74 }, (_, i) => i + 1).filter((c) => !held.has(c)),
    };
    expect(state.scores).toEqual(r.scores);
    r.bids.forEach((bid, seat) => {
      // The log has the bids after Harry changed them.
      const harry = r.skills.find((s) => s[1] === seat && s[2] === PIRATE.harry);
      ask(seat, { t: 'bid', n: bid - (harry ? harry[3] - 1 : 0) });
    });
    if (r.rascal) {
      r.cannonball.forEach((ball, seat) =>
        ask(seat, { t: 'cannon', load: ball ? 'cannonball' : 'grapeshot' }),
      );
    }
    r.tricks.forEach((trick, i) => {
      for (const [seat, card, how] of trick.plays) {
        const as = how === 1 ? ('pirate' as const) : ('escape' as const);
        ask(seat, how ? { t: 'play', card, as } : { t: 'play', card });
      }
      for (const [, seat, pirate, a, b, c, d] of r.skills.filter((s) => s[0] === i + 1)) {
        if (pirate === PIRATE.rosie) {
          ask(seat, { t: 'ability', payload: { ability: 'rosie', leader: a } });
        } else if (pirate === PIRATE.rascal) {
          ask(seat, { t: 'wager', amount: a as 0 | 10 | 20 });
        } else if (pirate === PIRATE.harry) {
          const delta = (a - 1) as -1 | 0 | 1;
          ask(seat, { t: 'ability', payload: { ability: 'harry', delta } });
        } else if (pirate === PIRATE.juanita) {
          ask(seat, { t: 'ability', payload: { ability: 'juanita' } });
        } else {
          // The engine drew two cards of its own: swap them for the trainer's.
          const mine = state.drawn;
          const pile = [...state.undealt, ...mine];
          const hand = state.hands[seat]!.filter((x) => !mine.includes(x));
          state = {
            ...state,
            hands: state.hands.map((h, s) => (s === seat ? [...hand, a, b] : h)),
            undealt: pile.filter((x) => x !== a && x !== b),
            drawn: [a, b],
          };
          const discard = [c, d].sort() as [number, number];
          ask(seat, { t: 'ability', payload: { ability: 'bendt', discard } });
        }
      }
    });
    step({ t: 'advance', now });
  }
}

describe('the Very hard bot', () => {
  it('makes every move the trainer made with the same weights', () => {
    const asked = new Map<string, number>();
    for (const rounds of games.values()) {
      replay(rounds, (kind) => asked.set(kind, (asked.get(kind) ?? 0) + 1));
    }
    for (const kind of ['bid', 'cannon', 'play', 'wager', 'rosie', 'bendt', 'juanita', 'harry']) {
      expect(asked.get(kind), kind).toBeGreaterThan(0);
    }
  }, 60_000);

  it('is remembered as its own level', () => {
    expect(storedBotLevel('veryHard')).toBe('veryHard');
  });
});

/** A whole game on the engine with a Very hard bot in every seat. */
function selfPlay(config: GameConfig): GameState {
  const seats = Array.from({ length: 4 }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
  const created = createGame(config, seats, 'self-play');
  if (isError(created)) throw new Error(created.message);
  let state: GameState = created;
  const bots = seats.map(() => createBot('veryHard'));
  const step = (a: Action): void => {
    const next = reduce(state, a);
    if ('error' in next) throw new Error(`${JSON.stringify(a)}: ${next.error.message}`);
    state = next.state;
  };
  step({ t: 'start', now: 0 });
  for (let i = 0; state.phase.t !== 'gameOver'; i++) {
    if (i > 5000) throw new Error('the game is stuck');
    if (state.phase.t === 'roundEnd') step({ t: 'advance', now: 0 });
    else {
      const seat = seats.findIndex((_, s) => bots[s]!.move(viewFor(state, s), seededRng(i)));
      step(toAction(bots[seat]!.move(viewFor(state, seat), seededRng(i))!, seat, 0));
    }
  }
  return state;
}

describe('the Very hard bot under rules it was not trained on', () => {
  // The trainer always has the optional cards and skills, and at most ten rounds of ten.
  it.each([
    ['without the optional cards and skills', defaultConfig(4)],
    ['with Rascal scoring and no cannon', { ...defaultConfig(4), scoring: 'rascal' as const }],
  ])('plays a whole game %s', (_, config) => {
    expect(selfPlay(config).history).toHaveLength(10);
  });

  it('leaves longer games to the Hard bot', () => {
    expect(fitsNetwork(defaultConfig(4))).toBe(true);
    expect(fitsNetwork({ ...defaultConfig(4), handSizes: Array<number>(11).fill(1) })).toBe(false);
    expect(fitsNetwork({ ...defaultConfig(4), handSizes: [11] })).toBe(false);
  });
});
