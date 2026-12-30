import { motion } from 'framer-motion';
import { cardKind, isCursed, type CardId } from '@skull-king/engine';
import { useLongPress } from '../longPress.ts';
import { CardBadge } from './CardBadge.tsx';
import { CardTag } from './CardTag.tsx';
import { artId, artUrl, cardLabel, CARD_BACK } from '../cards.ts';

interface Props {
  card?: CardId;
  as?: 'pirate' | 'escape';
  /** A ribbon with news about the card, such as the suit it named. */
  note?: string | undefined;
  faceDown?: boolean;
  dimmed?: boolean;
  highlight?: boolean;
  onClick?: () => void;
  /** For a card that is switched on and off by `onClick`. */
  pressed?: boolean;
  /** Where the card flies in from, as an offset in px. */
  from?: { x: number; y: number };
  small?: boolean;
  /** Label the card down its left edge instead of with a badge, for a hand that overlaps. */
  tag?: boolean;
  /** Opens the card's rule: by holding it when `onClick` has the tap, by a tap when it doesn't. */
  onInfo?: () => void;
}

export function CardView({
  card,
  as,
  note,
  faceDown,
  dimmed,
  highlight,
  onClick,
  pressed,
  from,
  small,
  tag,
  onInfo,
}: Props) {
  const holding = useLongPress(onClick && onInfo);
  const src = artUrl(faceDown || card === undefined ? CARD_BACK : artId(card));
  const name = faceDown || card === undefined ? 'Face-down card' : cardLabel(card, as);
  const label = note ? `${name}, ${note}` : name;
  const cls = ['card', small && 'small', dimmed && 'dimmed', highlight && 'highlight']
    .filter(Boolean)
    .join(' ');
  const kind = faceDown || card === undefined ? null : cardKind(card);
  // Which colour the card glows when it is winning: see `data-glow` in styles.css.
  const glow =
    kind?.kind === 'number' ? kind.suit : kind && isCursed(kind.kind) ? 'cursed' : kind?.kind;
  const img = (
    <>
      <img src={src} alt="" draggable={false} />
      {kind && (tag ? <CardTag kind={kind} /> : <CardBadge kind={kind} />)}
      {/* The Tigress keeps its picture either way: the ribbon says what it was played as. */}
      {kind?.kind === 'tigress' && as && (
        <span className={`ribbon ${as}`} aria-hidden="true">
          <span>{as}</span>
        </span>
      )}
      {note && (
        <span className="ribbon note" aria-hidden="true">
          <span>{note}</span>
        </span>
      )}
    </>
  );
  const anim = from
    ? {
        initial: { x: from.x, y: from.y, opacity: 0, scale: 0.8 },
        animate: { x: 0, y: 0, opacity: 1, scale: 1 },
      }
    : {};
  if (onClick) {
    return (
      <motion.button
        type="button"
        className={cls}
        data-glow={glow}
        aria-label={label}
        aria-disabled={dimmed || undefined}
        aria-pressed={pressed}
        onClick={onClick}
        {...holding}
        layout
        {...anim}
      >
        {img}
      </motion.button>
    );
  }
  if (onInfo) {
    return (
      <motion.button
        type="button"
        className={`${cls} info`}
        data-glow={glow}
        aria-label={label}
        title="Show its rule"
        onClick={onInfo}
        {...anim}
      >
        {img}
      </motion.button>
    );
  }
  return (
    <motion.div className={cls} data-glow={glow} role="img" aria-label={label} {...anim}>
      {img}
    </motion.div>
  );
}
