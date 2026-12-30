import { describe, expect, it } from 'vitest';
import {
  buildDeck,
  CARDS,
  createGame,
  CURSED_CARDS,
  cursedCard,
  cursedSeas,
  cursedSeasOn,
  defaultConfig,
  destroyedPlay,
  isError,
  lootAlliances,
  scoreRound,
  trickBonuses,
  trickOutcome,
  type GameConfig,
  type PlayedCard,
  type ScoreOptions,
  type Trick,
} from '../src/index.ts';
import {
  chest,
  escape,
  find,
  map,
  mermaid,
  must,
  parrot,
  pirate,
  plays,
  roger,
  skullKing,
  tigress,
} from './helpers.ts';

const c = cursedCard;
const kraken = () => find((k) => k.kind === 'kraken');
const whale = () => find((k) => k.kind === 'whale');
const loot = (nth = 0) => find((k) => k.kind === 'loot', nth);

/** Who wins these cards, played in seat order from seat 0. */
const wins = (...cards: Parameters<typeof plays>) => trickOutcome(plays(...cards), 8).winner;
const done = (cards: PlayedCard[], winner = trickOutcome(cards, 8).winner): Trick => ({
  leader: 0,
  plays: cards,
  done: true,
  winner: winner === null ? null : (cards[winner] as PlayedCard).seat,
});
const bonus = (...cards: Parameters<typeof plays>) =>
  trickBonuses(done(plays(...cards)), 0).map((b) => [b.kind, b.points]);

describe('the Cursed Seas deck', () => {
  it('adds one copy of each card after the others, which keep their ids', () => {
    expect(CURSED_CARDS).toHaveLength(13);
    expect(CURSED_CARDS.map((k) => CARDS.get(c(k)))).toEqual(
      CURSED_CARDS.map((kind) => ({ kind })),
    );
    expect([c('lookout'), c('bottle')]).toEqual([75, 87]);
    expect(CARDS.get(74)).toEqual({ kind: 'whale' });
  });
  it('leaves seeded games exactly as they were while it is off', () => {
    // Recorded before the expansion existed: the base game, then every older card and ability.
    const recorded = [
      { scores: [-30, 40, -130, -190, -260], rngState: 4233402394, turnId: 296 },
      { scores: [-10, -230, -80, -240, -140], rngState: 690576862, turnId: 303 },
    ];
    recorded.forEach((expected, i) => {
      const config = defaultConfig(5);
      delete config.cursed; // as in a game saved back then
      if (i) config.cards = { tigress: true, loot: true, kraken: true, whale: true };
      config.pirateAbilities = i > 0;
      const seats = [0, 1, 2, 3, 4].map((n) => ({ id: `${n}`, name: `${n}` }));
      const g = createGame(config, seats, 'golden');
      if (isError(g)) throw new Error(g.message);
      let s = must(g, { t: 'start', now: 0 }).state;
      while (s.phase.t !== 'gameOver') {
        const bidder = s.bids.indexOf(null);
        s = must(
          s,
          s.phase.t === 'roundEnd'
            ? { t: 'advance', now: 0 }
            : s.phase.t === 'bidding'
              ? { t: 'bid', seat: bidder, n: s.round % 3, now: 0 }
              : { t: 'timeout', turnId: s.turnId, now: 0 },
        ).state;
      }
      expect(s).toMatchObject(expected);
    });
  });
  it('is off by default, card by card, and in configs that predate it', () => {
    const { cursed, ...old } = defaultConfig();
    expect(cursed).toEqual(cursedSeas(false));
    expect(cursedSeasOn(defaultConfig()) || cursedSeasOn(old as GameConfig)).toBe(false);
    expect(buildDeck(old)).toEqual(buildDeck(defaultConfig()));
    const one = buildDeck({ ...old, cursed: { hydra: true } });
    expect(one.filter((id) => id > 74)).toEqual([c('hydra')]);
  });
});

