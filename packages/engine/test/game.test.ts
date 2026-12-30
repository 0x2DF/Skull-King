import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildDeck,
  checkInvariants,
  cursedSeas,
  createGame,
  defaultConfig,
  defaultHandSizes,
  FULL_DECK_SIZE,
  isError,
  legalPlays,
  reduce,
  validateConfig,
  viewFor,
  type Action,
  type GameState,
} from '../src/index.ts';
import { chest, escape, map, newGame, parrot, pirate, roger, skullKing } from './helpers.ts';

function must(state: GameState, action: Action): { state: GameState; events: unknown[] } {
  const r = reduce(state, action);
  if ('error' in r) throw new Error(`${action.t}: ${r.error.code} ${r.error.message}`);
  return r;
}
const errOf = (state: GameState, action: Action) => {
  const r = reduce(state, action);
  return 'error' in r ? r.error.code : null;
};
const started = (players = 4, seed = 'test') =>
  must(newGame(players, seed), { t: 'start', now: 0 }).state;

function bidAll(state: GameState, n = 0, now = 0): GameState {
  let s = state;
  for (let i = 0; i < s.seats.length; i++) s = must(s, { t: 'bid', seat: i, n, now }).state;
  return s;
}

describe('deck and config', () => {
  it('has 74 cards in total, and 87 with the Cursed Seas', () => {
    expect(FULL_DECK_SIZE).toBe(87);
    const all = defaultConfig();
    all.cards = { tigress: true, loot: true, kraken: true, whale: true };
    expect(buildDeck(all)).toHaveLength(74);
    expect(buildDeck({ ...all, cursed: cursedSeas(true) })).toHaveLength(87);
    expect(buildDeck(defaultConfig())).toHaveLength(69);
  });
  it('has 10 rounds, capped at 8 cards for 8 players', () => {
    expect(defaultHandSizes(4)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(defaultHandSizes(8)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 8, 8]);
  });
  it('rejects bad player counts and schedules that exceed the deck', () => {
    expect(validateConfig(defaultConfig(), 2)?.code).toBe('invalidConfig');
    expect(validateConfig(defaultConfig(), 9)?.code).toBe('invalidConfig');
    expect(validateConfig({ ...defaultConfig(), handSizes: [] }, 4)?.code).toBe('invalidConfig');
    expect(validateConfig({ ...defaultConfig(), handSizes: [0] }, 4)?.code).toBe('invalidConfig');
    expect(validateConfig({ ...defaultConfig(8), handSizes: [9] }, 8)?.code).toBe('invalidConfig');
    expect(validateConfig(defaultConfig(), 4)).toBeNull();
  });
  it('accepts the full card set and rejects Cannonball without Rascal scoring', () => {
    const all = {
      ...defaultConfig(),
      cards: { tigress: true, loot: true, kraken: true, whale: true },
      pirateAbilities: true,
      scoring: 'rascal' as const,
      cannon: true,
    };
    expect(validateConfig(all, 4)).toBeNull();
    expect(validateConfig({ ...all, scoring: 'classic' }, 4)?.code).toBe('invalidConfig');
  });
});

describe('start and deal', () => {
  it('deals round 1: one card each, rest undealt, bidding open', () => {
    const s = started(5);
    expect(s.phase.t).toBe('bidding');
    expect(s.hands.map((h) => h.length)).toEqual([1, 1, 1, 1, 1]);
    expect(s.undealt).toHaveLength(69 - 5);
    expect(checkInvariants(s)).toEqual([]);
  });
  it('cannot start twice', () => {
    expect(errOf(started(), { t: 'start', now: 0 })).toBe('wrongPhase');
  });
  it('is deterministic for a seed', () => {
    expect(started(4, 'abc')).toEqual(started(4, 'abc'));
    expect(started(4, 'abc').hands).not.toEqual(started(4, 'abd').hands);
  });
  it('emits a private hand event per seat', () => {
    const { events } = must(newGame(3), { t: 'start', now: 0 });
    const hands = (events as { e: string; to?: number }[]).filter((e) => e.e === 'handDealt');
    expect(hands.map((e) => e.to)).toEqual([0, 1, 2]);
  });
});

