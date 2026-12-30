import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { GameView } from '@skull-king/engine';
import { useStore } from '../state/store.ts';
import { Modal } from './Modal.tsx';
import { Portrait } from './Portrait.tsx';
import { signed, yourMove } from './RoundSummary.tsx';

/** Slides sideways when it has to, fading at the edge while there is more to see. */
function Slide({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const measure = () => {
    const el = ref.current;
    if (el) setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 1);
  };
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return (
    <div className={`slide ${more ? 'more' : ''}`}>
      <div className="scroll-x" ref={ref} onScroll={measure}>
        {children}
      </div>
    </div>
  );
}

/** The whole game so far, leader first: totals, then every finished round, newest first. */
export function Scoreboard({ g, onClose }: { g: GameView; onClose: () => void }) {
  const members = useStore((s) => s.view?.members);
  const seats = g.seats
    .map((s, seat) => ({ ...s, seat, score: g.scores[seat] ?? 0 }))
    .sort((a, b) => b.score - a.score);
  const rounds = [...g.history].reverse();
  const move = yourMove(g);
  return (
    <Modal label="Scoreboard" onClose={onClose} tapToClose>
      <h2>Scoreboard</h2>
      <Slide>
        <table className="scores board">
          <thead>
            <tr>
              <th>Player</th>
              <th>Total</th>
              {rounds.map((r) => (
                <th key={r.round}>
                  <abbr title={`Round ${r.round + 1}`}>R{r.round + 1}</abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {seats.map(({ id, name, seat, score }) => (
              <tr key={seat}>
                <td>
                  <span className="player-cell">
                    <Portrait avatar={members?.find((m) => m.id === id)?.avatar} />
                    <span>{name}</span>
                  </span>
                </td>
                <td>
                  <strong>{score}</strong>
                </td>
                {rounds.map((r) => {
                  const s = r.seats[seat];
                  if (!s) return <td key={r.round} />;
                  return (
                    <td key={r.round} className={s.bid === s.won ? 'hit' : 'miss'}>
                      {signed(s.total)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Slide>
      <p className={move ? 'your-move' : 'muted'} role="status">
        {move ?? (rounds.length ? 'The game carries on.' : 'No round has finished yet.')}
      </p>
      {/* No handler: a click anywhere closes the dialog, this button included. */}
      <button type="button" className="btn primary board-close">
        Back to the table
      </button>
    </Modal>
  );
}