describe('cards that count as an Escape', () => {
  const kinds = CURSED_CARDS.filter((k) => k !== 'nethersea' && k !== 'shipsRat');
  it.each(kinds)('%s loses to a number, and wins as the first of only Escapes', (kind) => {
    expect(wins(c(kind), parrot(2), chest(9), parrot(1))).toBe(1);
    expect(wins(c(kind), escape(), loot())).toBe(0);
    expect(wins(escape(), c(kind), loot())).toBe(0);
  });
  it('leave the suit to the next card', () => {
    expect(wins(c('hydra'), chest(1), parrot(14))).toBe(1);
    expect(wins(c('shipsRat'), chest(1), parrot(14))).toBe(1);
  });
});

describe('The Ship’s Rat', () => {
  const rat = c('shipsRat');
  it('loses to everything else, Escapes included', () => {
    expect(wins(rat, parrot(1), chest(9))).toBe(1);
    expect(wins(rat, escape(), loot())).toBe(1);
    expect(wins(rat, pirate(), parrot(1))).toBe(1);
  });
  it('beats the Skull King for +40, whatever else he had captured', () => {
    expect(wins(skullKing(), rat, pirate())).toBe(1);
    expect(bonus(skullKing(), rat, pirate())).toEqual([['skullKingByRat', 40]]);
  });
  it('leaves the trick to a mermaid', () => {
    expect(wins(skullKing(), rat, mermaid())).toBe(2);
    expect(bonus(skullKing(), rat, mermaid())).toEqual([['skullKingByMermaid', 40]]);
  });
  it('is an Escape under the White Whale', () => {
    expect(wins(skullKing(), rat, whale(), parrot(3))).toBe(3);
    expect(trickOutcome(plays(skullKing(), rat, whale()), 3)).toEqual({
      winner: null,
      nextLeader: 2,
    });
  });
});

describe('Powder Keg', () => {
  const keg = c('powderKeg');
  const gone = (...cards: Parameters<typeof plays>) => destroyedPlay(plays(...cards));
  it('destroys the highest number and the next best card wins', () => {
    expect(wins(parrot(5), parrot(12), keg)).toBe(0);
    expect(wins(roger(9), parrot(4), keg)).toBe(1);
  });
  it('goes by face value, so a high card off suit goes before the winner', () => {
    expect(gone(parrot(5), chest(13), keg)).toBe(1);
    expect(wins(parrot(5), chest(13), keg)).toBe(0);
  });
  it('breaks ties by Jolly Roger, then the led suit, then the first card', () => {
    expect(gone(parrot(9), roger(9), chest(9), keg)).toBe(1);
    expect(gone(chest(2), map(9), chest(9), keg)).toBe(2);
    expect(gone(chest(2), map(9), parrot(9), keg)).toBe(1);
  });
  it('leaves the best number when it takes the only card of the led suit', () => {
    expect(wins(parrot(9), chest(3), map(5), keg)).toBe(2);
  });
  it('leaves the first Escape when no number is left', () => {
    expect(wins(keg, parrot(9), escape())).toBe(0);
    expect(wins(parrot(9), escape(), keg)).toBe(1);
  });
  it('never touches characters, and does nothing without a number', () => {
    expect(wins(parrot(9), pirate(), keg)).toBe(1);
    expect(gone(pirate(), escape(), keg)).toBeNull();
  });
  it('loses the destroyed 14 its bonus, and no other', () => {
    expect(bonus(parrot(14), parrot(2), keg)).toEqual([]);
    expect(bonus(parrot(14), chest(14), keg)).toEqual([['fourteen', 10]]);
    expect(bonus(parrot(14), roger(14), keg)).toEqual([['fourteen', 10]]);
  });
  it('works under the White Whale, which may be left with no number', () => {
    expect(wins(parrot(9), chest(8), whale(), keg)).toBe(1);
    expect(trickOutcome(plays(parrot(9), whale(), keg), 3)).toEqual({
      winner: null,
      nextLeader: 1,
    });
  });
});

