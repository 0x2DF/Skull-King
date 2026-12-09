import {
  BOT_KINDS,
  createBot,
  seededRng,
  toAction,
  type Bot,
  type BotKind,
} from '@skull-king/bots';
import {
  cardKind,
  checkInvariants,
  createGame,
  defaultConfig,
  HAND_SIZE_PRESETS,
  isError,
  legalPlays,
  nextInt,
  reduce,
  seedToState,
  type Action,
  type CardId,
  type GameConfig,
  type GameState,
  viewFor,
} from '@skull-king/engine';

const arg = (name: string, fallback: number): number => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? Number(process.argv[i + 1]) : fallback;
};

/** Every card, every pirate ability and Rascal scoring with the cannon phase. */
export function fullConfig(players: number, variant: number): GameConfig {
  const presets = Object.values(HAND_SIZE_PRESETS);
  const base = defaultConfig(players);
  const handSizes = [...(presets[variant % presets.length] as readonly number[])];
  const rascal = variant % 2 === 0;
  return {
    ...base,
    cards: { tigress: true, loot: true, kraken: true, whale: true },
    pirateAbilities: true,
    scoring: rascal ? 'rascal' : 'classic',
    cannon: rascal,
    // Some tables cannot hold a preset (the deck is 74 cards); fall back to the standard rounds.
    handSizes:
      handSizes.every((h) => h * players <= 74) && variant % 3 !== 0 ? handSizes : base.handSizes,
  };
}

/** Plays one game with uniformly random legal moves. Returns problems found (empty = fine). */
export function playRandomGame(
  seed: string,
  players: number,
  config: GameConfig = defaultConfig(players),
): { problems: string[]; moves: number } {
  const seats = Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
  const created = createGame(config, seats, seed);
  if (isError(created)) return { problems: [`createGame: ${created.message}`], moves: 0 };
  let state: GameState = created;
  let rng = seedToState(`moves:${seed}`);
  let now = 0;
  let moves = 0;
  const pick = (n: number): number => {
    let k: number;
    [k, rng] = nextInt(rng, n);
    return k;
  };
  const step = (action: Action): string | null => {
    const r = reduce(state, action);
    if ('error' in r) return `${action.t} rejected: ${r.error.message}`;
    state = r.state;
    moves++;
    const bad = checkInvariants(state);
    return bad.length ? bad.join('; ') : null;
  };
  let problem = step({ t: 'start', now });
  while (!problem && state.phase.t !== 'gameOver') {
    now += 1000;
    const phase = state.phase;
    const handSize = state.config.handSizes[state.round] as number;
    if (moves > 20000) return { problems: ['game stalled'], moves };
    switch (phase.t) {
      case 'bidding': {
        const open = state.bids.flatMap((b, i) => (b === null ? [i] : []));
        problem = step({
          t: 'bid',
          seat: open[pick(open.length)] as number,
          n: pick(handSize + 1),
          now,
        });
        break;
      }
      case 'cannon': {
        const open = state.loaded.flatMap((l, i) => (l ? [] : [i]));
        const load = pick(2) ? 'cannonball' : 'grapeshot';
        problem = step({ t: 'cannon', seat: open[pick(open.length)] as number, load, now });
        break;
      }
      case 'playing': {
        const legal = legalPlays(state, phase.turn);
        if (legal.length === 0) return { problems: ['no legal play on a turn'], moves };
        const card = legal[pick(legal.length)] as CardId;
        const as = cardKind(card).kind === 'tigress' ? (pick(2) ? 'pirate' : 'escape') : undefined;
        problem = step({ t: 'play', seat: phase.turn, card, ...(as && { as }), now });
        break;
      }
      case 'wager':
        problem = step({
          t: 'wager',
          seat: phase.actor,
          amount: ([0, 10, 20] as const)[pick(3)] as 0,
          now,
        });
        break;
      case 'bidAdjust': {
        const bid = state.bids[phase.actor] as number;
        const deltas = ([-1, 0, 1] as const).filter((d) => bid + d >= 0 && bid + d <= handSize);
        const delta = deltas[pick(deltas.length)] as -1 | 0 | 1;
        problem = step({
          t: 'ability',
          seat: phase.actor,
          payload: { ability: 'harry', delta },
          now,
        });
        break;
      }
      case 'ability': {
        if (phase.ability === 'rosie') {
          const leader = pick(players);
          problem = step({
            t: 'ability',
            seat: phase.actor,
            payload: { ability: 'rosie', leader },
            now,
          });
        } else if (phase.ability === 'juanita') {
          problem = step({ t: 'ability', seat: phase.actor, payload: { ability: 'juanita' }, now });
        } else {
          const hand = (state.hands[phase.actor] as CardId[]).slice();
          const a = hand.splice(pick(hand.length), 1)[0] as CardId;
          const b = hand[pick(hand.length)] as CardId;
          problem = step({
            t: 'ability',
            seat: phase.actor,
            payload: { ability: 'bendt', discard: [a, b] },
            now,
          });
        }
        break;
      }
      case 'roundEnd':
        problem = step({ t: 'advance', now });
        break;
      default:
        return { problems: [`unexpected phase ${phase.t}`], moves };
    }
  }
  return { problems: problem ? [problem] : [], moves };
}

