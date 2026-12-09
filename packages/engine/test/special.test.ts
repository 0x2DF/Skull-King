import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  cardKind,
  checkInvariants,
  createGame,
  defaultConfig,
  HAND_SIZE_PRESETS,
  isError,
  legalPlays,
  legalPlaysFor,
  reduce,
  scoreRound,
  trickOutcome,
  validateConfig,
  viewFor,
  type Action,
  type CardId,
  type GameConfig,
  type GameState,
  type Trick,
} from '../src/index.ts';
import {
  chest,
  escape,
  find,
  mermaid,
  parrot,
  pirate,
  plays,
  roger,
  skullKing,
  tigress,
} from './helpers.ts';

const kraken = () => find((k) => k.kind === 'kraken');
const whale = () => find((k) => k.kind === 'whale');
const loot = (nth = 0) => find((k) => k.kind === 'loot', nth);

function must(state: GameState, action: Action): { state: GameState; events: unknown[] } {
  const r = reduce(state, action);
  if ('error' in r) throw new Error(`${action.t}: ${r.error.code} ${r.error.message}`);
  return r;
}
const errOf = (state: GameState, action: Action) => {
  const r = reduce(state, action);
  return 'error' in r ? r.error.code : null;
};

const ALL: Partial<GameConfig> = {
  cards: { tigress: true, loot: true, kraken: true, whale: true },
  pirateAbilities: true,
};

interface Setup {
  hands: CardId[][];
  bids?: number[];
  undealt?: CardId[];
  config?: Partial<GameConfig>;
}

/** A one-round game with fixed hands; seat 0 leads. Bids are placed unless omitted. */
function setup({ hands, bids, undealt = [], config = {} }: Setup): GameState {
  const n = hands.length;
  const cfg = { ...defaultConfig(n), ...ALL, handSizes: [hands[0]!.length], ...config };
  const seats = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
  const g = createGame(cfg, seats, 'x');
  if (isError(g)) throw new Error(g.message);
  let s = must(g, { t: 'start', now: 0 }).state;
  s = { ...s, dealer: n - 1, hands: hands.map((h) => [...h]), undealt };
  if (bids) {
    for (let i = 0; i < n; i++) s = must(s, { t: 'bid', seat: i, n: bids[i]!, now: 0 }).state;
  }
  return s;
}
const play = (s: GameState, seat: number, card: CardId, as?: 'pirate' | 'escape') =>
  must(s, { t: 'play', seat, card, ...(as && { as }), now: 0 }).state;
const ability = (
  s: GameState,
  seat: number,
  payload: Extract<Action, { t: 'ability' }>['payload'],
) => ({ t: 'ability', seat, payload, now: 0 }) as Action;
const low = (...n: number[]) => n.map((v) => parrot(v));

describe('Kraken and White Whale', () => {
  it('Kraken: nobody wins, the player left of the Kraken leads', () => {
    const o = trickOutcome(plays(parrot(5), kraken(), skullKing(), parrot(9)), 4);
    expect(o).toEqual({ winner: null, nextLeader: 2 });
  });
  it('Kraken played last wraps around to seat 0', () => {
    expect(trickOutcome(plays(parrot(5), parrot(6), parrot(7), kraken()), 4).nextLeader).toBe(0);
  });
  it('Whale: highest number wins regardless of suit, trump included', () => {
    expect(trickOutcome(plays(roger(13), parrot(14), pirate(), whale()), 4).winner).toBe(1);
  });
  it('Whale: a tie goes to the first played', () => {
    expect(trickOutcome(plays(parrot(9), chest(9), whale()), 3).winner).toBe(0);
  });
  it('Whale: special cards become escapes, so a pirate never wins', () => {
    expect(trickOutcome(plays(pirate(), skullKing(), chest(2), whale()), 4).winner).toBe(2);
  });
  it('Whale with only special cards: discarded, the Whale player leads next', () => {
    const o = trickOutcome(plays(pirate(), whale(), escape(), skullKing()), 4);
    expect(o).toEqual({ winner: null, nextLeader: 1 });
  });
  it('Kraken then Whale: the Whale wins and the Kraken becomes an escape', () => {
    expect(trickOutcome(plays(kraken(), parrot(3), whale(), parrot(4)), 4).winner).toBe(3);
  });
  it('Whale then Kraken: the Kraken wins', () => {
    const o = trickOutcome(plays(whale(), parrot(3), kraken(), parrot(4)), 4);
    expect(o).toEqual({ winner: null, nextLeader: 3 });
  });
  it('a Tigress played as a pirate is an escape under the Whale', () => {
    expect(trickOutcome(plays([tigress(), 'pirate'], whale(), parrot(2)), 3).winner).toBe(2);
  });
  it('a Kraken trick awards no bonuses', () => {
    const t: Trick = {
      leader: 0,
      plays: plays(parrot(14), kraken(), skullKing(), pirate()),
      done: true,
      winner: null,
    };
    const r = scoreRound(0, 1, [0, 0, 0, 0], [t]);
    expect(r.seats.every((s) => s.won === 0 && s.bonus === 0)).toBe(true);
  });
});

