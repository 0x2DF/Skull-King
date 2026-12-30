import { faceOf } from './cardFaces.tsx';

/**
 * A card's icon, with the value of a numbered one. Over a card it is a badge, readable where the
 * printed art is not; `inline` puts it in a line of text instead.
 */
export function CardBadge({
  kind,
  inline = false,
  iconOnly = false,
}: {
  kind: Parameters<typeof faceOf>[0];
  inline?: boolean;
  /** Leave out the value, where the icon stands for a whole suit. */
  iconOnly?: boolean;
}) {
  const { fill, ink, icon, value } = faceOf(kind);
  return (
    <span
      className={inline ? 'card-chip' : 'suit-badge'}
      data-icon={kind.kind === 'number' ? kind.suit : kind.kind}
      style={{ background: fill, color: ink }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24">{icon}</svg>
      {value !== undefined && !iconOnly && <span>{value}</span>}
    </span>
  );
}