describe('The Nethersea', () => {
  const sea = c('nethersea');
  it('never wins, not even among Escapes', () => {
    expect(wins(sea, escape(), parrot(3))).toBe(1);
    expect(wins(sea, skullKing(), pirate())).not.toBe(0);
  });
  it('puts low over high, off-suit over the led suit, any suit over Jolly Roger', () => {
    expect(wins(parrot(9), parrot(2), sea)).toBe(1);
    expect(wins(parrot(1), chest(14), sea)).toBe(1);
    expect(wins(parrot(14), roger(1), sea)).toBe(0);
    expect(wins(roger(1), parrot(14), sea)).toBe(1);
  });
  it('puts Escapes over numbers over characters', () => {
    expect(wins(parrot(1), escape(), sea)).toBe(1);
    expect(wins(parrot(1), loot(), sea)).toBe(1);
    expect(wins(skullKing(), pirate(), parrot(13), sea)).toBe(2);
    expect(wins(parrot(1), c('hydra'), sea)).toBe(1);
  });
  it('turns the circle of characters around', () => {
    expect(wins(skullKing(), pirate(), sea)).toBe(1);
    expect(wins(mermaid(), pirate(), sea)).toBe(0);
    expect(wins(mermaid(), skullKing(), sea)).toBe(1);
    expect(wins(mermaid(), skullKing(), pirate(), sea)).toBe(1);
    expect(wins([tigress(), 'pirate'], mermaid(), sea)).toBe(1);
  });
  it('gives ties to the last card played', () => {
    expect(wins(escape(), escape(1), sea)).toBe(1);
    expect(wins(pirate('rosie'), pirate('harry'), sea)).toBe(1);
    expect(wins(parrot(9), chest(3), map(3), sea)).toBe(2);
  });
  it('applies to the whole trick wherever it is played', () => {
    for (const at of [0, 1, 2]) {
      const cards = [parrot(9), parrot(2)];
      cards.splice(at, 0, sea);
      expect(plays(...cards)[wins(...cards) as number]?.card).toBe(parrot(2));
    }
  });
  it('lets the Rat beat everything, unless the Skull King is there to rule it out', () => {
    const rat = c('shipsRat');
    expect(wins(rat, escape(), sea)).toBe(0);
    expect(wins(rat, escape(), skullKing(), sea)).toBe(1);
    expect(wins(rat, skullKing(), sea)).toBe(1);
    expect(wins(rat, skullKing(), pirate(), sea)).toBe(2);
  });
  it('gives way to the Kraken, and turns the White Whale to the lowest number', () => {
    expect(trickOutcome(plays(kraken(), parrot(1), sea), 3)).toEqual({
      winner: null,
      nextLeader: 1,
    });
    expect(wins(parrot(9), chest(4), whale(), sea)).toBe(1);
    expect(wins(parrot(4), chest(4), whale(), sea)).toBe(1);
    expect(trickOutcome(plays(escape(), whale(), sea), 3).nextLeader).toBe(1);
  });
  it('still loses its highest number to the Powder Keg', () => {
    expect(wins(parrot(9), parrot(2), sea, c('powderKeg'))).toBe(3); // an Escape
    expect(destroyedPlay(plays(parrot(9), parrot(2), sea, c('powderKeg')))).toBe(0);
  });
  it('pays for 14s but not for captures', () => {
    expect(bonus(skullKing(), pirate(), sea)).toEqual([]);
    expect(bonus(mermaid(), skullKing(), sea)).toEqual([]);
    expect(bonus(parrot(14), roger(14), sea)).toEqual([
      ['fourteen', 10],
      ['fourteen', 20],
    ]);
  });
});