describe('legalPlays with the full card set', () => {
  it('beasts, Loot and the Tigress can always be played', () => {
    const hand = [parrot(2), chest(3), kraken(), whale(), loot(), tigress()];
    expect(legalPlaysFor(hand, plays(chest(5)))).toEqual(hand.slice(1));
    expect(legalPlaysFor([parrot(2), chest(3)], plays(chest(5)))).toEqual([chest(3)]);
  });
  it('a Kraken or Whale lead sets no suit', () => {
    expect(legalPlaysFor([parrot(2), chest(3)], plays(kraken()))).toHaveLength(2);
    expect(legalPlaysFor([parrot(2), chest(3)], plays(whale()))).toHaveLength(2);
  });
  it('Loot and a Tigress escape pass the lead suit on to the next number', () => {
    const hand = [parrot(2), chest(3), roger(4)];
    expect(legalPlaysFor(hand, plays(loot(), [tigress(), 'escape']))).toHaveLength(3);
    expect(legalPlaysFor(hand, plays(loot(), [tigress(), 'escape'], roger(9)))).toEqual([roger(4)]);
  });
  it('a Tigress played as a pirate leaves no suit', () => {
    expect(legalPlaysFor([parrot(2), chest(3)], plays([tigress(), 'pirate']))).toHaveLength(2);
  });
});

describe('Tigress', () => {
  it('requires a declaration and stores it on the trick, never on the card', () => {
    let s = setup({ hands: [[tigress()], [parrot(1)], [parrot(2)]], bids: [0, 0, 0] });
    expect(errOf(s, { t: 'play', seat: 0, card: tigress(), now: 0 })).toBe('tigressChoiceRequired');
    s = play(s, 0, tigress(), 'pirate');
    expect(s.tricks[0]!.plays[0]).toEqual({ seat: 0, card: tigress(), as: 'pirate' });
    expect(cardKind(tigress())).toEqual({ kind: 'tigress' });
  });
  it('as a pirate she beats a Mermaid and earns the +20 capture bonus', () => {
    let s = setup({ hands: [[tigress()], [mermaid()], [parrot(2)]], bids: [1, 0, 0] });
    s = play(play(play(s, 0, tigress(), 'pirate'), 1, mermaid()), 2, parrot(2));
    const r = s.history[0]!.seats[0]!;
    expect(r.bonuses.map((b) => b.kind)).toEqual(['mermaidByPirate']);
    expect(r.total).toBe(20 + 20);
  });
  it('as an escape she loses to everything', () => {
    let s = setup({ hands: [[tigress()], [parrot(1)], [parrot(2)]], bids: [0, 1, 0] });
    s = play(play(play(s, 0, tigress(), 'escape'), 1, parrot(1)), 2, parrot(2));
    expect(s.tricks[0]!.winner).toBe(2);
  });
});

