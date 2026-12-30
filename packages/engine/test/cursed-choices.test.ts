import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildDeck,
  cardKind,
  checkInvariants,
  choiceTargets,
  createGame,
  cursedCard as c,
  cursedSeas,
  defaultConfig,
  HIDDEN_CARD,
  isError,
  legalPlays,
  playedFaceDown,
  reduce,
  viewFor,
  type Action,
  type CardId,
  type ChoicePayload,
  type GameConfig,
  type GameEvent,
  type GameState,
} from '../src/index.ts';
import {
  chest,
  cursedTable,
  escape,
  map,
  mermaid,
  must,
  parrot,
  pirate,
  roger,
  skullKing,
  tigress,
} from './helpers.ts';

/** A step of a scripted game: play a card on whoever's turn it is, or make a choice. */
type Step = CardId | [CardId, 'pirate' | 'escape'] | [number, ChoicePayload] | 'timeout';

function run(s: GameState, ...steps: Step[]): { s: GameState; events: GameEvent[] } {
  const events: GameEvent[] = [];
  for (const step of steps) {
    let action: Action;
    if (step === 'timeout') action = { t: 'timeout', turnId: s.turnId, now: 0 };
    else if (Array.isArray(step) && typeof step[1] === 'object') {
      action = { t: 'choose', seat: step[0], payload: step[1], now: 0 };
    } else {
      if (s.phase.t !== 'playing') throw new Error(`cannot play in ${s.phase.t}`);
      const [card, as] = (Array.isArray(step) ? step : [step]) as [CardId, 'pirate' | undefined];
      action = { t: 'play', seat: s.phase.turn, card, ...(as && { as }), now: 0 };
    }
    const r = must(s, action);
    s = r.state;
    events.push(...r.events);
    expect(checkInvariants(s)).toEqual([]);
  }
  return { s, events };
}
const refuse = (s: GameState, seat: number, payload: ChoicePayload) => {
  const r = reduce(s, { t: 'choose', seat, payload, now: 0 });
  return 'error' in r ? r.error.code : null;
};
const of = <E extends GameEvent['e']>(events: GameEvent[], e: E) =>
  events.filter((x) => x.e === e) as Extract<GameEvent, { e: E }>[];
const turn = (s: GameState) => (s.phase.t === 'playing' ? s.phase.turn : s.phase.t);

