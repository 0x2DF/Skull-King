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
  | { kind: 'whale' };

export type CardId = number; // stable IDs, 1..74
export type SeatIdx = number;
export type PlayerId = string;

export type Ability = 'rosie' | 'bendt' | 'juanita';
export type Load = 'cannonball' | 'grapeshot';

export interface GameConfig {
  /** Hand size per round; its length is the number of rounds. */
  handSizes: number[];
  scoring: 'classic' | 'rascal';
  /** Optional cards. Each one is a flag; the deck is built from these. */
  cards: { tigress: boolean; loot: boolean; kraken: boolean; whale: boolean };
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
  | { t: 'roundEnd' }
  | { t: 'gameOver' };

export interface PlayedCard {
  seat: SeatIdx;
  card: CardId;
  /** Tigress only: the declared identity. Stored here, the card itself is never mutated. */
  as?: 'pirate' | 'escape';
}

export interface Trick {
  leader: SeatIdx;
  plays: PlayedCard[];
  done: boolean;
  /** null while in progress, or when nobody wins (Kraken / empty Whale trick). */
  winner: SeatIdx | null;
}

export interface BonusItem {
  kind: 'fourteen' | 'mermaidByPirate' | 'pirateBySkullKing' | 'skullKingByMermaid' | 'loot';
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

/** Events carry only public information, except those with `to`, which go to that seat alone. */
export type GameEvent =
  | { e: 'gameStarted'; seats: Seat[]; dealer: SeatIdx; config: GameConfig; to?: undefined }
  | { e: 'roundStarted'; round: number; dealer: SeatIdx; handSize: number; to?: undefined }
  | { e: 'handDealt'; seat: SeatIdx; cards: CardId[]; to: SeatIdx }
  | { e: 'bidPlaced'; seat: SeatIdx; to?: undefined }
  | { e: 'bidsRevealed'; bids: number[]; to?: undefined }
  | { e: 'cardPlayed'; seat: SeatIdx; card: CardId; as?: 'pirate' | 'escape'; to?: undefined }
  | { e: 'trickWon'; trick: number; winner: SeatIdx | null; to?: undefined }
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
    | 'alreadyChosen'
    | 'unsupported';
  message: string;
}

export type ReduceResult = { state: GameState; events: GameEvent[] } | { error: RuleError };
