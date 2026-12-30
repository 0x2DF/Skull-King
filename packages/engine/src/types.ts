export type Suit = 'parrot' | 'chest' | 'map' | 'roger'; // roger = trump
export type CardValue = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
export type PirateName = 'rosie' | 'bendt' | 'rascal' | 'juanita' | 'harry';
export type MermaidName = 'alyra' | 'sirena';

export type CardKind =
  | { kind: 'number'; suit: Suit; value: CardValue }
  | { kind: 'escape' }
  | { kind: 'loot' }
  | { kind: 'pirate'; name: PirateName }
  | { kind: 'tigress' }
  | { kind: 'skullKing' }
  | { kind: 'mermaid'; name: MermaidName }
  | { kind: 'kraken' }
  | { kind: 'whale' }
  | { kind: CursedCard };

/** The Cursed Seas cards, one copy of each, in id order (75 on). Also their option names. */
export const CURSED_CARDS = [
  'lookout',
  'navigator',
  'fogBank',
  'siren',
  'underTheTable',
  'powderKeg',
  'nethersea',
  'shipsRat',
  'hydra',
  'ghostShip',
  'maelstrom',
  'ledger',
  'bottle',
] as const;
export type CursedCard = (typeof CURSED_CARDS)[number];

export type CardId = number; // stable IDs, 1..87
export type SeatIdx = number;
export type PlayerId = string;

/** Cursed Seas cards whose player has something to choose as soon as they are played. */
export type ChoiceCard = Extract<CursedCard, 'lookout' | 'navigator' | 'siren' | 'underTheTable'>;

export type Ability = 'rosie' | 'bendt' | 'juanita';
export type Load = 'cannonball' | 'grapeshot';

export interface GameConfig {
  /** Hand size per round; its length is the number of rounds. */
  handSizes: number[];
  scoring: 'classic' | 'rascal';
  /** Optional cards. Each one is a flag; the deck is built from these. */
  cards: { tigress: boolean; loot: boolean; kraken: boolean; whale: boolean };
  /** The Cursed Seas expansion, a flag per card. Missing (as in older saved games) means off. */
  cursed?: Partial<Record<CursedCard, boolean>>;
  /** Pirate abilities (Rosie, Bendt, Rascal, Juanita, Harry). */
  pirateAbilities: boolean;
  /** Rascal scoring only: Cannonball/Grapeshot choice after bidding. */
  cannon: boolean;
  timeouts: { bidMs: number; playMs: number; abilityMs: number };
}

export interface Seat {
  id: PlayerId;
  name: string;
}

export type Phase =
  | { t: 'lobby' }
  | { t: 'bidding'; deadline: number }
  | { t: 'cannon'; deadline: number }
  | { t: 'playing'; turn: SeatIdx; deadline: number }
  | { t: 'ability'; ability: Ability; actor: SeatIdx; deadline: number }
  | { t: 'wager'; actor: SeatIdx; deadline: number }
  | { t: 'bidAdjust'; actor: SeatIdx; deadline: number }
  /** During a trick: the player of a Cursed Seas card names a suit or a player. */
  | { t: 'choice'; card: ChoiceCard; actor: SeatIdx; deadline: number }
  /** The Lookout's player is shown a card from `target`'s hand. */
  | { t: 'look'; actor: SeatIdx; target: SeatIdx; deadline: number }
  /** Under the Table: both players pick a card to give, without seeing the other's. */
  | { t: 'swap'; actor: SeatIdx; target: SeatIdx; deadline: number }
  | { t: 'roundEnd' }
  | { t: 'gameOver' };

export interface PlayedCard {
  seat: SeatIdx;
  card: CardId;
  /** Tigress only: the declared identity. Stored here, the card itself is never mutated. */
  as?: 'pirate' | 'escape';
  /** The Navigator only, when it leads: the suit it named. */
  suit?: Suit;
  /** The player chosen by the Lookout, the Siren's Song or Under the Table. */
  target?: SeatIdx;
}

export interface Trick {
  leader: SeatIdx;
  plays: PlayedCard[];
  done: boolean;
  /** null while in progress, or when nobody wins (Kraken / empty Whale trick). */
  winner: SeatIdx | null;
  /** How many tricks it counts for, when that is not one (the Hydra). */
  worth?: number;
  /** Who it counts for, when that is no longer its winner (the Ghost Ship). */
  owner?: SeatIdx;
}

