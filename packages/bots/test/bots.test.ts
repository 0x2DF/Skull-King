import { describe, expect, it } from 'vitest';
import {
  checkInvariants,
  createGame,
  defaultConfig,
  isError,
  reduce,
  viewFor,
  type GameConfig,
  type GameState,
  type GameView,
} from '@skull-king/engine';
import {
  asked,
  createBot,
  createHardBot,
  myScore,
  WIN_VALUE,
  seededRng,
  storedBotLevel,
  toAction,
  winChance,
  type Bot,
  type BotKind,
} from '../src/index.ts';

const FULL: Partial<GameConfig> = {
  cards: { tigress: true, loot: true, kraken: true, whale: true },
  pirateAbilities: true,
};

/** Plays a whole game; `levels[seat]` picks each seat's bot. Returns the final state. */
function play(
  levels: BotKind[],
  seed: number,
  config: Partial<GameConfig> = {},
  make: (level: BotKind) => Bot = createBot,
): GameState {
  const n = levels.length;
  const seats = levels.map((_, i) => ({ id: `b${i}`, name: `B${i}` }));
  const created = createGame({ ...defaultConfig(n), ...config }, seats, `bots-${seed}`);
  if (isError(created)) throw new Error(created.message);
  const rng = seededRng(seed);
  const bots = levels.map((level) => make(level));
  const step = (s: GameState, a: Parameters<typeof reduce>[1]) => {
    const r = reduce(s, a);
    if ('error' in r) throw new Error(`${a.t}: ${r.error.code} ${r.error.message}`);
    return r.state;
  };
  let s = step(created, { t: 'start', now: 0 });
  for (let i = 0; i < 20000 && s.phase.t !== 'gameOver'; i++) {
    if (s.phase.t === 'roundEnd') {
      s = step(s, { t: 'advance', now: 0 });
      continue;
    }
    let moved = false;
    for (let seat = 0; seat < n && !moved; seat++) {
      const move = (bots[seat] as Bot).move(viewFor(s, seat), rng);
      if (!move) continue;
      s = step(s, toAction(move, seat, 0));
      moved = true;
    }
    if (!moved) throw new Error(`nobody to move in phase ${s.phase.t}`);
    expect(checkInvariants(s)).toEqual([]);
  }
  expect(s.phase.t).toBe('gameOver');
  return s;
}

describe('bots only make legal moves', () => {
  // Six seeds already cover every table size in both decks; the cheap random bot plays more.
  // Hard thinks on a small budget here: legality doesn't depend on how hard it thinks.
  const quickHard = (level: BotKind) =>
    level === 'hard' ? createHardBot({ deals: 3, minDeals: 3, maxMs: 1e9 }) : createBot(level);
  for (const [level, seeds] of [
    ['random', 12],
    ['easy', 6],
    ['medium', 6],
    ['hard', 6],
  ] as const) {
    it(`${level}: base game and every card and rule`, { timeout: 30_000 }, () => {
      for (let seed = 1; seed <= seeds; seed++) {
        play(Array([3, 4, 5, 6, 8][seed % 5]).fill(level), seed, {}, quickHard);
        const n = 3 + (seed % 6);
        play(
          Array(n).fill(level),
          seed,
          { ...FULL, scoring: seed % 2 ? 'rascal' : 'classic', cannon: seed % 2 === 1 },
          quickHard,
        );
      }
    });
  }
});

describe('bots see only their own view', () => {
  it('ask nothing from a spectator or out of turn', () => {
    const created = createGame(
      defaultConfig(3),
      [0, 1, 2].map((i) => ({ id: `${i}`, name: `${i}` })),
      'v',
    );
    if (isError(created)) throw new Error(created.message);
    const r = reduce(created, { t: 'start', now: 0 });
    if ('error' in r) throw new Error('start');
    expect(asked(viewFor(r.state, 'spectator'))).toBeNull();
    expect(createBot('medium').move(viewFor(r.state, 'spectator'), seededRng(1))).toBeNull();
    expect(asked(viewFor(r.state, 0))).toBe('bid');
  });
});

/** Mean score per seat for each level over a run of four-player games. */
function meanScores(levels: BotKind[], seeds: number): Partial<Record<BotKind, number>> {
  const totals: Partial<Record<BotKind, { score: number; seats: number }>> = {};
  for (let seed = 100; seed < 100 + seeds; seed++) {
    const s = play(levels, seed, seed % 2 ? FULL : {});
    s.scores.forEach((score, i) => {
      const t = (totals[levels[i] as BotKind] ??= { score: 0, seats: 0 });
      t.score += score;
      t.seats++;
    });
  }
  return Object.fromEntries(
    Object.entries(totals).map(([level, t]) => [level, t.score / t.seats]),
  ) as Partial<Record<BotKind, number>>;
}

