import {
  checkInvariants,
  createGame,
  defaultConfig,
  isError,
  legalPlays,
  nextInt,
  reduce,
  seedToState,
  type Action,
  type GameState,
} from '@skull-king/engine';

const arg = (name: string, fallback: number): number => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? Number(process.argv[i + 1]) : fallback;
};

/** Plays one game with uniformly random legal moves. Returns problems found (empty = fine). */
export function playRandomGame(
  seed: string,
  players: number,
): { problems: string[]; moves: number } {
  const seats = Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
  const created = createGame(defaultConfig(players), seats, seed);
  if (isError(created)) return { problems: [`createGame: ${created.message}`], moves: 0 };
  let state: GameState = created;
  let rng = seedToState(`moves:${seed}`);
  let now = 0;
  let moves = 0;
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
    if (moves > 5000) return { problems: ['game stalled'], moves };
    if (phase.t === 'bidding') {
      const open = state.bids.map((b, i) => (b === null ? i : -1)).filter((i) => i >= 0);
      let k: number;
      [k, rng] = nextInt(rng, open.length);
      let n: number;
      [n, rng] = nextInt(rng, (state.config.handSizes[state.round] as number) + 1);
      problem = step({ t: 'bid', seat: open[k] as number, n, now });
    } else if (phase.t === 'playing') {
      const legal = legalPlays(state, phase.turn);
      if (legal.length === 0) return { problems: ['no legal play on a turn'], moves };
      let k: number;
      [k, rng] = nextInt(rng, legal.length);
      problem = step({ t: 'play', seat: phase.turn, card: legal[k] as number, now });
    } else if (phase.t === 'roundEnd') {
      problem = step({ t: 'advance', now });
    } else {
      return { problems: [`unexpected phase ${phase.t}`], moves };
    }
  }
  return { problems: problem ? [problem] : [], moves };
}

const games = arg('games', 1000);
let failed = 0;
let totalMoves = 0;
for (let g = 0; g < games; g++) {
  const players = [3, 4, 5, 6, 8][g % 5] as number; // 7 players need the full 74-card deck (M5)
  const { problems, moves } = playRandomGame(`sim-${g}`, players);
  totalMoves += moves;
  if (problems.length) {
    failed++;
    console.error(`game ${g} (${players} players): ${problems.join(' | ')}`);
  }
}
console.log(`${games} games, ${totalMoves} moves, ${failed} failed`);
process.exit(failed ? 1 : 0);