describe('Loot alliances', () => {
  const trick = (cards: CardId[], winner: number | null): Trick => ({
    leader: 0,
    plays: plays(...cards),
    done: true,
    winner,
  });
  const score = (tricks: Trick[], bids: number[]) =>
    scoreRound(0, tricks.length, bids, tricks).seats;

  it('gives each ally +20 when both make their bid', () => {
    const s = score([trick([loot(), parrot(9), escape()], 1)], [0, 1, 0]);
    expect(s[0]!.bonuses).toEqual([{ kind: 'loot', points: 20, trick: 0 }]);
    expect(s[1]!.bonuses).toEqual([{ kind: 'loot', points: 20, trick: 0 }]);
    expect(s[0]!.total).toBe(10 + 20);
    expect(s[1]!.total).toBe(20 + 20);
  });
  it('gives nothing when the Loot player wins their own trick', () => {
    const s = score([trick([loot(), escape(), escape(1)], 0)], [1, 0, 0]);
    expect(s.every((x) => x.bonus === 0)).toBe(true);
  });
  it('gives nothing when either ally misses the bid', () => {
    const t = trick([loot(), parrot(9), escape()], 1);
    expect(score([t], [0, 0, 0])[1]!.bonus).toBe(0);
    expect(score([t], [1, 1, 0])[0]!.bonus).toBe(0);
  });
  it('allies the winner with each Loot player when two Loot cards are played', () => {
    const s = score([trick([loot(0), loot(1), parrot(9)], 2)], [0, 0, 1]);
    expect(s[2]!.bonus).toBe(40);
    expect(s[0]!.bonus).toBe(20);
    expect(s[1]!.bonus).toBe(20);
  });
  it('still applies when a pirate, Skull King or Mermaid wins the Loot trick', () => {
    for (const c of [pirate(), skullKing(), mermaid()]) {
      const s = score([trick([loot(), c, parrot(2)], 1)], [0, 1, 0]);
      expect(s[0]!.bonuses.some((b) => b.kind === 'loot')).toBe(true);
    }
  });
  it('is cancelled by the Kraken', () => {
    const s = score([trick([loot(), kraken(), parrot(2)], null)], [0, 0, 0]);
    expect(s.every((x) => x.bonus === 0)).toBe(true);
  });
  it('is cancelled when a Whale trick has no numbered card', () => {
    const s = score([trick([loot(), whale(), escape()], null)], [0, 0, 0]);
    expect(s.every((x) => x.bonus === 0)).toBe(true);
  });
  it('applies to Loot played in the last trick of the round', () => {
    let s = setup({ hands: [[loot()], [parrot(9)], [parrot(1)]], bids: [0, 1, 0] });
    s = play(play(play(s, 0, loot()), 1, parrot(9)), 2, parrot(1));
    expect(s.history[0]!.seats[0]!.bonus).toBe(20);
    expect(s.history[0]!.seats[1]!.bonus).toBe(20);
  });
});