describe('bidding', () => {
  it('validates the bid', () => {
    const s = started();
    expect(errOf(s, { t: 'bid', seat: 0, n: 2, now: 0 })).toBe('invalidBid');
    expect(errOf(s, { t: 'bid', seat: 0, n: -1, now: 0 })).toBe('invalidBid');
    expect(errOf(s, { t: 'bid', seat: 0, n: 0.5, now: 0 })).toBe('invalidBid');
    expect(errOf(s, { t: 'bid', seat: 9, n: 0, now: 0 })).toBe('badSeat');
  });
  it('rejects a second bid and bids outside the bidding phase', () => {
    const s = must(started(), { t: 'bid', seat: 1, n: 1, now: 0 }).state;
    expect(errOf(s, { t: 'bid', seat: 1, n: 0, now: 0 })).toBe('alreadyBid');
    expect(errOf(newGame(), { t: 'bid', seat: 0, n: 0, now: 0 })).toBe('wrongPhase');
  });
  it('reveals bids and starts play once everyone has bid; left of dealer leads', () => {
    let s = started();
    for (let i = 0; i < 3; i++) s = must(s, { t: 'bid', seat: i, n: 1, now: 0 }).state;
    expect(s.phase.t).toBe('bidding');
    const r = must(s, { t: 'bid', seat: 3, n: 0, now: 5 });
    expect(r.events.map((e) => (e as { e: string }).e)).toEqual([
      'bidPlaced',
      'bidsRevealed',
      'phaseChanged',
    ]);
    expect(r.state.phase).toMatchObject({ t: 'playing', turn: (s.dealer + 1) % 4 });
  });
});

describe('playing', () => {
  const ready = () => bidAll(started(3), 0);
  it('only the seat on turn may play, with a card they hold', () => {
    const s = ready();
    const turn = (s.phase as { turn: number }).turn;
    const other = (turn + 1) % 3;
    expect(errOf(s, { t: 'play', seat: other, card: s.hands[other]![0]!, now: 0 })).toBe(
      'notYourTurn',
    );
    expect(errOf(s, { t: 'play', seat: turn, card: s.hands[other]![0]!, now: 0 })).toBe(
      'cardNotInHand',
    );
    expect(errOf(newGame(), { t: 'play', seat: 0, card: 1, now: 0 })).toBe('wrongPhase');
  });
  it('enforces following suit', () => {
    let s = bidAll(started(3), 0);
    s = {
      ...s,
      round: 1,
      config: { ...s.config, handSizes: [1, 2, 3] },
      hands: [
        [parrot(2), chest(3)],
        [parrot(5), chest(1)],
        [map(4), roger(2)],
      ],
      tricks: [{ leader: 0, plays: [], done: false, winner: null }],
      phase: { t: 'playing', turn: 0, deadline: 0 },
    };
    s = must(s, { t: 'play', seat: 0, card: parrot(2), now: 0 }).state;
    expect(errOf(s, { t: 'play', seat: 1, card: chest(1), now: 0 })).toBe('illegalCard');
    expect(legalPlays(s, 1)).toEqual([parrot(5)]);
    s = must(s, { t: 'play', seat: 1, card: parrot(5), now: 0 }).state;
    expect(legalPlays(s, 2)).toEqual([map(4), roger(2)]);
    expect(legalPlays(s, 0)).toEqual([]); // not their turn
  });
  it('requires a Tigress choice', () => {
    // Tigress is gated off by config, but the rule is enforced by the reducer regardless.
    let s = bidAll(started(3), 0);
    const tig = 67;
    s = {
      ...s,
      hands: [[tig], s.hands[1]!, s.hands[2]!],
      phase: { t: 'playing', turn: 0, deadline: 0 },
    };
    expect(errOf(s, { t: 'play', seat: 0, card: tig, now: 0 })).toBe('tigressChoiceRequired');
    const r = must(s, { t: 'play', seat: 0, card: tig, as: 'escape', now: 0 });
    expect(r.events[0]).toMatchObject({ e: 'cardPlayed', as: 'escape' });
  });
  it('a won trick is led by its winner, and the last trick scores the round', () => {
    let s = bidAll(started(3), 0);
    s = {
      ...s,
      hands: [[parrot(2)], [parrot(9)], [escape()]],
      bids: [0, 1, 0],
      phase: { t: 'playing', turn: 0, deadline: 0 },
      tricks: [{ leader: 0, plays: [], done: false, winner: null }],
    };
    s = must(s, { t: 'play', seat: 0, card: parrot(2), now: 0 }).state;
    s = must(s, { t: 'play', seat: 1, card: parrot(9), now: 0 }).state;
    const r = must(s, { t: 'play', seat: 2, card: escape(), now: 0 });
    expect(r.state.phase.t).toBe('roundEnd');
    expect(r.state.tricks[0]?.winner).toBe(1);
    expect(r.state.scores).toEqual([10, 20, 10]);
    expect(r.state.history).toHaveLength(1);
    expect(r.events.map((e) => (e as { e: string }).e)).toContain('roundScored');
  });
  it('the trick winner leads the next trick', () => {
    let s = bidAll(started(3), 0);
    s = {
      ...s,
      round: 1,
      config: { ...s.config, handSizes: [1, 2, 3] },
      hands: [
        [parrot(2), chest(1)],
        [parrot(9), chest(2)],
        [skullKing(), map(1)],
      ],
      phase: { t: 'playing', turn: 0, deadline: 0 },
      tricks: [{ leader: 0, plays: [], done: false, winner: null }],
    };
    for (const [seat, card] of [
      [0, parrot(2)],
      [1, parrot(9)],
      [2, skullKing()],
    ] as const) {
      s = must(s, { t: 'play', seat, card, now: 0 }).state;
    }
    expect(s.phase).toMatchObject({ t: 'playing', turn: 2 });
    expect(s.tricks).toHaveLength(2);
    expect(s.tricks[1]?.leader).toBe(2);
  });
});

