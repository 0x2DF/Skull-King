/**
 * The shape of the Very hard bot's network: where each input, move and weight goes. It copies
 * `tools/train/src/inputs.rs` and `net.rs` on the `bot-training` branch, and has to change with
 * them (the parity test in `test/very-hard.test.ts` says when it has not).
 */
export const CARDS = 74;
export const SEATS = 8;
/** The longest round, and the most rounds in a game, that the inputs have room for. */
export const MAX_HAND = 10;
export const MAX_ROUNDS = 10;
export const NEED_COUNTS = MAX_HAND + 3;

let end = 0;
const block = (len: number): number => {
  const at = end;
  end += len;
  return at;
};

/** Where each run of inputs starts, in the trainer's order. */
export const IN = {
  hand: block(CARDS),
  unseen: block(CARDS),
  playedBy: block(SEATS * CARDS),
  playedIn: block(MAX_HAND * CARDS),
  led: block(MAX_HAND * SEATS),
  took: block(MAX_HAND * SEATS),
  table: block(SEATS * CARDS),
  tigressAs: block(2),
  voids: block(SEATS * 4),
  bidsHidden: block(1),
  bids: block(SEATS * (MAX_HAND + 1)),
  won: block(SEATS * (MAX_HAND + 1)),
  scores: block(SEATS),
  players: block(SEATS - 2),
  dealer: block(SEATS),
  handSize: block(MAX_HAND),
  round: block(MAX_ROUNDS),
  later: block(MAX_ROUNDS - 1),
  rascal: block(1),
  cannonsHidden: block(1),
  cannonball: block(SEATS),
  undealt: block(CARDS),
  stale: block(1),
  wagers: block(SEATS * 2),
  changed: block(SEATS * 2),
  asked: block(4),
  needs: block(SEATS * NEED_COUNTS),
  left: block(MAX_HAND),
  behind: block(SEATS),
  winning: block(SEATS),
  balance: block(21),
};
export const INPUTS = end;

/** Which output scores each move: a bid is its own number. */
export const OUT = {
  card: MAX_HAND + 1,
  /** One more than the cards: the Tigress played as an Escape. */
  cannon: MAX_HAND + 1 + CARDS + 1,
  leader: MAX_HAND + 1 + CARDS + 1 + 2,
  discard: MAX_HAND + 1 + CARDS + 1 + 2 + SEATS,
  wager: MAX_HAND + 1 + CARDS + 1 + 2 + SEATS + CARDS,
  change: MAX_HAND + 1 + CARDS + 1 + 2 + SEATS + CARDS + 3,
};
export const CHOICES = OUT.change + 3;
export const FACTS = 20;

/** The two hidden layers, and the layer that judges one move at a time. */
export const FIRST = 512;
export const SECOND = 128;
export const UNITS = 128;
/** Outputs of the body: the choices, then every seat's tricks, then a score per choice. */
export const OUTPUTS = CHOICES + SEATS * (MAX_HAND + 1) + CHOICES;
/** The standings network at the end of a `.bot` file, which only the trainer uses. */
export const STANDINGS_BYTES = 16_900;