describe('Message in a Bottle', () => {
  const bottle = c('bottle');
  /** Seat 0 plays the bottle in a trick seat 1 wins, then wins `won` more. */
  const tricks = (won: number, size = 5): Trick[] =>
    Array.from({ length: size }, (_, i) =>
      i === 0
        ? done(plays(bottle, parrot(5), parrot(2)))
        : done(plays(parrot(9), parrot(1 + i), escape()), i <= won ? 0 : 1),
    );
  const mine = (bid: number, won: number, opts: ScoreOptions = {}) =>
    scoreRound(0, 5, [bid, 0, 0], tricks(won), opts).seats[0]!;

  it('forgives a classic miss by one, either way, and nothing more', () => {
    expect(mine(3, 2)).toMatchObject({ base: 0, total: 0, bottle: true });
    expect(mine(1, 2)).toMatchObject({ base: 0, total: 0, bottle: true });
    expect(mine(0, 1)).toMatchObject({ base: 0, total: 0, bottle: true });
    expect(mine(4, 2)).toMatchObject({ base: -20 });
    expect(mine(0, 2)).toMatchObject({ base: -50 });
    expect(mine(2, 2)).toMatchObject({ base: 40 });
    expect(mine(4, 2).bottle ?? mine(2, 2).bottle).toBeUndefined();
  });
  it('protects only the player who played it', () => {
    const seats = scoreRound(0, 5, [1, 4, 1], tricks(1), {}).seats;
    expect(seats[2]).toMatchObject({ won: 0, base: -10 });
  });
  it('counts a Cannonball off by one as Grapeshot, half bonuses and all', () => {
    const rascal = { scoring: 'rascal' as const, wagers: [0, 0, 0] };
    const loads = (load: 'cannonball' | 'grapeshot') => ({ ...rascal, loads: [load, load, load] });
    expect(mine(3, 2, loads('cannonball'))).toMatchObject({ base: 25, bottle: true });
    expect(mine(3, 2, loads('grapeshot'))).toEqual(expect.not.objectContaining({ bottle: true }));
    expect(mine(3, 2, loads('grapeshot'))).toMatchObject({ base: 25 });
    expect(mine(4, 2, loads('cannonball'))).toMatchObject({ base: 0 });
    expect(mine(2, 2, loads('cannonball'))).toMatchObject({ base: 75 });
    const round = [done(plays(parrot(14), parrot(1), bottle), 0)];
    round[0] = {
      ...(round[0] as Trick),
      plays: [...plays(bottle, parrot(1), parrot(14))],
      winner: 0,
    };
    expect(scoreRound(0, 1, [0, 1, 0], round, loads('cannonball')).seats[0]).toMatchObject({
      base: 5,
      bonus: 5,
    });
  });
  it('hands a wager back on a miss by one', () => {
    expect(mine(3, 2, { wagers: [20, 0, 0] })).toMatchObject({ wager: 0, total: 0 });
    expect(mine(4, 2, { wagers: [20, 0, 0] })).toMatchObject({ wager: -20 });
    expect(mine(2, 2, { wagers: [20, 0, 0] })).toMatchObject({ wager: 20 });
    // Without Cannonballs a wager is all there is to protect.
    expect(mine(3, 2, { scoring: 'rascal', wagers: [10, 0, 0] })).toMatchObject({
      base: 25,
      wager: 0,
      bottle: true,
    });
  });
  it('is still a miss for classic bonuses and Loot alliances', () => {
    const round = [
      done(plays(parrot(14), parrot(1), bottle)),
      done(plays(parrot(9), loot(), parrot(2))),
    ];
    const own = round.map((t) => ({
      ...t,
      plays: t.plays.map((p) => ({ ...p, seat: [2, 1, 0][p.seat] as number })),
      winner: 2,
    }));
    const r = scoreRound(0, 2, [0, 0, 1], own);
    expect(r.seats[2]).toMatchObject({ won: 2, bonus: 0 });
    const bottled = scoreRound(
      0,
      2,
      [0, 0, 1],
      [{ ...(own[0] as Trick), plays: plays(escape(), parrot(1), bottle) }, own[1] as Trick],
    );
    expect(bottled.seats[2]).toMatchObject({ base: 0, bonus: 0, bottle: true });
    expect(bottled.seats[1]).toMatchObject({ bonus: 0 });
    expect(lootAlliances(own[1] as Trick)).toHaveLength(1);
  });
});
