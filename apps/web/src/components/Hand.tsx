import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { cardKind, type CardId } from '@skull-king/engine';
import { useStore } from '../state/store.ts';
import { useGameKeys } from '../hooks.ts';
import { useSwipeFan } from '../swipeFan.ts';
import { CardView } from './CardView.tsx';
import { Modal } from './Modal.tsx';

/** A tap this soon after the bidding ends was still meant to read the card, not to play it. */
const READING_MS = 600;

export function Hand({
  held = false,
  onInfo,
}: {
  held?: boolean;
  /** Asks for a card's rule. */
  onInfo?: (card: CardId) => void;
}) {
  const game = useStore((s) => s.view?.game);
  const send = useStore((s) => s.send);
  const [pickTigress, setPickTigress] = useState<CardId | null>(null);
  const hand = useRef<HTMLDivElement>(null);
  const seated = game && game.viewer !== 'spectator';
  const fan = useSwipeFan(hand, seated ? game.hand.length : 0, game?.round ?? 0);
  const { centre } = fan;
  const focusCard = useCallback(
    (cards: HTMLButtonElement[], card: HTMLButtonElement | undefined) => {
      if (!card) return;
      // The fan brings the card to the middle itself; the browser would only nudge it into view.
      card.focus({ preventScroll: true });
      centre(cards.indexOf(card));
    },
    [centre],
  );
  // While bidding there is nothing to play, so a tap reads the card instead.
  const reading = game?.phase.t === 'bidding';
  const justRead = useRef(false);
  useEffect(() => {
    if (reading) {
      justRead.current = true;
      return;
    }
    const id = setTimeout(() => (justRead.current = false), READING_MS);
    return () => clearTimeout(id);
  }, [reading]);
  // With nothing focused, an arrow key jumps into the hand.
  useGameKeys(
    useCallback(
      (e) => {
        if (e.target !== document.body || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        const cards = [...(hand.current?.querySelectorAll<HTMLButtonElement>('button.card') ?? [])];
        const playable = cards.filter((c) => !c.classList.contains('dimmed'));
        const list = playable.length ? playable : cards;
        focusCard(cards, list[e.key === 'ArrowRight' ? 0 : list.length - 1]);
        e.preventDefault();
      },
      [focusCard],
    ),
  );
  if (!game || game.viewer === 'spectator') return null;

  const myTurn = !held && game.phase.t === 'playing' && game.phase.turn === game.viewer;

  const tap = (card: CardId) => {
    if (reading || justRead.current) return onInfo?.(card);
    if (!myTurn || !game.legal.includes(card)) return;
    if (cardKind(card).kind === 'tigress') return setPickTigress(card);
    send('play', { card });
  };

  // Left/Right move between cards; Enter or Space (native button) plays the focused card, and
  // ? shows its rule.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === '?') {
      const at = [...e.currentTarget.children].findIndex((s) => s.contains(document.activeElement));
      const card = game.hand[at];
      if (card !== undefined) onInfo?.(card);
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button.card')];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = items[(i + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length];
    focusCard(items, next);
    e.preventDefault();
  };

  return (
    <>
      <div
        className={`hand fan ${fan.swipe ? 'swipe' : ''} ${reading ? 'reading' : myTurn ? 'turn' : 'waiting'}`}
        ref={hand}
        role="group"
        aria-label="Your hand"
        onKeyDown={onKey}
        {...fan.handlers}
      >
        {game.hand.map((c, i) => (
          <div
            className="hand-slot"
            key={c}
            // Distance from the middle of the hand, which sets the tilt of the fan.
            style={{ '--off': i - (game.hand.length - 1) / 2 } as CSSProperties}
          >
            <div className="hand-pose">
              <CardView
                card={c}
                tag
                dimmed={!reading && (!myTurn || !game.legal.includes(c))}
                onClick={() => tap(c)}
                {...(onInfo && { onInfo: () => onInfo(c) })}
              />
            </div>
          </div>
        ))}
      </div>
      {pickTigress !== null && (
        <Modal label="Play the Tigress as" onClose={() => setPickTigress(null)}>
          <h3>Play the Tigress as…</h3>
          <div className="row">
            {(['pirate', 'escape'] as const).map((as) => (
              <button
                key={as}
                className="btn"
                onClick={() => {
                  send('play', { card: pickTigress, as });
                  setPickTigress(null);
                }}
              >
                {as === 'pirate' ? 'Pirate' : 'Escape'}
              </button>
            ))}
            <button className="btn ghost" onClick={() => setPickTigress(null)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
