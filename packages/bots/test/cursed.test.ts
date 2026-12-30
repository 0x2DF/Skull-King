import { describe, expect, it } from 'vitest';
import {
  cardKind,
  checkInvariants,
  createGame,
  cursedCard as c,
  cursedSeas,
  defaultConfig,
  HIDDEN_CARD,
  isError,
  reduce,
  viewFor,
  type Action,
  type CardId,
  type GameConfig,
  type GameState,
} from '@skull-king/engine';
import {
  asked,
  createBot,
  createHardBot,
  fitsNetwork,
  knowledge,
  Memory,
  playOut,
  sampleTable,
  seededRng,
  toAction,
  type Bot,
  type BotKind,
} from '../src/index.ts';

const config = (n: number, over: Partial<GameConfig> = {}): GameConfig => ({
  ...defaultConfig(n),
  cards: { tigress: true, loot: true, kraken: true, whale: true },
  cursed: cursedSeas(true),
  pirateAbilities: true,
  ...over,
});
const must = (s: GameState, a: Action): GameState => {
  const r = reduce(s, a);
  if ('error' in r) throw new Error(`${a.t} in ${s.phase.t}: ${r.error.message}`);
  return r.state;
};
const start = (cfg: GameConfig, n: number, seed: string): GameState => {
  const seats = Array.from({ length: n }, (_, i) => ({ id: `b${i}`, name: `B${i}` }));
  const g = createGame(cfg, seats, seed);
  if (isError(g)) throw new Error(g.message);
  return must(g, { t: 'start', now: 0 });
};
const quick = (level: BotKind): Bot =>
  level === 'hard' ? createHardBot({ deals: 3, minDeals: 3, maxMs: 1e9 }) : createBot(level);

/** Plays a whole game, calling `watch` before each move. */
function play(
  levels: BotKind[],
  seed: number,
  over: Partial<GameConfig>,
  watch: (s: GameState, seat: number) => void = () => {},
  after: (s: GameState, a: Action) => void = () => {},
): Set<string> {
  const n = levels.length;
  const bots = levels.map(quick);
  const rng = seededRng(seed);
  const phases = new Set<string>();
  let s = start(config(n, over), n, `cursed-${seed}`);
  while (s.phase.t !== 'gameOver') {
    phases.add(s.phase.t);
    if (s.phase.t === 'roundEnd') {
      s = must(s, { t: 'advance', now: 0 });
      continue;
    }
    const seat = levels.findIndex((_, i) => asked(viewFor(s, i)) !== null);
    if (seat < 0) throw new Error(`nobody to move in ${s.phase.t}`);
    watch(s, seat);
    const move = bots[seat]!.move(viewFor(s, seat), rng);
    if (!move) throw new Error('no move');
    const action = toAction(move, seat, 0);
    s = must(s, action);
    after(s, action);
    expect(checkInvariants(s)).toEqual([]);
  }
  return phases;
}

describe('bots in the Cursed Seas', () => {
  for (const [level, seeds] of [
    ['random', 12],
    ['easy', 6],
    ['medium', 6],
    ['hard', 6],
  ] as const) {
    it(`${level}: every choice is a legal one`, { timeout: 60_000 }, () => {
      const phases = new Set<string>();
      for (let seed = 1; seed <= seeds; seed++) {
        const rascal = seed % 2 === 1;
        play(Array(3 + (seed % 6)).fill(level), seed, {
          scoring: rascal ? 'rascal' : 'classic',
          cannon: rascal,
        }).forEach((p) => phases.add(p));
      }
      for (const p of ['choice', 'look', 'swap']) expect(phases).toContain(p);
    });
  }

  it('leaves the Very hard bot’s seat to the Hard bot, even with one card on', () => {
    const base = defaultConfig(3);
    expect(fitsNetwork(base)).toBe(true);
    expect(fitsNetwork({ ...base, cursed: { hydra: true } })).toBe(false);
    play(['veryHard', 'random', 'random'], 1, { handSizes: [2], cursed: { hydra: true } });
  });
});

