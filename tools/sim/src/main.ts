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