describe('Rascal scoring', () => {
  const t = (winner: number): Trick => ({
    leader: 0,
    plays: plays(parrot(2), parrot(1)),
    done: true,
    winner,
  });
  const rascal = (bids: number[], tricks: Trick[], loads?: ('cannonball' | 'grapeshot')[]) =>
    scoreRound(0, 3, bids, tricks, { scoring: 'rascal', ...(loads && { loads }) }).seats;
  const three = [t(0), t(0), t(1)]; // seat 0 wins 2, seat 1 wins 1, seat 2 wins 0

  it('pays 10 per card dealt on a direct hit', () => {
    expect(rascal([2, 1, 0], three).map((s) => s.base)).toEqual([30, 30, 30]);
  });
  it('pays half on a glancing blow and nothing beyond', () => {
    expect(rascal([3, 3, 2], three).map((s) => s.base)).toEqual([15, 0, 0]);
  });
  it('scales bonuses: all on a hit, half on a glancing blow, none on a miss', () => {
    const big: Trick = { leader: 0, plays: plays(parrot(14), parrot(1)), done: true, winner: 0 };
    const mk = (bid: number) =>
      scoreRound(0, 1, [bid, 0], [big], { scoring: 'rascal' }).seats[0]!.bonus;
    expect(mk(1)).toBe(10);
    expect(mk(0)).toBe(5);
    expect(mk(3)).toBe(0);
  });
  it('Cannonball: 15 per card dealt if exact, otherwise nothing', () => {
    const exact = rascal([2, 0, 0], three, ['cannonball', 'grapeshot', 'grapeshot']);
    expect(exact[0]!.base).toBe(45);
    const off = rascal([3, 0, 0], three, ['cannonball', 'grapeshot', 'grapeshot']);
    expect(off[0]!.base).toBe(0);
  });
  it('Cannonball gives no bonus on a glancing blow', () => {
    const big: Trick = { leader: 0, plays: plays(parrot(14), parrot(1)), done: true, winner: 0 };
    const s = scoreRound(0, 1, [0, 0], [big], {
      scoring: 'rascal',
      loads: ['cannonball', 'grapeshot'],
    });
    expect(s.seats[0]).toMatchObject({ base: 0, bonus: 0 });
  });
});

