import type { GameView } from '@skull-king/engine';
import { Stats } from './Stats.tsx';
import { useStore } from '../state/store.ts';

// Okabe–Ito palette: distinguishable for common colour-vision deficiencies.
const COLORS = [
  '#E69F00',
  '#56B4E9',
  '#009E73',
  '#F0E442',
  '#0072B2',
  '#D55E00',
  '#CC79A7',
  '#999999',
];

export function ScoreChart({ g }: { g: Pick<GameView, 'history' | 'seats'> }) {
  const W = 520;
  const H = 240;
  const pad = 32;
  const rounds = g.history.length;
  const series = g.seats.map((_, seat) => {
    let sum = 0;
    return [0, ...g.history.map((r) => (sum += r.seats[seat]?.total ?? 0))];
  });
  const all = series.flat();
  const min = Math.min(0, ...all);
  const max = Math.max(1, ...all);
  const x = (i: number) => pad + (i * (W - pad * 2)) / Math.max(1, rounds);
  const y = (v: number) => H - pad - ((v - min) * (H - pad * 2)) / (max - min);
  return (
    <figure className="chart-figure">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Score by round" className="chart">
        <line x1={pad} x2={W - pad} y1={y(0)} y2={y(0)} stroke="currentColor" opacity={0.3} />
        {series.map((s, i) => (
          <polyline
            key={i}
            fill="none"
            stroke={COLORS[i % COLORS.length]}
            strokeWidth={2.5}
            points={s.map((v, r) => `${x(r)},${y(v)}`).join(' ')}
          />
        ))}
        <text x={pad} y={14} fontSize={11} fill="currentColor">
          {max}
        </text>
        <text x={pad} y={H - 8} fontSize={11} fill="currentColor">
          {min}
        </text>
      </svg>
      <figcaption className="legend">
        {g.seats.map((s, i) => (
          <span key={i}>
            <span
              className="swatch"
              style={{ background: COLORS[i % COLORS.length] }}
              aria-hidden
            />
            {s.name}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

export function Final() {
  const view = useStore((s) => s.view);
  const leave = useStore((s) => s.leave);
  const g = view?.game;
  if (!view || !g) return null;
  const order = g.seats
    .map((s, i) => ({ name: s.name, score: g.scores[i] ?? 0, rank: g.ranks?.[i] ?? 0, i }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i);
  return (
    <main className="final">
      <h1>Final scores</h1>
      <ol className="ranking">
        {order.map((p) => (
          <li key={p.i} className={p.rank === 1 ? 'winner' : ''}>
            <span className="rank">{p.rank === 1 ? '🏆' : p.rank}</span>
            <span
              className="swatch"
              style={{ background: COLORS[p.i % COLORS.length] }}
              aria-hidden
            />
            <span className="name">{p.name}</span>
            <strong>{p.score}</strong>
          </li>
        ))}
      </ol>
      <ScoreChart g={g} />
      <Stats seats={g.seats} history={g.history} />
      <div className="row">
        {view.replayId && (
          <a className="btn" href={`#replay=${view.replayId}`}>
            Watch the replay
          </a>
        )}
        <button className="btn primary" onClick={leave}>
          Back to home
        </button>
      </div>
    </main>
  );
}
