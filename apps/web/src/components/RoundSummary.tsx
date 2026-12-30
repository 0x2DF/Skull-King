import type { GameView } from '@skull-king/engine';
import { SCOREBOARD_MS, seatDeadline } from '../hooks.ts';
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
    case 'choice':
    case 'look':
      return p.actor === me ? 'Your card is waiting for a choice!' : null;
    case 'swap':
      return seatDeadline(g, me) !== null ? 'Time to pick a card to swap!' : null;
    default:
      return null;
  }
}

export const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** The finished round's scores, leader first. The game carries on underneath: closing it is up to the player. */
export function RoundSummary({ g, onClose }: { g: GameView; onClose: () => void }) {
  const members = useStore((s) => s.view?.members);
  const r = g.history[g.history.length - 1];
  if (!r) return null;
  const rows = r.seats
    .map((s, seat) => ({ ...g.seats[seat], seat, score: g.scores[seat] ?? 0, s }))
    .sort((a, b) => b.score - a.score);
  const move = g.round > r.round ? yourMove(g) : null;
  return (
    <Modal label="Round summary" onClose={onClose} tapToClose>
      <h2 className="round-title">Round {r.round + 1} scores</h2>
      <table className="round-scores">
        <thead>
          <tr>
            <th>Player</th>
            <th>Bid/Won</th>
            <th>Round</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ id, name, seat, score, s }) => (
            <tr
              key={seat}
              className={`${s.bid === s.won ? 'hit' : 'miss'} ${seat === g.viewer ? 'me' : ''}`}
            >
              <td>
                <span className="round-player">
                  <Portrait avatar={members?.find((m) => m.id === id)?.avatar} />
                  <span>
                    <span className="round-name">{name}</span>
                    {/* What the round's points hold besides the bid itself. */}
                    {(s.bonus !== 0 || s.wager !== 0 || s.bottle) && (
                      <span className="round-extra">
                        {[
                          s.bonus !== 0 && `bonus ${signed(s.bonus)}`,
                          s.wager !== 0 && `wager ${signed(s.wager)}`,
                          s.bottle && 'saved by a Message in a Bottle',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                  </span>
                </span>
              </td>
              <td>
                {s.bid} / {s.won}
              </td>
              <td>{signed(s.total)}</td>
              <td>{score}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={`round-status ${move ? 'your-move' : 'muted'}`} role="status">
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
