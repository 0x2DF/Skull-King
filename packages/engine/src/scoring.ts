import { cardKind } from './cards.ts';
import { effective } from './trick.ts';
import type { BonusItem, RoundResult, RoundSeatResult, Trick } from './types.ts';

export function baseScore(bid: number, won: number, cardsDealt: number): number {
  if (bid === 0) return won === 0 ? 10 * cardsDealt : -10 * cardsDealt;
  return won === bid ? 20 * bid : -10 * Math.abs(won - bid);
}

/** Bonus items earned by the winner of one trick. */
export function trickBonuses(trick: Trick, index: number): BonusItem[] {
  if (trick.winner === null) return [];
  const eff = trick.plays.map((p) => effective(p));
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

/** Classic scoring for a finished round. Bonuses count only if the bid was made. */
export function scoreRound(
  round: number,
  handSize: number,
  bids: readonly number[],
  tricks: readonly Trick[],
): RoundResult {
  const seats: RoundSeatResult[] = bids.map((bid, seat) => {
    const mine = tricks.map((t, i) => ({ t, i })).filter(({ t }) => t.winner === seat);
    const won = mine.length;
    const base = baseScore(bid, won, handSize);
    const bonuses = mine.flatMap(({ t, i }) => trickBonuses(t, i));
    const bonus = won === bid ? bonuses.reduce((s, b) => s + b.points, 0) : 0;
    return { bid, won, base, bonus, total: base + bonus, bonuses: won === bid ? bonuses : [] };
  });
  return { round, handSize, seats };
}

/** Competition ranking: equal totals share a rank (1, 1, 3). Ties are not broken. */
export function ranks(scores: readonly number[]): number[] {
  return scores.map((s) => 1 + scores.filter((o) => o > s).length);
}
