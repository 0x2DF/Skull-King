import { describe, expect, it } from 'vitest';
import {
  checkInvariants,
  cursedCard as c,
  trickOwner,
  tricksWonBy,
  trickWorth,
  viewFor,
  type CardId,
  type GameEvent,
  type GameState,
} from '../src/index.ts';
import {
  chest,
  cursedTable,
  escape,
  find,
  map,
  must,
  parrot,
  pirate,
  roger,
  skullKing,
} from './helpers.ts';

const kraken = () => find((k) => k.kind === 'kraken');

/** Plays the cards in turn order and returns the state and everything that happened. */
function run(s: GameState, ...cards: CardId[]): { s: GameState; events: GameEvent[] } {
  const events: GameEvent[] = [];
  for (const card of cards) {
    if (s.phase.t !== 'playing') throw new Error(`cannot play in ${s.phase.t}`);
    const r = must(s, { t: 'play', seat: s.phase.turn, card, now: 0 });
    s = r.state;
    events.push(...r.events);
    expect(checkInvariants(s)).toEqual([]);
  }
  return { s, events };
}
const won = (s: GameState) => s.seats.map((_, seat) => tricksWonBy(s.tricks, seat));
const of = <E extends GameEvent['e']>(events: GameEvent[], e: E) =>
  events.filter((x) => x.e === e) as Extract<GameEvent, { e: E }>[];

describe('The Hydra', () => {
  it('makes its trick count as two', () => {
    const { s, events } = run(
      cursedTable([
        [parrot(9), parrot(1)],
        [c('hydra'), parrot(2)],
        [parrot(3), parrot(4)],
      ]),
      ...[parrot(9), c('hydra'), parrot(3)],
    );
    expect(won(s)).toEqual([2, 0, 0]);
    expect(of(events, 'trickDoubled')).toEqual([{ e: 'trickDoubled', trick: 0, seat: 0 }]);
  });
  it('counts on the final trick, towards the bid', () => {
    const { s } = run(
      cursedTable([[parrot(9)], [c('hydra')], [parrot(3)]], [1, 0, 0]),
      ...[parrot(9), c('hydra'), parrot(3)],
    );
    expect(s.history[0]!.seats[0]).toMatchObject({ bid: 1, won: 2, total: -10 });
  });
  it('does nothing when the Kraken takes the trick', () => {
    const { s, events } = run(
      cursedTable([[parrot(9)], [c('hydra')], [kraken()]]),
      ...[parrot(9), c('hydra'), kraken()],
    );
    expect(won(s)).toEqual([0, 0, 0]);
    expect(trickWorth(s.tricks[0]!)).toBe(0);
    expect(of(events, 'trickDoubled')).toEqual([]);
  });
});