describe('what a bot remembers', () => {
  it(
    'is true of the hands as they are, however often they are passed on',
    { timeout: 30_000 },
    () => {
      let checked = 0;
      for (let seed = 1; seed <= 150; seed++) {
        const n = 3 + (seed % 4);
        const memories = Array.from({ length: n }, () => new Memory());
        play(
          Array(n).fill('random'),
          seed,
          { handSizes: [5, 7, 9] },
          (s, seat) => {
            const view = viewFor(s, seat);
            const memory = memories[seat] as Memory;
            memory.observe(view);
            const k = knowledge(view, memory);
            for (const [card, holder] of k.held ?? []) {
              expect(s.hands[holder], `card ${card} at seat ${holder}`).toContain(card);
              checked++;
            }
            // Nobody's card is ruled out, not even one lying face down.
            const others = s.hands.flatMap((h, i) => (i === seat ? [] : h));
            for (const card of others) expect(k.unseen).toContain(card);
          },
          (s, a) => {
            if (a.t === 'choose' && a.payload.choice === 'swap') {
              const trick = s.tricks.findLast((t) =>
                t.plays.some((p) => p.card === c('underTheTable')),
              )!;
              const { seat, target } = trick.plays.find((p) => p.card === c('underTheTable'))!;
              memories[a.seat]!.gave(a.payload.card, a.seat === seat ? target! : seat);
            }
            if (a.t === 'ability' && a.payload.ability === 'bendt') {
              memories[a.seat]!.discarded(viewFor(s, a.seat), a.payload.discard);
            }
          },
        );
      }
      expect(checked).toBeGreaterThan(100);
    },
  );

  it('counts a suit as gone only from a hand that really lacks it', () => {
    let checked = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const n = 3 + (seed % 4);
      // Without abilities: a Bendt draws new cards, which this has never followed.
      const over = { handSizes: [6, 9], pirateAbilities: false };
      play(Array(n).fill('random'), seed, over, (s, seat) => {
        knowledge(viewFor(s, seat)).voids.forEach((suits, i) => {
          for (const suit of suits) {
            const held = (s.hands[i] as CardId[]).map(cardKind);
            expect(held.some((k) => k.kind === 'number' && k.suit === suit)).toBe(false);
            checked++;
          }
        });
      });
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe('cards lying face down', () => {
  it('are guessed from what is unseen, one for each', () => {
    const s = start(config(4, { handSizes: [3] }), 4, 'fog');
    const view = viewFor(s, 0);
    const k = knowledge(view);
    const plays = [
      { seat: 1, card: c('fogBank') },
      { seat: 2, card: HIDDEN_CARD },
      { seat: 3, card: HIDDEN_CARD },
    ];
    const rng = seededRng(3);
    for (let i = 0; i < 30; i++) {
      const { hands, plays: shown } = sampleTable(k, [1], [3, 2, 2, 2], plays, rng);
      const all = [...[...hands.values()].flat(), ...shown.slice(1).map((p) => p.card)];
      expect(all).toHaveLength(8);
      expect(new Set(all).size).toBe(8);
      for (const card of all) expect(k.unseen).toContain(card);
    }
  });
});

describe('a round played out in a bot’s head', () => {
  it('follows the Hydra, the Ledger and the Maelstrom like the engine does', () => {
    const deal = {
      me: 3,
      hands: [[1], [2], [3], [c('maelstrom'), 4]],
      tricks: [],
      leader: 0,
      plays: [
        { seat: 0, card: 14 },
        { seat: 1, card: c('hydra') },
        { seat: 2, card: c('ledger') },
      ],
    };
    const last = { seat: 3, card: c('maelstrom') };
    const r = playOut(deal, [2, 0, 0, 1], 2, last, seededRng(1));
    expect(r.tricks[0]).toMatchObject({ winner: 0, worth: 2 });
    expect(r.bids).toEqual([0, 0, 1, 2]);
    // Everyone plays the last trick with the card of the player on their right.
    expect(r.tricks[1]!.plays.map((p) => p.card)).toEqual([4, 1, 2, 3]);
  });
});
