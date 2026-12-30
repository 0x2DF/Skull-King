import type { CardKind } from '@skull-king/engine';
import { faceOf } from './cardFaces.tsx';

/** What a card is, down its left edge: the part that stays in sight when cards overlap in a hand. */
export function CardTag({ kind }: { kind: CardKind }) {
  const { fill, ink, icon, value, name } = faceOf(kind);
  return (
    <span className="card-tag" style={{ background: fill, color: ink }} aria-hidden="true">
      <svg viewBox="0 0 24 24">{icon}</svg>
      {value ?? <i>{name}</i>}
    </span>
  );
}
