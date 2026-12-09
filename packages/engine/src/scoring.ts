import { cardKind } from './cards.ts';
import { effectiveTrick } from './trick.ts';
import type {
  BonusItem,
  GameConfig,
  Load,
  RoundResult,
  RoundSeatResult,
  SeatIdx,
  Trick,
} from './types.ts';

export function baseScore(bid: number, won: number, cardsDealt: number): number {
  if (bid === 0) return won === 0 ? 10 * cardsDealt : -10 * cardsDealt;
  return won === bid ? 20 * bid : -10 * Math.abs(won - bid);
}

/** Rascal scoring: everyone's potential is 10 × cards dealt. Exact = all, off by 1 = half. */
export function rascalBase(bid: number, won: number, cardsDealt: number, load: Load): number {
  const miss = Math.abs(won - bid);
  if (load === 'cannonball') return miss === 0 ? 15 * cardsDealt : 0;
  if (miss === 0) return 10 * cardsDealt;
  return miss === 1 ? 5 * cardsDealt : 0;
}

/** Bonus items earned by the winner of one trick (fourteens and the capture bonuses). */
export function trickBonuses(trick: Trick, index: number): BonusItem[] {
  if (trick.winner === null) return [];
  const eff = effectiveTrick(trick.plays);
  const winnerPlay = trick.plays.findIndex((p) => p.seat === trick.winner);
  const w = eff[winnerPlay];
  const items: BonusItem[] = [];

  for (const p of trick.plays) {
    const k = cardKind(p.card);
    if (k.kind === 'number' && k.value === 14) {
      items.push({ kind: 'fourteen', points: k.suit === 'roger' ? 20 : 10, trick: index });
    }
  }
  if (w?.kind === 'pirate') {
    for (const e of eff) {
      if (e.kind === 'mermaid') items.push({ kind: 'mermaidByPirate', points: 20, trick: index });
    }
  } else if (w?.kind === 'skullKing') {
    for (const e of eff) {
      if (e.kind === 'pirate') items.push({ kind: 'pirateBySkullKing', points: 30, trick: index });
    }
  } else if (w?.kind === 'mermaid') {
    if (eff.some((e) => e.kind === 'skullKing')) {
      items.push({ kind: 'skullKingByMermaid', points: 40, trick: index });
    }
  }
  return items;
}

/**
 * Loot alliances of one trick: pairs of (loot player, winner). Nobody wins a Kraken or empty
 * Whale trick, and a Loot player who wins their own trick has no ally.
 */
export function lootAlliances(trick: Trick): [SeatIdx, SeatIdx][] {
  if (trick.winner === null) return [];
  const winner = trick.winner;
  return trick.plays.flatMap((p) =>
    cardKind(p.card).kind === 'loot' && p.seat !== winner
      ? [[p.seat, winner] as [SeatIdx, SeatIdx]]
      : [],
  );
}

export interface ScoreOptions {
  scoring?: GameConfig['scoring'];
  loads?: readonly Load[];
  wagers?: readonly number[];
}

/**
 * Score a finished round. Bonuses count only if the bid was made (classic) or scale with the
 * hit (Rascal: all on a direct hit, half on a glancing blow, none on a miss). Loot alliances
 * need both players to have hit their bid exactly. A Rascal wager is won or lost on an exact bid.
 */
export function scoreRound(
  round: number,
  handSize: number,
  bids: readonly number[],
  tricks: readonly Trick[],
  opts: ScoreOptions = {},
): RoundResult {
  const rascal = opts.scoring === 'rascal';
  const won = bids.map((_, seat) => tricks.filter((t) => t.winner === seat).length);
  const exact = bids.map((b, seat) => b === won[seat]);

  const earned: BonusItem[][] = bids.map((_, seat) =>
    tricks.flatMap((t, i) => (t.winner === seat ? trickBonuses(t, i) : [])),
  );
  tricks.forEach((t, i) => {
    for (const [loot, ally] of lootAlliances(t)) {
      if (!exact[loot] || !exact[ally]) continue;
      earned[loot]?.push({ kind: 'loot', points: 20, trick: i });
      earned[ally]?.push({ kind: 'loot', points: 20, trick: i });
    }
  });

  const seats: RoundSeatResult[] = bids.map((bid, seat) => {
    const w = won[seat] as number;
    const miss = Math.abs(w - bid);
    const items = earned[seat] as BonusItem[];
    const sum = items.reduce((s, b) => s + b.points, 0);
    let base: number;
    let bonus: number;
    let kept: BonusItem[];
    if (rascal) {
      const load = opts.loads?.[seat] ?? 'grapeshot';
      base = rascalBase(bid, w, handSize, load);
      const full = miss === 0;
      const half = miss === 1 && load === 'grapeshot';
      bonus = full ? sum : half ? sum / 2 : 0;
      kept = full || half ? items : [];
    } else {
      base = baseScore(bid, w, handSize);
      bonus = miss === 0 ? sum : 0;
      kept = miss === 0 ? items : [];
    }
    const stake = opts.wagers?.[seat] ?? 0;
    const wager = miss === 0 || stake === 0 ? stake : -stake;
    return { bid, won: w, base, bonus, wager, total: base + bonus + wager, bonuses: kept };
  });
  return { round, handSize, seats };
}

/** Competition ranking: equal totals share a rank (1, 1, 3). Ties are not broken. */
export function ranks(scores: readonly number[]): number[] {
  return scores.map((s) => 1 + scores.filter((o) => o > s).length);
}