/** A game where each seat is played by a bot. Returns the final scores, or the problem found. */
export function playBotGame(
  seed: string,
  levels: BotKind[],
  config: GameConfig,
  make: (level: BotKind) => Bot = createBot,
): { problem: string | null; scores: number[] } {
  const seats = levels.map((_, i) => ({ id: `p${i}`, name: `P${i}` }));
  const created = createGame(config, seats, seed);
  if (isError(created)) return { problem: `createGame: ${created.message}`, scores: [] };
  const rng = seededRng(seedToState(`bots:${seed}`));
  const bots = levels.map((level) => make(level));
  let state: GameState = created;
  const step = (a: Action): string | null => {
    const r = reduce(state, a);
    if ('error' in r) return `${a.t} rejected: ${r.error.code} ${r.error.message}`;
    state = r.state;
    const bad = checkInvariants(state);
    return bad.length ? bad.join('; ') : null;
  };
  let problem = step({ t: 'start', now: 0 });
  for (let i = 0; !problem && state.phase.t !== 'gameOver'; i++) {
    if (i > 20000) return { problem: 'game stalled', scores: [] };
    if (state.phase.t === 'roundEnd') {
      problem = step({ t: 'advance', now: 0 });
      continue;
    }
    let moved = false;
    for (let seat = 0; seat < levels.length && !moved; seat++) {
      const move = bots[seat]!.move(viewFor(state, seat), rng);
      if (!move) continue;
      problem = step(toAction(move, seat, 0));
      moved = true;
    }
    if (!moved && !problem) return { problem: `nobody to move in ${state.phase.t}`, scores: [] };
  }
  return { problem, scores: state.scores };
}

/** Every bot, strongest first. Seats rotate through them so each sits everywhere at the table. */
const LADDER: BotKind[] = ['hard', 'medium', 'easy', 'random'];

function botMatch(games: number): void {
  const totals = Object.fromEntries(
    LADDER.map((level) => [level, { score: 0, seats: 0, wins: 0 }]),
  ) as Record<BotKind, { score: number; seats: number; wins: number }>;
  for (let g = 0; g < games; g++) {
    const players = [3, 4, 5, 6, 7, 8][g % 6] as number;
    const levels: BotKind[] = Array.from(
      { length: players },
      (_, i) => LADDER[(i + g) % LADDER.length] as BotKind,
    );
    const full = g % 2 === 1;
    const config = full ? fullConfig(players, g) : { ...defaultConfig(players) };
    if (!full && players === 7) continue; // the base deck is too small for seven players
    const { problem, scores } = playBotGame(`match-${g}`, levels, config);
    if (problem) {
      console.error(`game ${g}: ${problem}`);
      process.exit(1);
    }
    const best = Math.max(...scores);
    scores.forEach((score, i) => {
      const t = totals[levels[i] as BotKind];
      t.score += score;
      t.seats++;
      if (score === best) t.wins++;
    });
  }
  for (const level of LADDER) {
    const t = totals[level];
    console.log(
      `${level}: mean score ${(t.score / t.seats).toFixed(1)}, ${t.wins} wins in ${t.seats} seats`,
    );
  }
  process.exit(0);
}