describe('The Navigator', () => {
  const table = () =>
    cursedTable([
      [c('navigator'), parrot(1)],
      [parrot(14), chest(2)],
      [chest(9), map(3)],
    ]);
  it('names the suit to follow when it leads', () => {
    const asked = run(table(), c('navigator'));
    expect(asked.s.phase).toMatchObject({ t: 'choice', card: 'navigator', actor: 0 });
    const { s, events } = run(asked.s, [0, { choice: 'navigator', suit: 'chest' }]);
    expect(of(events, 'suitNamed')).toEqual([{ e: 'suitNamed', seat: 0, suit: 'chest' }]);
    expect(turn(s)).toBe(1);
    expect(legalPlays(s, 1)).toEqual([chest(2)]);
    expect(run(s, chest(2), chest(9)).s.tricks[0]).toMatchObject({ winner: 2 });
  });
  it('wins if nobody plays that suit, Jolly Roger or a character', () => {
    const { s } = run(
      cursedTable([[c('navigator')], [parrot(14)], [chest(9)]]),
      ...[c('navigator'), [0, { choice: 'navigator', suit: 'map' }] as Step],
      ...[parrot(14), chest(9)],
    );
    expect(s.tricks[0]!.winner).toBe(0);
    const beaten = run(
      cursedTable([[c('navigator')], [roger(1)], [chest(9)]]),
      ...[c('navigator'), [0, { choice: 'navigator', suit: 'map' }] as Step],
      ...[roger(1), chest(9)],
    );
    expect(beaten.s.tricks[0]!.winner).toBe(1);
  });
  it('is a plain Escape later in the trick', () => {
    const { s } = run(
      cursedTable([[parrot(2)], [c('navigator')], [chest(9)]]),
      ...[parrot(2), c('navigator')],
    );
    expect(turn(s)).toBe(2);
    expect(run(s, chest(9)).s.tricks[0]!.winner).toBe(0);
  });
  it('refuses anything but a suit, from anyone else, or at another time', () => {
    const { s } = run(table(), c('navigator'));
    expect(refuse(s, 0, { choice: 'navigator', suit: 'gold' as never })).toBe('invalidChoice');
    expect(refuse(s, 0, { choice: 'siren', target: 1 })).toBe('invalidChoice');
    expect(refuse(s, 1, { choice: 'navigator', suit: 'map' })).toBe('notYourTurn');
    expect(refuse(table(), 0, { choice: 'navigator', suit: 'map' })).toBe('wrongPhase');
    const early = reduce(s, { t: 'play', seat: 1, card: parrot(14), now: 0 });
    expect('error' in early && early.error.code).toBe('wrongPhase');
  });
  it('decides for a Powder Keg which number is left to beat it', () => {
    const { s } = run(
      cursedTable([[c('navigator')], [parrot(9)], [chest(3)], [c('powderKeg')]]),
      ...[c('navigator'), [0, { choice: 'navigator', suit: 'parrot' }] as Step],
      ...[parrot(9), chest(3), c('powderKeg')],
    );
    expect(s.tricks[0]!.winner).toBe(0);
  });
});

describe('The Lookout', () => {
  const table = () =>
    cursedTable([
      [c('lookout'), parrot(1)],
      [parrot(14), chest(2)],
      [chest(9), map(3)],
    ]);
  it('shows one random card of a player to its player alone', () => {
    const { s, events } = run(table(), c('lookout'), [0, { choice: 'lookout', target: 2 }]);
    expect(s.phase).toMatchObject({ t: 'look', actor: 0, target: 2 });
    const seen = of(events, 'cardSeen')[0]!;
    expect([chest(9), map(3)]).toContain(seen.card);
    expect(seen).toMatchObject({ seat: 0, target: 2, to: 0 });
    expect(viewFor(s, 0).peeked).toBe(seen.card);
    for (const v of [1, 2, 'spectator'] as const) expect(viewFor(s, v).peeked).toBeNull();
    const next = run(s, [0, { choice: 'look' }]).s;
    expect(turn(next)).toBe(1);
    expect(viewFor(next, 0).peeked ?? null).toBeNull();
    expect(next.hands[2]).toEqual([map(3), chest(9)].sort((a, b) => a - b));
  });
  it('cannot be aimed at yourself or a seat that is not there', () => {
    const { s } = run(table(), c('lookout'));
    for (const target of [0, 3, -1, 0.5])
      expect(refuse(s, 0, { choice: 'lookout', target })).toBe('invalidChoice');
  });
  it('sees a card of someone yet to play the final trick, but nothing once all have', () => {
    const last = cursedTable([[parrot(1)], [c('lookout')], [chest(9)]]);
    expect(run(last, parrot(1), c('lookout')).s.phase).toMatchObject({ t: 'choice' });
    const { s } = run(last, parrot(1), c('lookout'));
    expect(refuse(s, 1, { choice: 'lookout', target: 0 })).toBe('invalidChoice');
    const none = run(
      cursedTable([[parrot(1)], [parrot(2)], [c('lookout')]]),
      ...[parrot(1), parrot(2), c('lookout')],
    );
    expect(none.s.phase.t).toBe('roundEnd');
  });
});