describe('Ghost Ship', () => {
  it('gives the previous trick to this trick’s winner, bonuses apart', () => {
    const { s, events } = run(
      cursedTable(
        [
          [parrot(14), parrot(1)],
          [parrot(2), parrot(9)],
          [parrot(3), c('ghostShip')],
        ],
        [0, 2, 0],
      ),
      ...[parrot(14), parrot(2), parrot(3)],
      ...[parrot(1), parrot(9), c('ghostShip')],
    );
    expect(won(s)).toEqual([0, 2, 0]);
    expect(s.tricks[0]).toMatchObject({ winner: 0, owner: 1 });
    expect(of(events, 'trickStolen')).toEqual([{ e: 'trickStolen', trick: 0, from: 0, seat: 1 }]);
    // The 14 stays with the player who won it, and pays, as they are now exactly on 0.
    expect(s.history[0]!.seats.map((x) => x.bonus)).toEqual([10, 0, 0]);
    expect(s.history[0]!.seats[1]).toMatchObject({ won: 2, total: 40 });
  });
  it('moves both tricks of a Hydra', () => {
    const { s } = run(
      cursedTable([
        [parrot(14), parrot(1)],
        [c('hydra'), parrot(9)],
        [parrot(3), c('ghostShip')],
      ]),
      ...[parrot(14), c('hydra'), parrot(3)],
      ...[parrot(1), parrot(9), c('ghostShip')],
    );
    expect(won(s)).toEqual([0, 3, 0]);
  });
  it('does nothing on the first trick, or when the same player won both', () => {
    let { s, events } = run(
      cursedTable([
        [parrot(14), parrot(13)],
        [c('ghostShip'), parrot(9)],
        [parrot(3), parrot(4)],
      ]),
      ...[parrot(14), c('ghostShip'), parrot(3)],
    );
    expect(won(s)).toEqual([1, 0, 0]);
    ({ s, events } = run(
      cursedTable([
        [parrot(14), parrot(13)],
        [parrot(2), c('ghostShip')],
        [parrot(3), parrot(4)],
      ]),
      ...[parrot(14), parrot(2), parrot(3)],
      ...[parrot(13), c('ghostShip'), parrot(4)],
    ));
    expect(won(s)).toEqual([2, 0, 0]);
    expect(of(events, 'trickStolen')).toEqual([]);
  });
  it('does nothing if nobody won this trick or the one before', () => {
    const before = run(
      cursedTable([
        [parrot(14), parrot(1)],
        [kraken(), parrot(9)],
        [parrot(3), c('ghostShip')],
      ]),
      ...[parrot(14), kraken(), parrot(3)],
      ...[c('ghostShip'), parrot(1), parrot(9)],
    );
    expect(won(before.s)).toEqual([0, 1, 0]);
    const now = run(
      cursedTable([
        [parrot(14), kraken()],
        [parrot(5), parrot(9)],
        [parrot(3), c('ghostShip')],
      ]),
      ...[parrot(14), parrot(5), parrot(3)],
      ...[kraken(), parrot(9), c('ghostShip')],
    );
    expect(won(now.s)).toEqual([1, 0, 0]);
    expect(trickOwner(now.s.tricks[0]!)).toBe(0);
  });
});

describe('The Maelstrom', () => {
  const hands = () => [
    [parrot(14), parrot(1), map(1)],
    [c('maelstrom'), chest(2), map(2)],
    [parrot(3), chest(3), map(3)],
  ];
  it('passes every hand to the left and leaves the bids', () => {
    const { s } = run(cursedTable(hands(), [1, 2, 3]), ...[parrot(14), c('maelstrom'), parrot(3)]);
    expect(s.hands).toEqual([
      [chest(3), map(3)],
      [parrot(1), map(1)],
      [chest(2), map(2)],
    ]);
    expect(s.bids).toEqual([1, 2, 3]);
    expect(s.phase).toMatchObject({ t: 'playing', turn: 0 });
    expect(viewFor(s, 0).hand).toEqual([chest(3), map(3)]);
  });
  it('tells each player only their own new hand', () => {
    const { events } = run(cursedTable(hands()), parrot(14), c('maelstrom'), parrot(3));
    expect(of(events, 'handReceived').map((e) => [e.to, e.seat, e.cards.length])).toEqual([
      [0, 0, 2],
      [1, 1, 2],
      [2, 2, 2],
    ]);
    const open = events.filter((e) => e.to === undefined);
    const secret = new Set([parrot(1), map(1), chest(2), map(2), chest(3), map(3)]);
    expect(open.flatMap((e) => ('cards' in e ? e.cards : []))).toEqual([]);
    expect(open.some((e) => e.e === 'cardPlayed' && secret.has(e.card))).toBe(false);
  });
  it('passes the hands before a pirate uses his ability', () => {
    const { s, events } = run(
      cursedTable(
        [
          [pirate('juanita'), parrot(1)],
          [c('maelstrom'), chest(2)],
          [parrot(3), chest(3)],
        ],
        [0, 0, 0],
        { pirateAbilities: true },
      ),
      ...[pirate('juanita'), c('maelstrom'), parrot(3)],
    );
    expect(s.phase).toMatchObject({ t: 'ability', ability: 'juanita', actor: 0 });
    const order = events.map((e) => e.e);
    expect(order.indexOf('handsPassed')).toBeLessThan(order.indexOf('undealtSeen'));
    expect(s.hands[0]).toEqual([chest(3)]);
  });
  it('does nothing on the final trick', () => {
    const { s, events } = run(
      cursedTable([[parrot(14)], [c('maelstrom')], [parrot(3)]]),
      ...[parrot(14), c('maelstrom'), parrot(3)],
    );
    expect(s.phase.t).toBe('roundEnd');
    expect(of(events, 'handsPassed')).toEqual([]);
  });
});