export interface BonusItem {
  kind:
    | 'fourteen'
    | 'mermaidByPirate'
    | 'pirateBySkullKing'
    | 'skullKingByMermaid'
    | 'skullKingByRat'
    | 'loot';
  points: number;
  trick: number;
}

export interface RoundSeatResult {
  bid: number;
  won: number;
  base: number;
  bonus: number;
  /** Rascal of Roatán wager: +amount on an exact bid, -amount otherwise. */
  wager: number;
  /** base + bonus + wager; classic bonus is 0 unless the bid was made. */
  total: number;
  bonuses: BonusItem[];
  /** Message in a Bottle softened a miss by one. */
  bottle?: true;
}

export interface RoundResult {
  round: number;
  handSize: number;
  seats: RoundSeatResult[];
}

export interface GameState {
  config: GameConfig;
  /** Never leaves the server (see viewFor). */
  seed: string;
  rngState: number;
  seats: Seat[];
  round: number; // 0-based index into config.handSizes
  dealer: SeatIdx;
  loads: Load[]; // by seat; default grapeshot
  hands: CardId[][]; // by seat
  undealt: CardId[];
  bids: (number | null)[]; // by seat
  wagers: (0 | 10 | 20)[]; // by seat
  /** Cannon phase: who has chosen a load (loads stay hidden until everyone has). */
  loaded: boolean[];
  /** Bendt: the cards drawn from the undealt pile while his ability is open. */
  drawn: CardId[];
  /** The Lookout: the card being shown, for whoever plays it only. */
  peeked?: CardId | null;
  /** Under the Table, by seat: the cards picked so far. Secret until both are in. */
  picks?: (CardId | null)[] | null;
  tricks: Trick[]; // tricks of the current round, the in-progress one last
  history: RoundResult[];
  scores: number[]; // running totals by seat
  phase: Phase;
  /** Increments on every phase/turn change. Stale timeouts are ignored. */
  turnId: number;
}

export type Action =
  | { t: 'start'; now: number }
  | { t: 'bid'; seat: SeatIdx; n: number; now: number }
  | { t: 'cannon'; seat: SeatIdx; load: Load; now: number }
  | { t: 'wager'; seat: SeatIdx; amount: 0 | 10 | 20; now: number }
  | { t: 'play'; seat: SeatIdx; card: CardId; as?: 'pirate' | 'escape'; now: number }
  | { t: 'ability'; seat: SeatIdx; payload: AbilityPayload; now: number }
  | { t: 'choose'; seat: SeatIdx; payload: ChoicePayload; now: number }
  /** Leave the round summary: deal the next round, or finish the game. */
  | { t: 'advance'; now: number }
  | { t: 'timeout'; turnId: number; now: number }
  /** Restart the current phase's clock (after a paused game resumes). Changes `turnId`. */
  | { t: 'resume'; now: number };

export type AbilityPayload =
  | { ability: 'rosie'; leader: SeatIdx }
  | { ability: 'bendt'; discard: [CardId, CardId] }
  | { ability: 'juanita' }
  | { ability: 'harry'; delta: -1 | 0 | 1 };

/** What a player answers in the `choice`, `look` and `swap` phases. */
export type ChoicePayload =
  | { choice: 'navigator'; suit: Suit }
  | { choice: 'lookout' | 'siren' | 'underTheTable'; target: SeatIdx }
  /** Done looking at the Lookout's card. */
  | { choice: 'look' }
  /** Under the Table: the card to give away. */
  | { choice: 'swap'; card: CardId };