describe('pirate abilities', () => {
  /** Seat 0 wins trick 1 with `card`; seats 1 and 2 play low parrots. */
  const winWith = (card: CardId, extra: Partial<Setup> = {}, bid = 1) => {
    const s = setup({
      hands: [[card, parrot(1)], low(2, 3), low(4, 5)],
      bids: [bid, 0, 0],
      ...extra,
    });
    return play(play(play(s, 0, card), 1, parrot(2)), 2, parrot(4));
  };

  it('Rosie lets the winner pick the next leader', () => {
    let s = winWith(pirate('rosie'));
    expect(s.phase).toMatchObject({ t: 'ability', ability: 'rosie', actor: 0 });
    expect(errOf(s, ability(s, 1, { ability: 'rosie', leader: 1 }))).toBe('notYourTurn');
    expect(errOf(s, ability(s, 0, { ability: 'juanita' }))).toBe('invalidAbility');
    s = must(s, ability(s, 0, { ability: 'rosie', leader: 2 })).state;
    expect(s.phase).toMatchObject({ t: 'playing', turn: 2 });
    expect(s.tricks[1]!.leader).toBe(2);
  });
  it('Rosie may pick herself; a timeout leaves the normal leader', () => {
    const s = winWith(pirate('rosie'));
    const out = must(s, { t: 'timeout', turnId: s.turnId, now: 0 }).state;
    expect(out.phase).toMatchObject({ t: 'playing', turn: 0 });
    const self = must(s, ability(s, 0, { ability: 'rosie', leader: 0 })).state;
    expect(self.phase).toMatchObject({ t: 'playing', turn: 0 });
  });
  it('opens nothing on the final trick of the round', () => {
    let s = setup({ hands: [[pirate('rosie')], [parrot(1)], [parrot(2)]], bids: [1, 0, 0] });
    s = play(play(play(s, 0, pirate('rosie')), 1, parrot(1)), 2, parrot(2));
    expect(s.phase.t).toBe('roundEnd');
  });
  it('opens nothing when the pirate does not win', () => {
    let s = setup({
      hands: [[pirate('rosie'), parrot(1)], [skullKing(), parrot(3)], low(4, 5)],
      bids: [0, 1, 0],
    });
    s = play(play(play(s, 0, pirate('rosie')), 1, skullKing()), 2, parrot(4));
    expect(s.phase).toMatchObject({ t: 'playing', turn: 1 });
  });
  it('opens nothing when the ability toggle is off', () => {
    const s = winWith(pirate('rosie'), { config: { pirateAbilities: false } });
    expect(s.phase).toMatchObject({ t: 'playing', turn: 0 });
  });
  it('a Tigress played as a pirate has no ability', () => {
    let s = setup({ hands: [[tigress(), parrot(1)], low(2, 3), low(4, 5)], bids: [1, 0, 0] });
    s = play(play(play(s, 0, tigress(), 'pirate'), 1, parrot(2)), 2, parrot(4));
    expect(s.phase).toMatchObject({ t: 'playing', turn: 0 });
  });
  it('Bendt draws two once, then discards two; the hand size is restored', () => {
    const undealt = [parrot(9), parrot(10), chest(9), chest(10)];
    let s = winWith(pirate('bendt'), { undealt });
    expect(s.phase).toMatchObject({ t: 'ability', ability: 'bendt', actor: 0 });
    expect(s.hands[0]).toHaveLength(3);
    expect(s.drawn).toHaveLength(2);
    expect(s.undealt).toHaveLength(2);
    expect(viewFor(s, 0).drawn).toEqual(s.drawn);
    expect(viewFor(s, 1).drawn).toEqual([]);
    const dup = ability(s, 0, { ability: 'bendt', discard: [parrot(1), parrot(1)] });
    expect(errOf(s, dup)).toBe('cardNotInHand');
    const foreign = ability(s, 0, { ability: 'bendt', discard: [parrot(2), parrot(1)] });
    expect(errOf(s, foreign)).toBe('cardNotInHand');
    s = must(s, ability(s, 0, { ability: 'bendt', discard: [parrot(1), s.drawn[0]!] })).state;
    expect(s.hands[0]).toHaveLength(1); // one trick left, so one card
    expect(s.undealt).toHaveLength(4);
    expect(s.drawn).toEqual([]);
    expect(s.phase).toMatchObject({ t: 'playing', turn: 0 });
  });
  it('Bendt timeout discards the two drawn cards', () => {
    const s = winWith(pirate('bendt'), { undealt: [parrot(9), parrot(10), chest(9)] });
    const drawn = s.drawn;
    const out = must(s, { t: 'timeout', turnId: s.turnId, now: 0 }).state;
    expect(out.hands[0]).toEqual([parrot(1)]);
    expect(out.undealt).toEqual(expect.arrayContaining(drawn));
    expect(out.undealt).toHaveLength(3);
  });
  it('Bendt does nothing when fewer than two cards are undealt', () => {
    const s = winWith(pirate('bendt'), { undealt: [parrot(9)] });
    expect(s.phase.t).toBe('playing');
  });
  it('Rascal opens a wager that wins or loses points on the bid', () => {
    const run = (bid: number, amount: 0 | 10 | 20) => {
      let s = winWith(pirate('rascal'), {}, bid);
      expect(s.phase).toMatchObject({ t: 'wager', actor: 0 });
      expect(errOf(s, { t: 'wager', seat: 0, amount: 15 as never, now: 0 })).toBe('invalidAbility');
      expect(errOf(s, { t: 'wager', seat: 1, amount, now: 0 })).toBe('notYourTurn');
      s = must(s, { t: 'wager', seat: 0, amount, now: 0 }).state;
      s = play(play(play(s, 0, parrot(1)), 1, parrot(3)), 2, parrot(5));
      return s.history[0]!.seats[0]!;
    };
    expect(run(1, 20)).toMatchObject({ won: 1, base: 20, wager: 20, total: 40 });
    expect(run(2, 10)).toMatchObject({ wager: -10 });
    expect(run(1, 0).wager).toBe(0);
  });
  it('Rascal times out to a wager of 0', () => {
    let s = winWith(pirate('rascal'));
    s = must(s, { t: 'timeout', turnId: s.turnId, now: 0 }).state;
    expect(s.wagers[0]).toBe(0);
    expect(s.phase.t).toBe('playing');
  });
  it('Harry changes the bid immediately by one, within 0 and the hand size', () => {
    const s = winWith(pirate('harry'));
    expect(s.phase).toMatchObject({ t: 'bidAdjust', actor: 0 });
    const up = must(s, ability(s, 0, { ability: 'harry', delta: 1 }));
    expect(up.state.bids[0]).toBe(2);
    expect(viewFor(up.state, 1).bids[0]).toBe(2);
    expect(up.events).toContainEqual({ e: 'bidAdjusted', seat: 0, bid: 2 });
    const down = must(s, ability(s, 0, { ability: 'harry', delta: -1 }));
    expect(down.state.bids[0]).toBe(0);
    expect(errOf(down.state, ability(s, 0, { ability: 'harry', delta: 0 }))).toBe('wrongPhase');
  });
  it('Harry cannot push the bid out of range; a timeout keeps it', () => {
    const s = winWith(pirate('harry'), {}, 0);
    expect(errOf(s, ability(s, 0, { ability: 'harry', delta: -1 }))).toBe('invalidBid');
    const out = must(s, { t: 'timeout', turnId: s.turnId, now: 0 }).state;
    expect(out.bids[0]).toBe(0);
    expect(out.phase.t).toBe('playing');
  });
  it('Juanita shows the undealt cards to her alone', () => {
    const undealt = [parrot(9), chest(9)];
    let s = winWith(pirate('juanita'), { undealt });
    expect(s.phase).toMatchObject({ t: 'ability', ability: 'juanita', actor: 0 });
    expect(viewFor(s, 0).peek).toEqual(undealt);
    expect(viewFor(s, 1).peek).toBeNull();
    expect(viewFor(s, 'spectator').peek).toBeNull();
    s = must(s, ability(s, 0, { ability: 'juanita' })).state;
    expect(s.phase.t).toBe('playing');
    expect(viewFor(s, 0).peek).toBeNull();
  });
  it('abilities have a deadline and a stale timeout is ignored', () => {
    const s = winWith(pirate('rosie'));
    expect(s.phase).toMatchObject({ deadline: s.config.timeouts.abilityMs });
    const same = must(s, { t: 'timeout', turnId: s.turnId - 1, now: 0 }).state;
    expect(same.phase.t).toBe('ability');
  });
});

