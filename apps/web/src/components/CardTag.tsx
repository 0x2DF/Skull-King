import type { CardKind } from '@skull-king/engine';
import { SPECIALS } from './specials.tsx';
import { SUITS } from './SuitBadge.tsx';

/** What a card is, down its left edge: the part that stays in sight when cards overlap in a hand. */
export function CardTag({ kind }: { kind: CardKind }) {
  const { fill, ink } = kind.kind === 'number' ? SUITS[kind.suit] : SPECIALS[kind.kind];
  return (
    <span className="card-tag" style={{ background: fill, color: ink }} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        {kind.kind === 'number' ? (
          <path d={SUITS[kind.suit].path} fill="currentColor" fillRule="evenodd" />
        ) : (
          SPECIALS[kind.kind].icon
        )}
      </svg>
      {kind.kind === 'number' ? kind.value : <i>{SPECIALS[kind.kind].name}</i>}
    </span>
  );
}
