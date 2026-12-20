import {
  buildDeck,
  cardKind,
  type CardId,
  type GameView,
  type PlayedCard,
} from '@skull-king/engine';
import { Memory } from '../knowledge.ts';
import { handSizeOf } from '../types.ts';

/** What the network is asked to judge: the view, plus what the seat has to remember. */
export interface Position {
  players: number;
  me: number;
  dealer: number;
  round: number;
  handSize: number;
  /** Hand sizes of the rounds after this one. */
  later: number[];
  rascal: boolean;
  scores: number[];
  /** Unrevealed bids read as 0. */
  bids: number[];
  bidsHidden: boolean;
  cannonsHidden: boolean;
  cannonball: boolean[];
  /** What Harry did to each bid, already in `bids`. */
  changed: number[];
  wagers: number[];
  won: number[];
  hand: CardId[];
  /** Finished tricks of this round, and the one in progress. */
  tricks: { plays: PlayedCard[]; winner: number | null }[];
  plays: PlayedCard[];
  /** The skill being used, by its place in the trainer's list. */
  asked: number | null;
  /** Cards known to be undealt, from Juanita's look or put back with Bendt. */
  known: Set<CardId>;
  /** Someone else's Bendt has drawn since, so two of those may be in that hand now. */
  stale: boolean;
  /** The cards in play under this table's rules. */
  deck: CardId[];
}

export const SKILL = { rosie: 0, bendt: 1, rascal: 2, harry: 3 } as const;

/** Whether it knows that nobody holds this card. */
export const surelyUndealt = (p: Position, card: CardId): boolean => !p.stale && p.known.has(card);

/**
 * What one seat remembers over a round, as the trainer's simulator keeps it. Unlike the other
 * bots' `Memory`, cards it knew to be undealt are kept (marked stale) after another Bendt draws.
 */
export class Recall {
  private round = -1;
  private known = new Set<CardId>();
  /** Tricks finished when `known` was last exact. */
  private asOf = 0;
  /** The bids as first revealed, before Harry. */
  private bids: number[] | null = null;
  private memory = new Memory();

  /** Call with every view the seat is shown, then use the result to decide. */
  observe(view: GameView): Position {
    if (view.round !== this.round) {
      this.round = view.round;
      this.known.clear();
      this.asOf = 0;
      this.bids = null;
      this.memory = new Memory();
    }
    const me = view.viewer as number;
    const done = view.tricks.filter((t) => t.done);
    const current = view.tricks.find((t) => !t.done);
    if (view.peek) {
      this.known = new Set(view.peek);
      this.asOf = done.length;
    }
    const revealed = view.bids.every((b) => b !== null);
    if (revealed) this.bids ??= view.bids.slice() as number[];
    const bids = view.bids.map((b) => (revealed ? (b as number) : 0));
    const last = handSizeOf(view);
    const stale =
      this.known.size > 0 &&
      view.config.pirateAbilities &&
      done.some((t, i) => {
        if (i < this.asOf || i + 1 >= last || t.winner === null || t.winner === me) return false;
        const play = t.plays.find((p) => p.seat === t.winner);
        const kind = play && cardKind(play.card);
        return kind?.kind === 'pirate' && kind.name === 'bendt';
      });
    const phase = view.phase;
    const cannon = view.config.scoring === 'rascal' && view.config.cannon;
    return {
      players: view.seats.length,
      me,
      dealer: view.dealer,
      round: view.round,
      handSize: last,
      later: view.config.handSizes.slice(view.round + 1),
      rascal: view.config.scoring === 'rascal',
      scores: view.scores,
      bids,
      bidsHidden: !revealed,
      cannonsHidden: cannon && (phase.t === 'bidding' || phase.t === 'cannon'),
      cannonball: view.loads.map((l) => l === 'cannonball'),
      changed: bids.map((b, s) => (this.bids ? b - (this.bids[s] as number) : 0)),
      wagers: view.wagers,
      won: view.seats.map((_, s) => done.filter((t) => t.winner === s).length),
      hand: view.hand.slice().sort((a, b) => a - b),
      tricks: done,
      plays: current?.plays ?? [],
      asked:
        phase.t === 'wager'
          ? SKILL.rascal
          : phase.t === 'bidAdjust'
            ? SKILL.harry
            : phase.t === 'ability' && phase.ability !== 'juanita'
              ? SKILL[phase.ability]
              : null,
      known: new Set(this.known),
      stale,
      deck: buildDeck(view.config),
    };
  }

  /** The seat (as Bendt) puts this card back: what it knows from then on. */
  discard(p: Position, card: CardId): Position {
    if (p.stale) this.known.clear();
    this.known.add(card);
    this.asOf = p.tricks.length;
    return {
      ...p,
      hand: p.hand.filter((c) => c !== card),
      known: new Set(this.known),
      stale: false,
    };
  }
}