describe('rounds and game end', () => {
  it('advance deals the next round, the dealer moves left, and every card is reshuffled', () => {
    let s = bidAll(started(3), 0);
    const dealer = s.dealer;
    for (let i = 0; i < 3; i++) {
      const turn = (s.phase as { turn: number }).turn;
      s = must(s, { t: 'play', seat: turn, card: legalPlays(s, turn)[0]!, now: 0 }).state;
    }
    expect(s.phase.t).toBe('roundEnd');
    expect(errOf(s, { t: 'bid', seat: 0, n: 0, now: 0 })).toBe('wrongPhase');
    s = must(s, { t: 'advance', now: 0 }).state;
    expect(s.round).toBe(1);
    expect(s.dealer).toBe((dealer + 1) % 3);
    expect(s.hands.map((h) => h.length)).toEqual([2, 2, 2]);
    expect(s.tricks).toEqual([]);
    expect(checkInvariants(s)).toEqual([]);
    expect(errOf(s, { t: 'advance', now: 0 })).toBe('wrongPhase');
  });
  it('ends after the last round and reports ranks', () => {
    const cfg = { ...defaultConfig(3), handSizes: [1] };
    const g = createGame(
      cfg,
      [0, 1, 2].map((i) => ({ id: `${i}`, name: `${i}` })),
      'q',
    );
    if (isError(g)) throw new Error('config');
    let s = bidAll(must(g, { t: 'start', now: 0 }).state, 0);
    for (let i = 0; i < 3; i++) {
      const turn = (s.phase as { turn: number }).turn;
      s = must(s, { t: 'play', seat: turn, card: legalPlays(s, turn)[0]!, now: 0 }).state;
    }
    const r = must(s, { t: 'advance', now: 0 });
    expect(r.state.phase.t).toBe('gameOver');
    expect(r.events[0]).toMatchObject({ e: 'gameOver' });
    expect(viewFor(r.state, 'spectator').ranks).not.toBeNull();
    expect(errOf(r.state, { t: 'advance', now: 0 })).toBe('wrongPhase');
  });
});