describe('The Siren’s Song', () => {
  const sing = (target: number): Step => [0, { choice: 'siren', target }];
  it('has the chosen player play a random legal card on their turn', () => {
    const cards = new Set<CardId>();
    for (let seed = 0; seed < 40; seed++) {
      const table = cursedTable([
        [c('siren'), parrot(1)],
        [chest(5), map(6)],
        [chest(9), map(3)],
      ]);
      const { s } = run({ ...table, rngState: seed * 7919 }, c('siren'), sing(2));
      expect(turn(s)).toBe(1);
      const after = run(s, chest(5)).s; // the rest of the trick plays itself
      expect(after.tricks[0]!.done).toBe(true);
      cards.add(after.tricks[0]!.plays[2]!.card);
    }
    // Chest was led and followed, whatever else was in the hand.
    expect([...cards]).toEqual([chest(9)]);
  });
  it('picks among all the legal cards, and either side of the Tigress', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 60; seed++) {
      const table = cursedTable([
        [c('siren'), parrot(1)],
        [tigress(), escape()],
        [chest(9), map(3)],
      ]);
      const p = run({ ...table, rngState: seed * 104729 }, c('siren'), sing(1)).s.tricks[0]!
        .plays[1]!;
      seen.add(`${p.card} ${p.as}`);
    }
    expect(seen).toEqual(
      new Set([`${tigress()} pirate`, `${tigress()} escape`, `${escape()} undefined`]),
    );
  });
  it('leaves the choice of a random card to its player', () => {
    const { s } = run(
      cursedTable([
        [c('siren'), parrot(1)],
        [c('lookout'), c('underTheTable')],
        [chest(9), map(3)],
      ]),
      ...[c('siren'), sing(1)],
    );
    expect(s.phase).toMatchObject({ t: 'choice', actor: 1 });
  });
  it('can only call someone who has not played, and is a plain Escape if all have', () => {
    const table = cursedTable([[parrot(1)], [c('siren')], [chest(9)]]);
    const { s } = run(table, parrot(1), c('siren'));
    expect(refuse(s, 1, { choice: 'siren', target: 0 })).toBe('invalidChoice');
    expect(run(s, [1, { choice: 'siren', target: 2 }]).s.phase.t).toBe('roundEnd');
    const last = run(
      cursedTable([[parrot(1)], [parrot(2)], [c('siren')]]),
      ...[parrot(1), parrot(2), c('siren')],
    );
    expect(last.s.phase.t).toBe('roundEnd');
  });
});