/**
 * Two bots in duplicate: every deal is played twice with the seats swapped, so the luck of the
 * cards cancels out. Reports each bot's mean score and wins, and the paired differences in mean
 * score and win rate per seat, each with its standard error. Deals `from`..`from + deals - 1`.
 */
export function duel(
  a: BotKind,
  b: BotKind,
  deals: number,
  from = 0,
  make: (level: BotKind) => Bot = createBot,
): void {
  const totals = { a: { score: 0, seats: 0, wins: 0 }, b: { score: 0, seats: 0, wins: 0 } };
  const points: number[] = [];
  const wins: number[] = [];
  for (let d = from; d < from + deals; d++) {
    const players = [3, 4, 5, 6, 8][d % 5] as number;
    const full = d % 2 === 1;
    const config = full ? fullConfig(players, d) : defaultConfig(players);
    let point = 0;
    let win = 0;
    for (const swap of [0, 1]) {
      const sides = Array.from({ length: players }, (_, i) => ((i + swap) % 2 ? 'b' : 'a'));
      const levels = sides.map((side) => (side === 'a' ? a : b));
      const { problem, scores } = playBotGame(`duel-${d}`, levels, config, make);
      if (problem) {
        console.error(`deal ${d}: ${problem}`);
        process.exit(1);
      }
      const best = Math.max(...scores);
      const game = { a: { score: 0, seats: 0, wins: 0 }, b: { score: 0, seats: 0, wins: 0 } };
      scores.forEach((score, i) => {
        for (const t of [totals[sides[i] as 'a' | 'b'], game[sides[i] as 'a' | 'b']]) {
          t.score += score;
          t.seats++;
          if (score === best) t.wins++;
        }
      });
      point += (game.a.score / game.a.seats - game.b.score / game.b.seats) / 2;
      win += (game.a.wins / game.a.seats - game.b.wins / game.b.seats) / 2;
    }
    points.push(point);
    wins.push(win);
  }
  const stats = (xs: number[]) => {
    const m = xs.reduce((x, y) => x + y, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, xs.length - 1));
    return { m, se: sd / Math.sqrt(xs.length) };
  };
  const line = (name: string, t: { score: number; seats: number; wins: number }) =>
    `${name}: mean score ${(t.score / t.seats).toFixed(1)}, won ${((100 * t.wins) / t.seats).toFixed(1)}% of ${t.seats} seats`;
  const p = stats(points);
  const w = stats(wins);
  console.log(line(a, totals.a));
  console.log(line(b, totals.b));
  console.log(`${a} - ${b} over ${deals} deals played both ways:`);
  console.log(`  ${p.m.toFixed(1)} points a seat (± ${p.se.toFixed(1)} s.e.)`);
  console.log(`  ${(100 * w.m).toFixed(1)} points of win rate (± ${(100 * w.se).toFixed(1)} s.e.)`);
}

if (process.argv.includes('--bots')) botMatch(arg('games', 300));
const duelAt = process.argv.indexOf('--duel');
if (duelAt >= 0) {
  const [a, b] = (process.argv[duelAt + 1] ?? '').split(',') as [BotKind, BotKind];
  if (!BOT_KINDS.includes(a) || !BOT_KINDS.includes(b) || a === b) {
    console.error(
      `--duel needs two different bots, e.g. --duel hard,medium (${BOT_KINDS.join(', ')})`,
    );
    process.exit(1);
  }
  duel(a, b, arg('deals', 50), arg('from', 0));
  process.exit(0);
}

const games = arg('games', 1000);
let failed = 0;
let totalMoves = 0;
for (let g = 0; g < games; g++) {
  // Half the games are the base game, half use every card and rule. Seven players need the
  // full 74-card deck, so they only play the full set.
  const full = g % 2 === 1;
  const sizes = full ? [3, 4, 5, 6, 7, 8] : [3, 4, 5, 6, 8];
  const players = sizes[(g >> 1) % sizes.length] as number;
  const config = full ? fullConfig(players, g) : defaultConfig(players);
  const { problems, moves } = playRandomGame(`sim-${g}`, players, config);
  totalMoves += moves;
  if (problems.length) {
    failed++;
    console.error(
      `game ${g} (${players} players${full ? ', full set' : ''}): ${problems.join(' | ')}`,
    );
  }
}
console.log(`${games} games, ${totalMoves} moves, ${failed} failed`);
process.exit(failed ? 1 : 0);