describe('Davy Jones’ Ledger', () => {
  it('passes each bid to the player on the right, and nothing else', () => {
    const base = cursedTable(
      [
        [parrot(14), parrot(1)],
        [c('ledger'), chest(2)],
        [parrot(3), chest(3)],
      ],
      [0, 1, 2],
    );
    const { s, events } = run(
      { ...base, wagers: [10, 0, 20], loads: ['cannonball', 'grapeshot', 'grapeshot'] },
      ...[parrot(14), c('ledger'), parrot(3)],
    );
    expect(s.bids).toEqual([1, 2, 0]);
    expect(s.wagers).toEqual([10, 0, 20]);
    expect(s.loads).toEqual(['cannonball', 'grapeshot', 'grapeshot']);
    expect(of(events, 'bidsPassed')).toEqual([{ e: 'bidsPassed', bids: [1, 2, 0] }]);
  });
  it('still applies on the final trick, before the scoring', () => {
    const { s } = run(
      cursedTable([[parrot(13)], [c('ledger')], [parrot(3)]], [0, 1, 0]),
      ...[parrot(13), c('ledger'), parrot(3)],
    );
    expect(s.history[0]!.seats.map((x) => [x.bid, x.won, x.total])).toEqual([
      [1, 1, 20],
      [0, 0, 10],
      [0, 0, 10],
    ]);
  });
  it('comes before Harry, who adjusts the bid now held', () => {
    let { s } = run(
      cursedTable(
        [
          [pirate('harry'), parrot(1)],
          [c('ledger'), chest(2)],
          [parrot(3), chest(3)],
        ],
        [0, 1, 0],
        { pirateAbilities: true },
      ),
      ...[pirate('harry'), c('ledger'), parrot(3)],
    );
    expect(s.phase).toMatchObject({ t: 'bidAdjust', actor: 0 });
    s = must(s, { t: 'ability', seat: 0, payload: { ability: 'harry', delta: 1 }, now: 0 }).state;
    expect(s.bids).toEqual([2, 0, 0]);
  });
  it('decides which bid a Message in a Bottle protects', () => {
    const { s } = run(
      cursedTable(
        [
          [c('bottle'), roger(9)],
          [parrot(5), parrot(6)],
          [c('ledger'), parrot(1)],
        ],
        [2, 2, 0],
      ),
      ...[c('bottle'), parrot(5), c('ledger')],
      ...[parrot(6), parrot(1), roger(9)],
    );
    expect(s.bids).toEqual([2, 0, 2]);
    expect(s.history[0]!.seats[0]).toMatchObject({ bid: 2, won: 1, total: 0, bottle: true });
  });
});

describe('several after-trick effects at once', () => {
  it('resolve in the order they were played, Kraken or not', () => {
    const table = () =>
      cursedTable([
        [c('ledger'), parrot(1)],
        [c('maelstrom'), parrot(2)],
        [kraken(), parrot(3)],
        [skullKing(), escape()],
      ]);
    const { events } = run(table(), c('ledger'), c('maelstrom'), kraken(), skullKing());
    const order = events.map((e) => e.e).filter((e) => e === 'bidsPassed' || e === 'handsPassed');
    expect(order).toEqual(['bidsPassed', 'handsPassed']);
  });
});