describe('Under the Table', () => {
  const table = () =>
    cursedTable([
      [c('underTheTable'), parrot(1), map(1)],
      [parrot(14), chest(2), map(2)],
      [chest(9), map(3), roger(3)],
    ]);
  const open = () =>
    run(table(), c('underTheTable'), [0, { choice: 'underTheTable', target: 2 }]).s;

  it('swaps the cards two players pick without seeing each other’s', () => {
    let s = open();
    expect(s.phase).toMatchObject({ t: 'swap', actor: 0, target: 2 });
    const first = run(s, [2, { choice: 'swap', card: roger(3) }]);
    s = first.s;
    expect(s.phase.t).toBe('swap');
    expect(viewFor(s, 0).picked).toEqual([false, false, true]);
    // Nobody learns what was picked, not even the player it is meant for.
    for (const v of [0, 1, 'spectator'] as const)
      expect(JSON.stringify(viewFor(s, v))).not.toContain(`${roger(3)}`);
    expect(first.events).toEqual([{ e: 'swapPicked', seat: 2 }]);
    const { s: after, events } = run(s, [0, { choice: 'swap', card: parrot(1) }]);
    expect(after.hands[0]).toEqual([map(1), roger(3)]);
    expect(after.hands[2]).toEqual([parrot(1), chest(9), map(3)]);
    expect(turn(after)).toBe(1);
    expect(of(events, 'ownSwap')).toEqual([
      { e: 'ownSwap', seat: 0, other: 2, gave: parrot(1), got: roger(3), to: 0 },
      { e: 'ownSwap', seat: 2, other: 0, gave: roger(3), got: parrot(1), to: 2 },
    ]);
    expect(events.filter((e) => e.to === undefined).every((e) => !('gave' in e))).toBe(true);
  });
  it('refuses a third player, a second pick and a card not held', () => {
    let s = open();
    expect(refuse(s, 1, { choice: 'swap', card: parrot(14) })).toBe('notYourTurn');
    expect(refuse(s, 0, { choice: 'swap', card: roger(3) })).toBe('cardNotInHand');
    expect(refuse(s, 0, { choice: 'swap', card: c('underTheTable') })).toBe('cardNotInHand');
    s = run(s, [0, { choice: 'swap', card: parrot(1) }]).s;
    expect(refuse(s, 0, { choice: 'swap', card: map(1) })).toBe('alreadyChosen');
  });
  it('picks at random for whoever lets the time run out, keeping a pick already made', () => {
    const got = new Set<CardId>();
    for (let seed = 0; seed < 40; seed++) {
      const s = { ...open(), rngState: seed * 6151 };
      const { s: after } = run(s, [0, { choice: 'swap', card: parrot(1) }], 'timeout');
      expect(after.hands[2]).toContain(parrot(1));
      got.add(after.hands[0]!.find((x) => x !== map(1))!);
    }
    expect(got).toEqual(new Set([chest(9), map(3), roger(3)]));
  });
  it('can run out of time with only the chosen player ready', () => {
    const { s } = run(open(), [2, { choice: 'swap', card: roger(3) }], 'timeout');
    expect(turn(s)).toBe(1);
    expect(s.hands[0]).toContain(roger(3));
  });
  it('does nothing without cards to give', () => {
    const { s } = run(
      cursedTable([[c('underTheTable')], [parrot(2)], [parrot(3)]]),
      c('underTheTable'),
    );
    expect(turn(s)).toBe(1);
    expect(choiceTargets('underTheTable', 0, [2, 0, 1], [])).toEqual([2]);
  });
});