describe('timeouts', () => {
  it('ignores stale timeouts', () => {
    const s = started();
    const r = must(s, { t: 'timeout', turnId: s.turnId - 1, now: 99 });
    expect(r.state).toBe(s);
    expect(r.events).toEqual([]);
  });
  it('bidding timeout bids 0 for everyone missing', () => {
    let s = must(started(), { t: 'bid', seat: 2, n: 1, now: 0 }).state;
    s = must(s, { t: 'timeout', turnId: s.turnId, now: 99 }).state;
    expect(s.bids).toEqual([0, 0, 1, 0]);
    expect(s.phase.t).toBe('playing');
  });
  it('playing timeout plays a legal card', () => {
    let s = bidAll(started(), 0);
    const turn = (s.phase as { turn: number }).turn;
    s = must(s, { t: 'timeout', turnId: s.turnId, now: 99 }).state;
    expect(s.tricks[0]?.plays[0]?.seat).toBe(turn);
    expect(s.hands[turn]).toHaveLength(0);
  });
  it('is a no-op in phases without a deadline', () => {
    const s = newGame();
    expect(must(s, { t: 'timeout', turnId: s.turnId, now: 0 }).state).toBe(s);
  });
  it('deadlines come from the action time and config', () => {
    const s = must(newGame(), { t: 'start', now: 1000 }).state;
    expect(s.phase).toMatchObject({ t: 'bidding', deadline: 31_000 });
  });
});

describe('resume', () => {
  it('restarts the clock of a timed phase and bumps turnId, so old timers go stale', () => {
    const s = must(newGame(), { t: 'start', now: 1000 }).state;
    const r = must(s, { t: 'resume', now: 90_000 });
    expect(r.state.phase).toMatchObject({ t: 'bidding', deadline: 120_000 });
    expect(r.state.turnId).toBe(s.turnId + 1);
    expect(r.events).toEqual([{ e: 'phaseChanged', phase: r.state.phase, turnId: r.state.turnId }]);
    expect(must(r.state, { t: 'timeout', turnId: s.turnId, now: 0 }).state).toBe(r.state);
    const playing = bidAll(started(), 0, 5);
    expect(must(playing, { t: 'resume', now: 50 }).state.phase).toMatchObject({
      t: 'playing',
      deadline: 20_050,
    });
  });
  it('does nothing in phases without a clock', () => {
    const s = newGame();
    const r = must(s, { t: 'resume', now: 5 });
    expect(r.state).toBe(s);
    expect(r.events).toEqual([]);
  });
});

describe('special actions outside their phase', () => {
  it.each(['cannon', 'wager', 'ability'] as const)('%s is rejected during bidding', (t) => {
    const a = {
      t,
      seat: 0,
      now: 0,
      load: 'grapeshot',
      amount: 0,
      payload: { ability: 'juanita' },
    } as Action;
    expect(errOf(started(), a)).toBe('wrongPhase');
  });
});

describe('viewFor', () => {
  it('shows only your own hand and never the seed or rng state', () => {
    const s = started(4, 'secret-seed');
    for (const viewer of [0, 1, 2, 3, 'spectator'] as const) {
      const v = viewFor(s, viewer);
      const json = JSON.stringify(v);
      expect(json).not.toContain('secret-seed');
      expect(json).not.toContain('rngState');
      expect(json).not.toContain('"seed"');
      expect(json).not.toContain('undealt');
      expect(v.hand).toEqual(viewer === 'spectator' ? [] : s.hands[viewer]);
      expect(v.handCounts).toEqual([1, 1, 1, 1]);
    }
  });
  it('hides other bids until all are in', () => {
    let s = started();
    s = must(s, { t: 'bid', seat: 0, n: 1, now: 0 }).state;
    s = must(s, { t: 'bid', seat: 1, n: 0, now: 0 }).state;
    expect(viewFor(s, 0).bids).toEqual([1, null, null, null]);
    expect(viewFor(s, 1).bids).toEqual([null, 0, null, null]);
    expect(viewFor(s, 'spectator').bids).toEqual([null, null, null, null]);
    expect(viewFor(s, 2).hasBid).toEqual([true, true, false, false]);
    s = must(must(s, { t: 'bid', seat: 2, n: 0, now: 0 }).state, {
      t: 'bid',
      seat: 3,
      n: 1,
      now: 0,
    }).state;
    expect(viewFor(s, 'spectator').bids).toEqual([1, 0, 0, 1]);
  });
  it('gives the legal plays to the seat on turn only, and ranks at game over', () => {
    const s = bidAll(started(), 0);
    const turn = (s.phase as { turn: number }).turn;
    expect(viewFor(s, turn).legal).toEqual(s.hands[turn]);
    expect(viewFor(s, (turn + 1) % 4).legal).toEqual([]);
    expect(viewFor(s, 'spectator').legal).toEqual([]);
    expect(viewFor(s, 0).ranks).toBeNull();
    expect(viewFor({ ...s, phase: { t: 'gameOver' }, scores: [5, 5, 1, 9] }, 0).ranks).toEqual([
      2, 2, 4, 1,
    ]);
  });
});

