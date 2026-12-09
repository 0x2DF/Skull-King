import { useState, type KeyboardEvent } from 'react';
import { cardKind, type CardId } from '@skull-king/engine';
import { useStore } from '../state/store.ts';
import { CardView } from './CardView.tsx';

export function Hand() {
  const game = useStore((s) => s.view?.game);
  const send = useStore((s) => s.send);
  const [pickTigress, setPickTigress] = useState<CardId | null>(null);
  if (!game || game.viewer === 'spectator') return null;

  const myTurn = game.phase.t === 'playing' && game.phase.turn === game.viewer;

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
    <div className="hand" role="group" aria-label="Your hand" onKeyDown={onKey}>
      {game.hand.map((c) => (
        <CardView
          key={c}
          card={c}
          dimmed={!myTurn || !game.legal.includes(c)}
          onClick={() => play(c)}
        />
      ))}
      {pickTigress !== null && (
        <div className="modal" role="dialog" aria-label="Play the Tigress as">
          <div className="modal-body">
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
          </div>
        </div>
      )}
    </div>
  );
}