describe('Cannonball / Grapeshot phase', () => {
  const cfg: Partial<GameConfig> = { scoring: 'rascal', cannon: true };
  const bidding = () => setup({ hands: [[parrot(1)], [parrot(2)], [parrot(3)]], config: cfg });
  const bidsIn = (s: GameState, bids = [0, 0, 0]) =>
    bids.reduce((acc, n, i) => must(acc, { t: 'bid', seat: i, n, now: 0 }).state, s);

  it('opens right after bidding and waits for everyone', () => {
    let s = bidsIn(bidding());
    expect(s.phase.t).toBe('cannon');
    s = must(s, { t: 'cannon', seat: 0, load: 'cannonball', now: 0 }).state;
    expect(errOf(s, { t: 'cannon', seat: 0, load: 'grapeshot', now: 0 })).toBe('alreadyChosen');
    expect(viewFor(s, 0).loads).toEqual([null, null, null]);
    expect(viewFor(s, 0).hasLoaded).toEqual([true, false, false]);
    expect(viewFor(s, 1).loads).toEqual([null, null, null]);
    s = must(s, { t: 'cannon', seat: 1, load: 'grapeshot', now: 0 }).state;
    const done = must(s, { t: 'cannon', seat: 2, load: 'cannonball', now: 0 });
    expect(done.state.phase.t).toBe('playing');
    const loads = ['cannonball', 'grapeshot', 'cannonball'];
    expect(done.events).toContainEqual({ e: 'loadsRevealed', loads });
    expect(viewFor(done.state, 1).loads).toEqual(loads);
  });
  it('defaults the missing loads to Grapeshot on timeout', () => {
    let s = bidsIn(bidding());
    s = must(s, { t: 'cannon', seat: 1, load: 'cannonball', now: 0 }).state;
    s = must(s, { t: 'timeout', turnId: s.turnId, now: 0 }).state;
    expect(s.loads).toEqual(['grapeshot', 'cannonball', 'grapeshot']);
    expect(s.phase.t).toBe('playing');
  });
  it('is skipped without the cannon option', () => {
    const s = setup({
      hands: [[parrot(1)], [parrot(2)], [parrot(3)]],
      bids: [0, 0, 0],
      config: { scoring: 'rascal' },
    });
    expect(s.phase.t).toBe('playing');
  });
  it('the chosen load scores the round', () => {
    let s = { ...bidding(), hands: [[parrot(3)], [parrot(2)], [parrot(1)]] };
    s = bidsIn(s, [1, 0, 0]);
    for (const i of [0, 1, 2]) {
      const load = i === 0 ? 'cannonball' : 'grapeshot';
      s = must(s, { t: 'cannon', seat: i, load, now: 0 }).state;
    }
    s = play(play(play(s, 0, parrot(3)), 1, parrot(2)), 2, parrot(1));
    expect(s.history[0]!.seats[0]).toMatchObject({ base: 15, total: 15 });
    expect(s.history[0]!.seats[1]).toMatchObject({ base: 10 });
  });
});