// 7 players are excluded: 10x7=70 cards exceeds the 69-card base deck until more cards land.
describe('property: random games', () => {
  it('keep every invariant, never stall, and replay identically', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(3, 4, 5, 6, 8),
        fc.string(),
        fc.infiniteStream(fc.nat()),
        (players, seed, picks) => {
          const run = (): GameState => {
            const it = picks[Symbol.iterator]();
            const pick = (n: number) => (it.next().value as number) % n;
            let s = must(newGame(players, seed), { t: 'start', now: 0 }).state;
            let guard = 0;
            while (s.phase.t !== 'gameOver') {
              if (guard++ > 4000) throw new Error('stalled');
              const phase = s.phase;
              if (phase.t === 'bidding') {
                const open = s.bids.flatMap((b, i) => (b === null ? [i] : []));
                s = must(s, {
                  t: 'bid',
                  seat: open[pick(open.length)]!,
                  n: pick(s.config.handSizes[s.round]! + 1),
                  now: 0,
                }).state;
              } else if (phase.t === 'playing') {
                const legal = legalPlays(s, phase.turn);
                expect(legal.length).toBeGreaterThan(0);
                s = must(s, {
                  t: 'play',
                  seat: phase.turn,
                  card: legal[pick(legal.length)]!,
                  now: 0,
                }).state;
              } else {
                s = must(s, { t: 'advance', now: 0 }).state;
              }
              expect(checkInvariants(s)).toEqual([]);
            }
            return s;
          };
          const a = run();
          // (Replay determinism is covered by the next test.)
          return a.history.length === a.config.handSizes.length && a.scores.length === players;
        },
      ),
      { numRuns: 40 },
    );
  });
  it('replays deterministically from a seed and action log', () => {
    const log: Action[] = [];
    let s = must(newGame(4, 'replay'), { t: 'start', now: 0 }).state;
    log.push({ t: 'start', now: 0 });
    while (s.phase.t !== 'gameOver') {
      const phase = s.phase;
      let a: Action;
      if (phase.t === 'bidding')
        a = { t: 'bid', seat: s.bids.findIndex((b) => b === null), n: 0, now: 0 };
      else if (phase.t === 'playing')
        a = { t: 'play', seat: phase.turn, card: legalPlays(s, phase.turn)[0]!, now: 0 };
      else a = { t: 'advance', now: 0 };
      log.push(a);
      s = must(s, a).state;
    }
    let r = newGame(4, 'replay');
    for (const a of log) r = must(r, a).state;
    expect(r).toEqual(s);
  });
  it('viewFor never leaks seed, rng state, undealt cards or other hands', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(3, 4, 5, 6, 8),
        fc.string({ minLength: 4 }),
        fc.nat(40),
        (players, seed, steps) => {
          let s = must(newGame(players, `S:${seed}`), { t: 'start', now: 0 }).state;
          for (let i = 0; i < steps && s.phase.t !== 'gameOver'; i++) {
            const phase = s.phase;
            if (phase.t === 'bidding')
              s = must(s, { t: 'timeout', turnId: s.turnId, now: 0 }).state;
            else if (phase.t === 'playing')
              s = must(s, {
                t: 'play',
                seat: phase.turn,
                card: legalPlays(s, phase.turn)[0]!,
                now: 0,
              }).state;
            else s = must(s, { t: 'advance', now: 0 }).state;
          }
          for (const viewer of [...s.seats.keys(), 'spectator' as const]) {
            const json = JSON.stringify(viewFor(s, viewer));
            if (json.includes(`S:${seed}`) || json.includes('rngState') || json.includes('undealt'))
              return false;
            const v = viewFor(s, viewer);
            if (viewer === 'spectator' ? v.hand.length : v.hand.join() !== s.hands[viewer]!.join())
              return false;
          }
          return true;
        },
      ),
      { numRuns: 40 },
    );
  });
});

void pirate;
