import type { GameView } from '@skull-king/engine';
import type { Avatar } from '@skull-king/protocol';
import { Portrait } from './Portrait.tsx';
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

/** The gap between point markers: 1, 2 or 5 times a power of ten, for about five of them. */
function pointStep(span: number): number {
  const rough = Math.max(10, span / 5);
  const power = 10 ** Math.floor(Math.log10(rough));
  return power * ([1, 2, 5].find((m) => m * power >= rough) ?? 10);
}

export function ScoreChart({
  g,
  avatars,
}: {
  g: Pick<GameView, 'history' | 'seats'>;
  /** The players' faces by seat, where known (a replay records none). */
  avatars?: (Avatar | undefined)[];
}) {
  const W = 520;
  const H = 260;
  // Room for the markers and the axis names.
  const left = 52;
  const right = 14;
  const top = 12;
  const bottom = 40;
  const rounds = g.history.length;
  const series = g.seats.map((_, seat) => {
    let sum = 0;
    return [0, ...g.history.map((r) => (sum += r.seats[seat]?.total ?? 0))];
  });
  const all = series.flat();
  const lowest = Math.min(0, ...all);
  const highest = Math.max(0, ...all);
  const step = pointStep(highest - lowest);
  const min = Math.floor(lowest / step) * step;
  const max = Math.max(min + step, Math.ceil(highest / step) * step);
  const points = Array.from(
    { length: Math.round((max - min) / step) + 1 },
    (_, i) => min + i * step,
  );
  const x = (i: number) => left + (i * (W - left - right)) / Math.max(1, rounds);
  const y = (v: number) => H - bottom - ((v - min) * (H - top - bottom)) / (max - min);
  return (
    <figure className="chart-figure">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Score by round" className="chart">
        <g stroke="currentColor">
          {points.map((v) => (
            <line
              key={v}
              x1={left - 4}
              x2={W - right}
              y1={y(v)}
              y2={y(v)}
              opacity={v === 0 ? 0.5 : 0.15}
            />
          ))}
          {series[0]?.map((_, r) => (
            <line key={r} x1={x(r)} x2={x(r)} y1={H - bottom} y2={H - bottom + 4} opacity={0.5} />
          ))}
          <line x1={left} x2={left} y1={top} y2={H - bottom} opacity={0.5} />
          <line x1={left} x2={W - right} y1={H - bottom} y2={H - bottom} opacity={0.5} />
        </g>
        <g fill="currentColor" fontSize={11}>
          {points.map((v) => (
            <text key={v} className="point-marker" x={left - 8} y={y(v) + 4} textAnchor="end">
              {v}
            </text>
          ))}
          {series[0]?.map((_, r) => (
            <text key={r} className="round-marker" x={x(r)} y={H - bottom + 16} textAnchor="middle">
              {r}
            </text>
          ))}
          <text x={(left + W - right) / 2} y={H - 6} textAnchor="middle">
            Round
          </text>
          <text
            transform={`translate(12 ${(top + H - bottom) / 2}) rotate(-90)`}
            textAnchor="middle"
          >
            Points
          </text>
        </g>
        {series.map((s, i) => (
          <polyline
            key={i}
            fill="none"
            stroke={COLORS[i % COLORS.length]}
            strokeWidth={2.5}
            points={s.map((v, r) => `${x(r)},${y(v)}`).join(' ')}
          />
        ))}
      </svg>
      <figcaption className="legend">
        {g.seats.map((s, i) => (
          <span key={i}>
            <span
              className="swatch"
              style={{ background: COLORS[i % COLORS.length] }}
              aria-hidden
            />
            {avatars?.[i] && <Portrait avatar={avatars[i]} />}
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
  const solo = useStore((s) => s.solo);
  const g = view?.game;
  if (!view || !g) return null;
  const avatars = g.seats.map((s) => view.members.find((m) => m.id === s.id)?.avatar);
  const order = g.seats
    .map((s, i) => ({ name: s.name, score: g.scores[i] ?? 0, rank: g.ranks?.[i] ?? 0, i }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i);
  return (
    <main className="final">
      <h1>Score board</h1>
      <ol className="ranking">
        {order.map((p) => (
          <li key={p.i} className={p.rank === 1 ? 'winner' : ''}>
            <span className="rank">{p.rank === 1 ? '🏆' : p.rank}</span>
            <span
              className="swatch"
              style={{ background: COLORS[p.i % COLORS.length] }}
              aria-hidden
            />
            <Portrait avatar={avatars[p.i]} />
            <span className="name">{p.name}</span>
            <strong>{p.score}</strong>
          </li>
        ))}
      </ol>
      <ScoreChart g={g} avatars={avatars} />
      <Stats seats={g.seats} history={g.history} />
      <div className="row">
        {view.replayId && !solo && (
          <a className="btn" href={`#replay=${view.replayId}`}>
            Watch the replay
          </a>
        )}
        <button className="btn primary" onClick={leave}>
          {solo ? 'New game' : 'Back to home'}
        </button>
      </div>
    </main>
  );
}
