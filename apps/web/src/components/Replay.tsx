import { useEffect, useMemo, useState } from 'react';
import { resolveTrick, tricksWonBy, type GameState } from '@skull-king/engine';
import type { Replay as ReplayData } from '@skull-king/protocol';
import { buildFrames, type Frame } from '../replay.ts';
import { cardNote } from '../trickNotes.ts';
import { CardView } from './CardView.tsx';
import { ScoreChart } from './Final.tsx';
import { Stats } from './Stats.tsx';

const STEP_MS = 900;

function Board({ state }: { state: GameState }) {
  const trick = state.tricks.findLast((t) => t.plays.length > 0);
  const winning = trick ? resolveTrick(trick.plays) : null;
  return (
    <>
      <div className="replay-trick" aria-label="Current trick" role="group">
        {trick?.plays.map((p, i) => (
          <div className="trick-card" key={i}>
            <CardView
              card={p.card}
              {...(p.as && { as: p.as })}
              note={cardNote(state.seats, trick, i)}
              highlight={winning === i}
            />
            <span>{state.seats[p.seat]?.name}</span>
          </div>
        ))}
      </div>
      <ul className="replay-seats">
        {state.seats.map((s, seat) => (
          <li
            key={seat}
            className={state.phase.t === 'playing' && state.phase.turn === seat ? 'active' : ''}
          >
            <div className="replay-seat">
              <strong>{s.name}</strong>
              <span className="muted">
                bid {state.bids[seat] ?? '—'} · won {tricksWonBy(state.tricks, seat)} ·{' '}
                {state.scores[seat]} pts
              </span>
            </div>
            <div className="replay-hand" role="group" aria-label={`${s.name}'s hand`}>
              {state.hands[seat]?.map((c) => (
                <CardView key={c} card={c} small />
              ))}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function Player({ frames }: { frames: Frame[] }) {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const last = frames.length - 1;
  const running = playing && at < last;
  useEffect(() => {
    if (!running) return;
    const id = setTimeout(() => setAt((i) => Math.min(last, i + 1)), STEP_MS);
    return () => clearTimeout(id);
  }, [running, at, last]);

  const { state, lines } = frames[at] as Frame;
  /** First frame of each round, for the jump menu. */
  const starts = useMemo(
    () =>
      frames.flatMap((f, i) => (i === 0 || f.state.round !== frames[i - 1]?.state.round ? i : [])),
    [frames],
  );
  const go = (i: number) => {
    setPlaying(false);
    setAt(Math.max(0, Math.min(last, i)));
  };
  const end = frames[last] as Frame;

  return (
    <>
      <div className="row wrap replay-controls">
        <label>
          Round
          <select value={state.round} onChange={(e) => go(starts[Number(e.target.value)] ?? 0)}>
            {starts.map((_, r) => (
              <option key={r} value={r}>
                {r + 1}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" onClick={() => go(at - 1)} disabled={at === 0}>
          Previous
        </button>
        <button
          className="btn primary"
          onClick={() => {
            if (at === last) setAt(0);
            setPlaying(!running);
          }}
        >
          {running ? 'Pause' : 'Play'}
        </button>
        <button className="btn" onClick={() => go(at + 1)} disabled={at === last}>
          Next
        </button>
      </div>
      <input
        type="range"
        min={0}
        max={last}
        value={at}
        onChange={(e) => go(Number(e.target.value))}
        aria-label="Replay position"
        aria-valuetext={`Step ${at + 1} of ${frames.length}`}
      />
      <div className="replay-lines" aria-live="polite">
        {lines.map((l, i) => (
          <p key={i}>{l}</p>
        ))}
      </div>
      <Board state={state} />
      <h2>Game statistics</h2>
      <ScoreChart g={end.state} />
      <Stats seats={end.state.seats} history={end.state.history} />
    </>
  );
}

type Load = { t: 'loading' } | { t: 'error' } | { t: 'ready'; frames: Frame[] };

export function Replay({ id, onClose }: { id: string; onClose: () => void }) {
  const [load, setLoad] = useState<Load>({ t: 'loading' });
  useEffect(() => {
    let stale = false;
    fetch(`/api/replays/${encodeURIComponent(id)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`replay ${res.status}`);
        const frames = buildFrames((await res.json()) as ReplayData);
        if (!stale) setLoad(frames ? { t: 'ready', frames } : { t: 'error' });
      })
      .catch(() => {
        if (!stale) setLoad({ t: 'error' });
      });
    return () => {
      stale = true;
    };
  }, [id]);

  return (
    <main className="replay">
      <div className="row between">
        <h1>Replay</h1>
        <button className="btn ghost" onClick={onClose}>
          Close
        </button>
      </div>
      {load.t === 'loading' && <p role="status">Loading the replay…</p>}
      {load.t === 'error' && <p role="alert">This replay is not available.</p>}
      {load.t === 'ready' && <Player frames={load.frames} />}
    </main>
  );
}
