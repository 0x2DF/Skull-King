import { useCallback, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { cardKind, type CardId } from '@skull-king/engine';
import { useStore } from '../state/store.ts';
import { useGameKeys } from '../hooks.ts';
import { CardView } from './CardView.tsx';
import { Modal } from './Modal.tsx';

export function Hand({ held = false }: { held?: boolean }) {
  const game = useStore((s) => s.view?.game);
  const send = useStore((s) => s.send);
  const [pickTigress, setPickTigress] = useState<CardId | null>(null);
  const hand = useRef<HTMLDivElement>(null);
  // With nothing focused, an arrow key jumps into the hand.
  useGameKeys(
    useCallback((e) => {
      if (e.target !== document.body || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      const cards = [...(hand.current?.querySelectorAll<HTMLButtonElement>('button.card') ?? [])];
      const playable = cards.filter((c) => !c.classList.contains('dimmed'));
      const list = playable.length ? playable : cards;
      list[e.key === 'ArrowRight' ? 0 : list.length - 1]?.focus();
      e.preventDefault();
    }, []),
  );
  if (!game || game.viewer === 'spectator') return null;

  const myTurn = !held && game.phase.t === 'playing' && game.phase.turn === game.viewer;

  const play = (card: CardId) => {
    if (!myTurn || !game.legal.includes(card)) return;
    if (cardKind(card).kind === 'tigress') return setPickTigress(card);
    send('play', { card });
  };

  // Left/Right move between cards; Enter or Space (native button) plays the focused card.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button.card')];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = items[(i + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length];
    next?.focus();
    e.preventDefault();
  };

  return (
    <>
      <div
        className={`hand fan ${myTurn ? 'turn' : 'waiting'}`}
        ref={hand}
        role="group"
        aria-label="Your hand"
        onKeyDown={onKey}
      >
        {game.hand.map((c, i) => (
          <div
            className="hand-slot"
            key={c}
            // Distance from the middle of the hand, which sets the tilt of the fan.
            style={{ '--off': i - (game.hand.length - 1) / 2 } as CSSProperties}
          >
            <CardView
              card={c}
              dimmed={!myTurn || !game.legal.includes(c)}
              onClick={() => play(c)}
            />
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