describe('Kraken and Whale in a full round', () => {
  it('the next trick is led by the player left of the Kraken', () => {
    let s = setup({
      hands: [
        [parrot(1), parrot(2)],
        [kraken(), parrot(3)],
        [parrot(4), parrot(5)],
      ],
      bids: [0, 0, 0],
    });
    s = play(play(play(s, 0, parrot(1)), 1, kraken()), 2, parrot(4));
    expect(s.tricks[0]).toMatchObject({ done: true, winner: null });
    expect(s.phase).toMatchObject({ t: 'playing', turn: 2 });
  });
  it('a Kraken last trick ends the round with no winner', () => {
    let s = setup({ hands: [[parrot(1)], [kraken()], [parrot(4)]], bids: [0, 0, 1] });
    s = play(play(play(s, 0, parrot(1)), 1, kraken()), 2, parrot(4));
    expect(s.phase.t).toBe('roundEnd');
    expect(s.history[0]!.seats.map((x) => x.won)).toEqual([0, 0, 0]);
  });
  it('an all-special Whale trick is discarded and the Whale player leads', () => {
    let s = setup({
      hands: [
        [escape(), parrot(1)],
        [parrot(2), pirate()],
        [whale(), parrot(3)],
      ],
      bids: [0, 0, 0],
    });
    s = play(play(play(s, 0, escape()), 1, pirate()), 2, whale());
    expect(s.tricks[0]!.winner).toBeNull();
    expect(s.phase).toMatchObject({ t: 'playing', turn: 2 });
  });
});

describe('hand-size presets', () => {
  it('match the rulebook', () => {
    expect(HAND_SIZE_PRESETS.evenKeeled).toEqual([2, 2, 4, 4, 6, 6, 8, 8, 10, 10]);
    expect(HAND_SIZE_PRESETS.skipToTheBrawl).toEqual([6, 7, 8, 9, 10]);
    expect(HAND_SIZE_PRESETS.swiftNSaltySkirmish).toEqual([5, 5, 5, 5, 5]);
    expect(HAND_SIZE_PRESETS.broadsideBarrage).toHaveLength(10);
    expect(HAND_SIZE_PRESETS.whirlpool).toEqual([9, 9, 7, 7, 5, 5, 3, 3, 1, 1]);
    expect(HAND_SIZE_PRESETS.pastYourBedtime).toEqual([1]);
  });
  it('are rejected when the hand does not fit the deck', () => {
    const c = { ...defaultConfig(8), handSizes: [...HAND_SIZE_PRESETS.broadsideBarrage] };
    expect(validateConfig(c, 8)?.code).toBe('invalidConfig');
    expect(validateConfig({ ...c, ...ALL }, 7)).toBeNull();
  });
});

/** Tiny deterministic chooser so a failing property reproduces from its seed. */
function chooser(seed: number) {
  let x = seed >>> 0 || 1;
  return (n: number) => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x % n;
  };
}