describe('medium bot', () => {
  it('values strong cards above weak ones', () => {
    expect(winChance(68)).toBeGreaterThan(winChance(62)); // Skull King over a pirate
    expect(winChance(62)).toBeGreaterThan(winChance(56)); // pirate over a Roger 14
    expect(winChance(56)).toBeGreaterThan(winChance(43)); // Roger 14 over Roger 1
    expect(winChance(57)).toBe(0); // escape
  });
});

describe('difficulty levels', () => {
  it('rank random < easy < medium over many games', { timeout: 60_000 }, () => {
    const easy = meanScores(['easy', 'random', 'easy', 'random'], 40);
    expect(easy.easy).toBeGreaterThan(easy.random as number);
    const medium = meanScores(['medium', 'easy', 'medium', 'easy'], 40);
    expect(medium.medium).toBeGreaterThan(medium.easy as number);
  });

  it('map stored seat levels, including those saved before difficulties', () => {
    expect(storedBotLevel('easy')).toBe('easy');
    expect(storedBotLevel('medium')).toBe('medium');
    expect(storedBotLevel('hard')).toBe('hard');
    expect(storedBotLevel('random')).toBe('easy');
    expect(storedBotLevel('heuristic')).toBe('medium');
    expect(storedBotLevel('nonsense')).toBeNull();
    expect(storedBotLevel(undefined)).toBeNull();
  });
});

describe('hard bot', () => {
  /** Seat 0's view of a fresh three-player game of one-card rounds, holding `hand`. */
  function bidding(hand: number[]): GameView {
    const created = createGame(
      { ...defaultConfig(3), handSizes: [1] },
      [0, 1, 2].map((i) => ({ id: `${i}`, name: `${i}` })),
      'hard',
    );
    if (isError(created)) throw new Error(created.message);
    const r = reduce(created, { t: 'start', now: 0 });
    if ('error' in r) throw new Error(r.error.message);
    return { ...viewFor(r.state, 0), hand };
  }

  it('values winning the game in the last round when playing to win', () => {
    // Seat 0 takes the only trick with the Skull King on a bid of one (+20); the others make
    // their zero bids (+10 each). That ties seat 0 with seat 1 for the game.
    const played = {
      bids: [1, 0, 0],
      tricks: [
        {
          leader: 0,
          plays: [
            { seat: 0, card: 68 },
            { seat: 1, card: 2 },
            { seat: 2, card: 3 },
          ],
          done: true,
          winner: 0,
        },
      ],
    };
    const last = { ...bidding([68]), scores: [100, 110, 0] };
    expect(myScore(last, 0, played)).toBe(20);
    expect(myScore(last, 0, played, {}, true)).toBe(20 + WIN_VALUE / 2);
    const notLast = { ...last, config: { ...last.config, handSizes: [1, 1] } };
    expect(myScore(notLast, 0, played, {}, true)).toBe(20);
  });

  it('bids one with the Skull King alone and nothing with an Escape', () => {
    expect(createHardBot().move(bidding([68]), seededRng(1))).toEqual({ t: 'bid', n: 1 });
    expect(createHardBot().move(bidding([57]), seededRng(1))).toEqual({ t: 'bid', n: 0 });
  });

  it('ducks under the trick when it bid zero, and takes it when it needs it', () => {
    // Last to play to a parrot trick led at 10 (cards 10 and 3 are parrots 10 and 3).
    const base = bidding([14, 2]);
    const view = (bid: number): GameView => ({
      ...base,
      config: { ...base.config, handSizes: [2] },
      phase: { t: 'playing', turn: 0, deadline: 0 },
      bids: [bid, 1, 1],
      hasBid: [true, true, true],
      handCounts: [2, 1, 1],
      tricks: [
        {
          leader: 1,
          plays: [
            { seat: 1, card: 10 },
            { seat: 2, card: 3 },
          ],
          done: false,
          winner: null,
        },
      ],
      legal: [14, 2],
    });
    expect(createHardBot().move(view(0), seededRng(2))).toEqual({ t: 'play', card: 2 });
    expect(createHardBot().move(view(2), seededRng(2))).toEqual({ t: 'play', card: 14 });
  });
});