describe('Fog Bank', () => {
  const table = () =>
    cursedTable([
      [parrot(5), parrot(1)],
      [c('fogBank'), parrot(2)],
      [parrot(9), chest(3)],
      [parrot(8), skullKing()],
    ]);
  it('lets everyone after it play anything, unseen until the trick is done', () => {
    const { s, events } = run(table(), parrot(5), c('fogBank'));
    expect(legalPlays(s, 2)).toEqual([parrot(9), chest(3)]);
    const hidden = run(s, chest(3));
    expect(hidden.events).toEqual([
      { e: 'cardHidden', seat: 2 },
      { e: 'ownCard', seat: 2, card: chest(3), to: 2 },
      expect.objectContaining({ e: 'phaseChanged' }),
    ]);
    for (const v of [0, 1, 3, 'spectator'] as const)
      expect(viewFor(hidden.s, v).tricks[0]!.plays[2]).toEqual({ seat: 2, card: HIDDEN_CARD });
    expect(viewFor(hidden.s, 2).tricks[0]!.plays[2]).toEqual({ seat: 2, card: chest(3) });
    expect(viewFor(hidden.s, 0).tricks[0]!.plays[0]!.card).toBe(parrot(5));

    const end = run(hidden.s, skullKing());
    expect(end.s.tricks[0]).toMatchObject({ done: true, winner: 3 });
    expect(viewFor(end.s, 0).tricks[0]!.plays[3]!.card).toBe(skullKing());
    const order = end.events.map((e) => e.e);
    expect(order.indexOf('cardsRevealed')).toBeLessThan(order.indexOf('trickWon'));
    expect(of(events, 'cardPlayed').map((e) => e.card)).toEqual([parrot(5), c('fogBank')]);
  });
  it('keeps the led suit and the order of play', () => {
    const { s } = run(
      cursedTable([[c('fogBank')], [chest(3)], [parrot(14)], [chest(4)]]),
      ...[c('fogBank'), chest(3), parrot(14), chest(4)],
    );
    expect(s.tricks[0]!.winner).toBe(3);
  });
  it('declares a Tigress in secret', () => {
    const { s, events } = run(
      cursedTable([[c('fogBank')], [tigress()], [parrot(14)]]),
      ...([c('fogBank'), [tigress(), 'pirate']] as Step[]),
    );
    expect(of(events, 'ownCard')[0]).toMatchObject({ as: 'pirate', to: 1 });
    expect(JSON.stringify(viewFor(s, 2))).not.toContain('pirate"');
    expect(run(s, parrot(14)).s.tricks[0]!.winner).toBe(1);
  });
  it('silences what a card does on play, but nothing after that', () => {
    const { s } = run(
      cursedTable([
        [c('fogBank'), parrot(1)],
        [c('lookout'), parrot(2)],
        [c('siren'), parrot(3)],
        [c('underTheTable'), parrot(4)],
        [c('hydra'), parrot(6)],
        [c('maelstrom'), parrot(7)],
        [parrot(9), parrot(8)],
      ]),
      ...[c('fogBank'), c('lookout'), c('siren'), c('underTheTable')],
      ...[c('hydra'), c('maelstrom'), parrot(9)],
    );
    expect(s.tricks[0]).toMatchObject({ winner: 6, worth: 2 });
    expect(s.hands[0]).toEqual([parrot(8)]);
  });
  it('hides the random card of a player the Siren called', () => {
    const { s, events } = run(
      cursedTable([[c('siren')], [c('fogBank')], [mermaid()], [pirate()]]),
      ...[c('siren'), [0, { choice: 'siren', target: 2 }] as Step, c('fogBank')],
    );
    expect(turn(s)).toBe(3);
    expect(of(events, 'cardHidden')).toEqual([{ e: 'cardHidden', seat: 2 }]);
    expect(viewFor(s, 3).tricks[0]!.plays[2]!.card).toBe(HIDDEN_CARD);
  });
});

describe('the clock', () => {
  it('makes a random valid choice, the same one for the same seed', () => {
    const cards = ['navigator', 'lookout', 'siren', 'underTheTable'] as const;
    for (const card of cards) {
      const at = (rngState: number) => {
        const s = run(
          cursedTable([
            [c(card), parrot(1)],
            [parrot(14), chest(2)],
            [chest(9), map(3)],
          ]),
          c(card),
        ).s;
        expect(s.phase).toMatchObject({ t: 'choice', card, deadline: 20_000 });
        return run({ ...s, rngState }, 'timeout').s;
      };
      const marks = Array.from({ length: 30 }, (_, i) => at(i * 7907).tricks[0]!.plays[0]!);
      const options = new Set(marks.map((p) => p.suit ?? p.target));
      expect(options.size).toBe(card === 'navigator' ? 4 : 2);
      expect(at(5)).toEqual(at(5));
    }
  });
  it('starts again when a paused game resumes, keeping what is already chosen', () => {
    let s = run(
      cursedTable([
        [c('underTheTable'), parrot(1)],
        [parrot(14), chest(2)],
        [chest(9), map(3)],
      ]),
      ...[c('underTheTable'), [0, { choice: 'underTheTable', target: 1 }] as Step],
      ...[[1, { choice: 'swap', card: chest(2) }] as Step],
    ).s;
    const before = s.turnId;
    s = must(s, { t: 'resume', now: 50_000 }).state;
    expect(s.phase).toMatchObject({ t: 'swap', deadline: 70_000 });
    expect(s.turnId).toBe(before + 1);
    expect(viewFor(s, 0).picked).toEqual([false, true, false]);
    expect(must(s, { t: 'timeout', turnId: before, now: 0 }).state).toBe(s);
    for (const [card, payload] of [
      ['navigator', null],
      ['lookout', { choice: 'lookout', target: 1 }],
    ] as const) {
      const steps: Step[] = [c(card), ...(payload ? [[0, payload] as Step] : [])];
      const open = run(
        cursedTable([
          [c(card), parrot(1)],
          [parrot(14), chest(2)],
          [chest(9), map(3)],
        ]),
        ...steps,
      ).s;
      const r = must(open, { t: 'resume', now: 50_000 });
      expect(r.state.phase).toMatchObject({ t: payload ? 'look' : 'choice', deadline: 70_000 });
    }
  });
});