function randomAction(s: GameState, pick: (n: number) => number): Action {
  const p = s.phase;
  const now = 0;
  switch (p.t) {
    case 'bidding': {
      const seat = s.bids.findIndex((b) => b === null);
      return { t: 'bid', seat, n: pick((s.config.handSizes[s.round] as number) + 1), now };
    }
    case 'cannon': {
      const seat = s.loaded.findIndex((l) => !l);
      return { t: 'cannon', seat, load: pick(2) ? 'cannonball' : 'grapeshot', now };
    }
    case 'playing': {
      const legal = legalPlays(s, p.turn);
      const card = legal[pick(legal.length)] as CardId;
      return cardKind(card).kind === 'tigress'
        ? { t: 'play', seat: p.turn, card, as: pick(2) ? 'pirate' : 'escape', now }
        : { t: 'play', seat: p.turn, card, now };
    }
    case 'wager':
      return { t: 'wager', seat: p.actor, amount: ([0, 10, 20] as const)[pick(3)]!, now };
    case 'bidAdjust': {
      const bid = s.bids[p.actor] as number;
      const max = s.config.handSizes[s.round] as number;
      const options = ([-1, 0, 1] as const).filter((d) => bid + d >= 0 && bid + d <= max);
      const delta = options[pick(options.length)] as -1 | 0 | 1;
      return { t: 'ability', seat: p.actor, payload: { ability: 'harry', delta }, now };
    }
    case 'ability': {
      if (p.ability === 'rosie') {
        const leader = pick(s.seats.length);
        return { t: 'ability', seat: p.actor, payload: { ability: 'rosie', leader }, now };
      }
      if (p.ability === 'juanita') {
        return { t: 'ability', seat: p.actor, payload: { ability: 'juanita' }, now };
      }
      const hand = s.hands[p.actor] as CardId[];
      const a = pick(hand.length);
      const rest = hand.filter((_, i) => i !== a);
      const b = rest[pick(rest.length)] as CardId;
      const discard: [CardId, CardId] = [hand[a] as CardId, b];
      return { t: 'ability', seat: p.actor, payload: { ability: 'bendt', discard }, now };
    }
    default:
      return { t: 'advance', now };
  }
}

describe('property: random games with every card and rule', () => {
  it('keeps every invariant, plays to the end and never leaks the rng', () => {
    const schedules = [...Object.values(HAND_SIZE_PRESETS).map((h) => [...h]), undefined];
    fc.assert(
      fc.property(
        fc.constantFrom(3, 4, 5, 6, 7, 8),
        fc.integer({ min: 1, max: 2 ** 31 }),
        fc.boolean(),
        fc.constantFrom(...schedules),
        (players, seed, rascal, schedule) => {
          const cfg: GameConfig = {
            ...defaultConfig(players),
            ...ALL,
            scoring: rascal ? 'rascal' : 'classic',
            cannon: rascal,
            ...(schedule ? { handSizes: schedule } : {}),
          } as GameConfig;
          const seats = Array.from({ length: players }, (_, i) => ({ id: `${i}`, name: `${i}` }));
          const g = createGame(cfg, seats, `s${seed}`);
          if (isError(g)) return true; // the schedule does not fit this table
          let s = must(g, { t: 'start', now: 0 }).state;
          const pick = chooser(seed);
          for (let i = 0; i < 6000 && s.phase.t !== 'gameOver'; i++) {
            s = must(s, randomAction(s, pick)).state;
            if (checkInvariants(s).length) return false;
            if (s.phase.t === 'playing' && legalPlays(s, s.phase.turn).length === 0) return false;
            for (const v of [...s.seats.keys(), 'spectator' as const]) {
              const j = JSON.stringify(viewFor(s, v));
              if (j.includes('rngState') || j.includes('"seed"')) return false;
            }
          }
          return s.phase.t === 'gameOver';
        },
      ),
      { numRuns: 60 },
    );
  });
});
