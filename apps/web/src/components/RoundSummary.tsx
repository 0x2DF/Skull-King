import type { GameView } from '@skull-king/engine';
import { SCOREBOARD_MS } from '../hooks.ts';
import { useStore } from '../state/store.ts';
import { Modal } from './Modal.tsx';
import { Portrait } from './Portrait.tsx';

/** What the game is waiting for you to do, as the scoreboard covers the table that says so. */
export function yourMove(g: GameView): string | null {
  const me = g.viewer;
  if (me === 'spectator') return null;
  const p = g.phase;
  switch (p.t) {
    case 'bidding':
      return g.hasBid[me] ? null : 'Time to bid!';
    case 'cannon':
      return g.hasLoaded[me] ? null : 'Time to load the cannons!';
    case 'playing':
      return p.turn === me ? 'Your turn to play a card!' : null;
    case 'ability':
    case 'wager':
    case 'bidAdjust':
      return p.actor === me ? 'Your pirate’s skill is waiting!' : null;
    default:
      return null;
  }
}

/** The finished round's scores. The game carries on underneath: closing it is up to the player. */
export function RoundSummary({ g, onClose }: { g: GameView; onClose: () => void }) {
  const members = useStore((s) => s.view?.members);
  const r = g.history[g.history.length - 1];
  if (!r) return null;
  const move = g.round > r.round ? yourMove(g) : null;
  return (
    <Modal label="Round summary" onClose={onClose} tapToClose>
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
      <p className={move ? 'your-move' : 'muted'} role="status">
        {move ??
          (g.round > r.round
            ? `Round ${g.round + 1} has started.`
            : r.round + 1 < g.config.handSizes.length
              ? 'The next round starts shortly…'
              : 'That was the last round. Final scores are coming up…')}
      </p>
      {/* No handler: a click anywhere closes the dialog, this button included. */}
      <button type="button" className="btn primary board-close">
        Continue
      </button>
      <div
        className="board-timer"
        style={{ animationDuration: `${SCOREBOARD_MS}ms` }}
        aria-hidden="true"
      />
    </Modal>
  );
}