/** Every legal move, picked at random, for any phase. Now and then the clock runs out instead. */
function randomMove(s: GameState, pick: (n: number) => number): Action {
  const now = 0;
  const one = <T>(xs: readonly T[]): T => xs[pick(xs.length)] as T;
  const p = s.phase;
  if (p.t !== 'roundEnd' && pick(12) === 0) return { t: 'timeout', turnId: s.turnId, now };
  if (p.t !== 'roundEnd' && pick(40) === 0) return { t: 'resume', now };
  const max = s.config.handSizes[s.round] as number;
  const seats = s.seats.map((_, i) => i);
  const choose = (seat: number, payload: ChoicePayload): Action => ({
    ...{ t: 'choose', seat, payload, now },
  });
  switch (p.t) {
    case 'bidding':
      return { t: 'bid', seat: s.bids.indexOf(null), n: pick(max + 1), now };
    case 'cannon':
      return { t: 'cannon', seat: s.loaded.indexOf(false), load: 'cannonball', now };
    case 'playing': {
      const card = one(legalPlays(s, p.turn));
      const as = one(['pirate', 'escape'] as const);
      const declared = cardKind(card).kind === 'tigress' && { as };
      return { t: 'play', seat: p.turn, card, ...declared, now };
    }
    case 'wager':
      return { t: 'wager', seat: p.actor, amount: one([0, 10, 20] as const), now };
    case 'choice': {
      if (p.card === 'navigator') {
        const suit = one(['parrot', 'chest', 'map', 'roger'] as const);
        return choose(p.actor, { choice: 'navigator', suit });
      }
      const counts = s.hands.map((h) => h.length);
      const targets = choiceTargets(p.card, p.actor, counts, s.tricks.at(-1)!.plays);
      return choose(p.actor, { choice: p.card, target: one(targets) });
    }
    case 'look':
      return choose(p.actor, { choice: 'look' });
    case 'swap': {
      const seat = one([p.actor, p.target].filter((x) => s.picks?.[x] == null));
      return choose(seat, { choice: 'swap', card: one(s.hands[seat]!) });
    }
    case 'ability':
      if (p.ability !== 'rosie') return { t: 'timeout', turnId: s.turnId, now };
      return {
        t: 'ability',
        seat: p.actor,
        payload: { ability: 'rosie', leader: one(seats) },
        now,
      };
    case 'bidAdjust':
      return { t: 'timeout', turnId: s.turnId, now };
    default:
      return { t: 'advance', now };
  }
}

/**
 * The same state with everything `viewer` may not see replaced: other hands, the undealt cards,
 * cards others have played face down, their picks, the Lookout's card and the dice. If a view
 * lets any of it through, it changes with this.
 */
