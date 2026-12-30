import {
  buildDeck,
  CARDS,
  createGame,
  cursedSeas,
  defaultConfig,
  isError,
  reduce,
  type Action,
  type CardId,
  type CardKind,
  type GameConfig,
  type GameEvent,
  type GameState,
  type PlayedCard,
  type PirateName,
  type Suit,
} from '../src/index.ts';

export function find(pred: (k: CardKind) => boolean, nth = 0): CardId {
  const ids = [...CARDS].filter(([, k]) => pred(k)).map(([id]) => id);
  const id = ids[nth];
  if (id === undefined) throw new Error('card not found');
  return id;
}

export const num = (suit: Suit, value: number): CardId =>
  find((k) => k.kind === 'number' && k.suit === suit && k.value === value);
export const parrot = (v: number) => num('parrot', v);
export const chest = (v: number) => num('chest', v);
export const map = (v: number) => num('map', v);
export const roger = (v: number) => num('roger', v);
export const escape = (nth = 0) => find((k) => k.kind === 'escape', nth);
export const pirate = (name: PirateName = 'rosie') =>
  find((k) => k.kind === 'pirate' && k.name === name);
export const mermaid = (nth = 0) => find((k) => k.kind === 'mermaid', nth);
export const skullKing = () => find((k) => k.kind === 'skullKing');
export const tigress = () => find((k) => k.kind === 'tigress');

/** Plays in seat order 0,1,2... */
export const plays = (...cards: (CardId | [CardId, 'pirate' | 'escape'])[]): PlayedCard[] =>
  cards.map((c, seat) => (Array.isArray(c) ? { seat, card: c[0], as: c[1] } : { seat, card: c }));

export function newGame(players = 4, seed = 'test'): GameState {
  const seats = Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
  const g = createGame(defaultConfig(players), seats, seed);
  if (isError(g)) throw new Error(g.message);
  return g;
}

/** Apply an action that has to be legal. */
export function must(state: GameState, action: Action): { state: GameState; events: GameEvent[] } {
  const r = reduce(state, action);
  if ('error' in r) throw new Error(`${action.t}: ${r.error.code} ${r.error.message}`);
  return r;
}

/**
 * A round with every card in the deck and these hands. Seat 0 leads and everyone has bid (0
 * unless given); the cards nobody holds are undealt.
 */
export function cursedTable(
  hands: CardId[][],
  bids: number[] = hands.map(() => 0),
  config: Partial<GameConfig> = {},
): GameState {
  const n = hands.length;
  const cfg: GameConfig = {
    ...defaultConfig(n),
    cards: { tigress: true, loot: true, kraken: true, whale: true },
    cursed: cursedSeas(true),
    handSizes: [(hands[0] as CardId[]).length],
    ...config,
  };
  const g = createGame(
    cfg,
    hands.map((_, i) => ({ id: `p${i}`, name: `P${i}` })),
    'cursed',
  );
  if (isError(g)) throw new Error(g.message);
  let s = must(g, { t: 'start', now: 0 }).state;
  const held = new Set(hands.flat());
  const undealt = buildDeck(cfg).filter((c) => !held.has(c));
  s = { ...s, dealer: n - 1, hands: hands.map((h) => [...h]), undealt };
  bids.forEach((n, seat) => (s = must(s, { t: 'bid', seat, n, now: 0 }).state));
  return s;
}