/** Events carry only public information, except those with `to`, which go to that seat alone. */
export type GameEvent =
  | { e: 'gameStarted'; seats: Seat[]; dealer: SeatIdx; config: GameConfig; to?: undefined }
  | { e: 'roundStarted'; round: number; dealer: SeatIdx; handSize: number; to?: undefined }
  | { e: 'handDealt'; seat: SeatIdx; cards: CardId[]; to: SeatIdx }
  | { e: 'bidPlaced'; seat: SeatIdx; to?: undefined }
  | { e: 'bidsRevealed'; bids: number[]; to?: undefined }
  | { e: 'cardPlayed'; seat: SeatIdx; card: CardId; as?: 'pirate' | 'escape'; to?: undefined }
  /** A card played face down under a Fog Bank; only its player learns which, from `ownCard`. */
  | { e: 'cardHidden'; seat: SeatIdx; to?: undefined }
  | { e: 'ownCard'; seat: SeatIdx; card: CardId; as?: 'pirate' | 'escape'; to: SeatIdx }
  /** The trick is complete: its face-down cards are turned over. */
  | { e: 'cardsRevealed'; trick: number; plays: PlayedCard[]; to?: undefined }
  /** The Navigator named the suit to follow. */
  | { e: 'suitNamed'; seat: SeatIdx; suit: Suit; to?: undefined }
  /** The Lookout, the Siren's Song or Under the Table was aimed at a player. */
  | {
      e: 'playerChosen';
      seat: SeatIdx;
      card: Exclude<ChoiceCard, 'navigator'>;
      target: SeatIdx;
      to?: undefined;
    }
  /** What the Lookout saw, private to its player. */
  | { e: 'cardSeen'; seat: SeatIdx; target: SeatIdx; card: CardId; to: SeatIdx }
  /** Under the Table: this player has picked. Which card is nobody else's business. */
  | { e: 'swapPicked'; seat: SeatIdx; to?: undefined }
  | { e: 'cardsSwapped'; seat: SeatIdx; target: SeatIdx; to?: undefined }
  /** What a player gave and got, private to them. */
  | {
      e: 'ownSwap';
      seat: SeatIdx;
      other: SeatIdx;
      gave: CardId;
      got: CardId;
      to: SeatIdx;
    }
  /** The Powder Keg destroyed this card. */
  | { e: 'cardDestroyed'; trick: number; seat: SeatIdx; card: CardId; to?: undefined }
  | { e: 'trickWon'; trick: number; winner: SeatIdx | null; to?: undefined }
  /** The Hydra: this trick counts as two for its winner. */
  | { e: 'trickDoubled'; trick: number; seat: SeatIdx; to?: undefined }
  /** The Ghost Ship: an earlier trick now counts for someone else. */
  | { e: 'trickStolen'; trick: number; from: SeatIdx; seat: SeatIdx; to?: undefined }
  /** The Maelstrom: everyone's hand went to the player on their left. */
  | { e: 'handsPassed'; to?: undefined }
  /** The hand a player was passed, private to them. */
  | { e: 'handReceived'; seat: SeatIdx; cards: CardId[]; to: SeatIdx }
  /** Davy Jones' Ledger: everyone's bid went to the player on their right. */
  | { e: 'bidsPassed'; bids: number[]; to?: undefined }
  | { e: 'loadChosen'; seat: SeatIdx; to?: undefined }
  | { e: 'loadsRevealed'; loads: Load[]; to?: undefined }
  | { e: 'leaderChosen'; by: SeatIdx; leader: SeatIdx; to?: undefined }
  /** Bendt's draw, private to him. */
  | { e: 'cardsDrawn'; seat: SeatIdx; cards: CardId[]; to: SeatIdx }
  /** Bendt's discard; the cards are private, everyone else just sees the pile size is unchanged. */
  | { e: 'cardsDiscarded'; seat: SeatIdx; cards: CardId[]; to: SeatIdx }
  /** Juanita's look at the undealt cards, private to her. */
  | { e: 'undealtSeen'; seat: SeatIdx; cards: CardId[]; to: SeatIdx }
  | { e: 'wagerPlaced'; seat: SeatIdx; amount: 0 | 10 | 20; to?: undefined }
  | { e: 'bidAdjusted'; seat: SeatIdx; bid: number; to?: undefined }
  | { e: 'roundScored'; result: RoundResult; to?: undefined }
  | { e: 'gameOver'; scores: number[]; ranks: number[]; to?: undefined }
  /** Emitted last whenever the phase or whose turn it is changes, so clients need no rules logic. */
  | { e: 'phaseChanged'; phase: Phase; turnId: number; to?: undefined };

export interface RuleError {
  code:
    | 'wrongPhase'
    | 'notYourTurn'
    | 'badSeat'
    | 'invalidBid'
    | 'alreadyBid'
    | 'cardNotInHand'
    | 'illegalCard'
    | 'tigressChoiceRequired'
    | 'invalidConfig'
    | 'invalidAbility'
    | 'invalidChoice'
    | 'alreadyChosen'
    | 'unsupported';
  message: string;
}

export type ReduceResult = { state: GameState; events: GameEvent[] } | { error: RuleError };
