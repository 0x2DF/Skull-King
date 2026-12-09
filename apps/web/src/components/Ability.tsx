import { useState } from 'react';
import type { CardId, GameView } from '@skull-king/engine';
import { useStore } from '../state/store.ts';
import { CardView } from './CardView.tsx';

const nameOf = (g: GameView, seat: number) => g.seats[seat]?.name ?? `Seat ${seat + 1}`;

function Bendt({ g }: { g: GameView }) {
  const send = useStore((s) => s.send);
  const [picked, setPicked] = useState<CardId[]>([]);
  const toggle = (c: CardId) =>
    setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : p.length < 2 ? [...p, c] : p));
  return (
    <>
      <h3>Bendt the Bandit</h3>
      <p className="muted">You drew two cards (marked). Discard any two cards from your hand.</p>
      <div className="hand" role="group" aria-label="Choose two cards to discard">
        {g.hand.map((c) => (
          <CardView
            key={c}
            card={c}
            highlight={g.drawn.includes(c)}
            dimmed={picked.length === 2 && !picked.includes(c)}
            onClick={() => toggle(c)}
          />
        ))}
      </div>
      <p className="status">Discarding {picked.length} / 2</p>
      <button
        className="btn primary"
        disabled={picked.length !== 2}
        onClick={() =>
          send('ability', {
            payload: { ability: 'bendt', discard: [picked[0] as CardId, picked[1] as CardId] },
          })
        }
      >
        Discard
      </button>
    </>
  );
}

/** Cannonball/Grapeshot, wagers, and the pirate abilities, for whoever the game is waiting on. */
export function AbilityPanel({ g }: { g: GameView }) {
  const send = useStore((s) => s.send);
  const me = g.viewer;
  if (me === 'spectator') return null;
  const p = g.phase;

  if (p.t === 'cannon') {
    if (g.hasLoaded[me]) {
      const waiting = g.seats.filter((_, i) => !g.hasLoaded[i]).map((s) => s.name);
      return <p className="status">Waiting for {waiting.join(', ')}…</p>;
    }
    return (
      <div className="modal" role="dialog" aria-label="Load the cannons">
        <div className="modal-body">
          <h3>Load the cannons</h3>
          <p className="muted">
            Grapeshot is standard scoring. Cannonball pays 15 per card dealt on an exact bid and
            nothing otherwise.
          </p>
          <div className="row">
            <button className="btn" onClick={() => send('cannon', { load: 'grapeshot' })}>
              Grapeshot
            </button>
            <button className="btn" onClick={() => send('cannon', { load: 'cannonball' })}>
              Cannonball
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (p.t !== 'ability' && p.t !== 'wager' && p.t !== 'bidAdjust') return null;
  if (p.actor !== me) {
    return <p className="status">{nameOf(g, p.actor)} is using a pirate ability…</p>;
  }

  return (
    <div className="modal" role="dialog" aria-label="Pirate ability">
      <div className="modal-body">
        {p.t === 'wager' && (
          <>
            <h3>Rascal of Roatán</h3>
            <p className="muted">Bet points on your bid: win them if exact, lose them if not.</p>
            <div className="row">
              {([0, 10, 20] as const).map((amount) => (
                <button key={amount} className="btn" onClick={() => send('wager', { amount })}>
                  {amount}
                </button>
              ))}
            </div>
          </>
        )}
        {p.t === 'bidAdjust' && (
          <>
            <h3>Harry the Giant</h3>
            <p className="muted">Your bid is {g.bids[me]}. Change it by one, or keep it.</p>
            <div className="row">
              {([-1, 0, 1] as const).map((delta) => {
                const bid = (g.bids[me] ?? 0) + delta;
                return (
                  <button
                    key={delta}
                    className="btn"
                    disabled={bid < 0 || bid > (g.handCounts[me] ?? 0)}
                    onClick={() => send('ability', { payload: { ability: 'harry', delta } })}
                  >
                    {delta === 0 ? 'Keep' : delta > 0 ? '+1' : '−1'}
                  </button>
                );
              })}
            </div>
          </>
        )}
        {p.t === 'ability' && p.ability === 'rosie' && (
          <>
            <h3>Rosie D’Laney</h3>
            <p className="muted">Choose who leads the next trick.</p>
            <div className="row wrap">
              {g.seats.map((s, leader) => (
                <button
                  key={leader}
                  className="btn"
                  onClick={() => send('ability', { payload: { ability: 'rosie', leader } })}
                >
                  {s.name}
                  {leader === me ? ' (you)' : ''}
                </button>
              ))}
            </div>
          </>
        )}
        {p.t === 'ability' && p.ability === 'juanita' && (
          <>
            <h3>Juanita Jade</h3>
            <p className="muted">These cards were not dealt this round:</p>
            <div className="hand" role="group" aria-label="Undealt cards">
              {(g.peek ?? []).map((c) => (
                <CardView key={c} card={c} small />
              ))}
            </div>
            <button
              className="btn primary"
              onClick={() => send('ability', { payload: { ability: 'juanita' } })}
            >
              Done
            </button>
          </>
        )}
        {p.t === 'ability' && p.ability === 'bendt' && <Bendt g={g} />}
      </div>
    </div>
  );
}
