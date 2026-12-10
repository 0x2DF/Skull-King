import type { GameView } from '@skull-king/engine';
import { useStore } from '../state/store.ts';
import { Modal } from './Modal.tsx';
import { Portrait } from './Portrait.tsx';

export function RoundSummary({ g }: { g: GameView }) {
  const members = useStore((s) => s.view?.members);
  const r = g.history[g.history.length - 1];
  if (!r) return null;
  return (
    <Modal label="Round summary">
      <h2>Round {r.round + 1} scores</h2>
      <div className="scroll-x">
        <table className="scores">
          <thead>
            <tr>
              <th>Player</th>
              <th>Bid</th>
              <th>Won</th>
              <th>Base</th>
              <th>Bonus</th>
              <th>Wager</th>
              <th>Round</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {r.seats.map((s, i) => (
              <tr key={i} className={s.bid === s.won ? 'hit' : 'miss'}>
                <td>
                  <span className="player-cell">
                    <Portrait avatar={members?.find((m) => m.id === g.seats[i]?.id)?.avatar} />
                    {g.seats[i]?.name}
                  </span>
                </td>
                <td>{s.bid}</td>
                <td>{s.won}</td>
                <td>{s.base}</td>
                <td>{s.bonus}</td>
                <td>{s.wager}</td>
                <td>{s.total >= 0 ? `+${s.total}` : s.total}</td>
                <td>
                  <strong>{g.scores[i]}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">
        {r.round + 1 < g.config.handSizes.length
          ? 'The next round starts shortly…'
          : 'That was the last round. Final scores are coming up…'}
      </p>
    </Modal>
  );
}
