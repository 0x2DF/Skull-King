import type { RoundResult, Seat } from '@skull-king/engine';
import { gameStats } from '../stats.ts';

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export function Stats({ seats, history }: { seats: Seat[]; history: RoundResult[] }) {
  const stats = gameStats(history, seats.length);
  return (
    <div className="scroll-x">
      <table className="scores" aria-label="Game statistics">
        <thead>
          <tr>
            <th>Player</th>
            <th>Bids hit</th>
            <th>Zero bids</th>
            <th>Tricks</th>
            <th>Bonus</th>
            <th>Best round</th>
            <th>Worst round</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((s, i) => (
            <tr key={i}>
              <td>{seats[i]?.name}</td>
              <td>
                {s.exact} / {s.rounds}
              </td>
              <td>{s.zeroBids ? `${s.zeroMade} / ${s.zeroBids}` : '—'}</td>
              <td>{s.tricks}</td>
              <td>{s.bonus}</td>
              <td>{signed(s.best)}</td>
              <td>{signed(s.worst)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