function scramble(s: GameState, viewer: number | 'spectator', pick: (n: number) => number) {
  const last = s.tricks.at(-1);
  const hiddenAt = (i: number) =>
    !!last && !last.done && playedFaceDown(last.plays, i) && last.plays[i]!.seat !== viewer;
  const secret = [
    ...s.hands.flatMap((h, seat) => (seat === viewer ? [] : h)),
    ...s.undealt,
    ...(last?.plays ?? []).flatMap((p, i) => (hiddenAt(i) ? [p.card] : [])),
  ];
  for (let i = secret.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [secret[i], secret[j]] = [secret[j]!, secret[i]!];
  }
  const deal = (n: number) => secret.splice(0, n);
  const hands = s.hands.map((h, seat) => (seat === viewer ? h : deal(h.length)));
  const undealt = deal(s.undealt.length);
  const plays = last?.plays.map((p, i) =>
    hiddenAt(i) ? { seat: p.seat, card: deal(1)[0]!, as: 'pirate' as const } : p,
  );
  const looking = s.phase.t === 'look' && s.phase.actor === viewer;
  return {
    ...s,
    seed: 'other',
    rngState: pick(2 ** 31),
    hands,
    undealt,
    ...(!looking && s.peeked != null && { peeked: 1 + pick(87) }),
    ...(s.picks && {
      picks: s.picks.map((x, seat) => x && (seat === viewer ? x : hands[seat]![0]!)),
    }),
    ...(last && { tricks: [...s.tricks.slice(0, -1), { ...last, plays: plays! }] }),
  };
}

describe('property: random games with the Cursed Seas', () => {
  it('keep every invariant and show nobody what they may not see', { timeout: 60_000 }, () => {
    const seen = new Set<string>();
    fc.assert(
      fc.property(
        fc.constantFrom(3, 4, 5, 6, 7, 8),
        fc.integer({ min: 1, max: 2 ** 31 }),
        fc.boolean(),
        (players, seed, rascal) => {
          const config: GameConfig = {
            ...defaultConfig(players),
            cards: { tigress: true, loot: true, kraken: true, whale: true },
            cursed: cursedSeas(true),
            pirateAbilities: true,
            scoring: rascal ? 'rascal' : 'classic',
            cannon: rascal,
            handSizes: [3, 5, 8, 10].filter((h) => h * players <= 87),
          };
          const seats = Array.from({ length: players }, (_, i) => ({ id: `${i}`, name: `${i}` }));
          const g = createGame(config, seats, `c${seed}`);
          if (isError(g)) throw new Error(g.message);
          expect(buildDeck(config)).toHaveLength(87);
          let x = seed;
          const pick = (n: number) => {
            x = (Math.imul(x, 48271) + 11) >>> 0;
            return (x >>> 8) % n;
          };
          let s = must(g, { t: 'start', now: 0 }).state;
          for (let i = 0; i < 6000 && s.phase.t !== 'gameOver'; i++) {
            const { state, events } = must(s, randomMove(s, pick));
            s = state;
            seen.add(s.phase.t);
            expect(checkInvariants(s)).toEqual([]);
            for (const v of [...s.seats.keys(), 'spectator' as const]) {
              if (s.phase.t === 'ability' && s.phase.ability !== 'rosie') continue; // see special.test
              expect(viewFor(scramble(s, v, pick), v)).toEqual(viewFor(s, v));
            }
            // What everyone is told names a card only once it is face up for all to see.
            const table = new Set(s.tricks.flatMap((t) => t.plays.map((p) => p.card)));
            const last = s.tricks.at(-1);
            if (last && !last.done)
              last.plays.forEach((p, j) => playedFaceDown(last.plays, j) && table.delete(p.card));
            for (const e of events) {
              seen.add(e.e);
              if (e.to !== undefined) expect(e.to).toBe(e.seat);
              else if (e.e === 'cardsRevealed') expect(s.tricks[e.trick]!.done).toBe(true);
              else if ('card' in e && typeof e.card === 'number') {
                expect(table.has(e.card)).toBe(true);
              }
            }
          }
          expect(s.phase.t).toBe('gameOver');
        },
      ),
      { numRuns: 60 },
    );
    // The games did get to everything there is to check.
    for (const what of ['choice', 'look', 'swap', 'cardHidden', 'cardsRevealed', 'ownSwap'])
      expect(seen).toContain(what);
    for (const what of ['trickDoubled', 'trickStolen', 'handsPassed', 'bidsPassed', 'cardSeen'])
      expect(seen).toContain(what);
  });
});
