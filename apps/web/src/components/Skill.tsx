import type { ReactNode } from 'react';
import type { GameView } from '@skull-king/engine';
import type { Avatar } from '@skull-king/protocol';
import { HURRY_MS, seatDeadline, useServerNow } from '../hooks.ts';
import { tricksLeft, tricksWon } from '../progress.ts';
import { useStore } from '../state/store.ts';
import { CardView } from './CardView.tsx';
import { Modal } from './Modal.tsx';
import { Portrait } from './Portrait.tsx';

/** The time you have left to choose. The timer on your seat is behind the dialog. */
function TimeLeft({ g, seat }: { g: GameView; seat: number }) {
  const now = useServerNow();
  const paused = useStore((s) => s.view?.paused);
  const deadline = seatDeadline(g, seat);
  if (deadline === null) return null;
  const left = Math.max(0, deadline - now);
  const { abilityMs, playMs } = g.config.timeouts;
  const percent = Math.min(100, (left / (g.phase.t === 'playing' ? playMs : abilityMs)) * 100);
  const hurry = !paused && left > 0 && left <= HURRY_MS;
  return (
    <div className={`skill-time ${hurry ? 'hurry' : ''}`}>
      <div
        className="timer"
        role="progressbar"
        aria-label="Time left"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
      >
        <div style={{ width: `${percent}%` }} />
      </div>
      <span aria-hidden="true">{Math.ceil(left / 1000)} s</span>
    </div>
  );
}

/**
 * The dialog for a choice the game is waiting on: a face, what is being decided and the time left,
 * then the choice itself. On a phone it fills the screen, or with `sheet` only the foot of it.
 */
export function Skill({
  g,
  seat,
  face,
  title,
  line,
  footer,
  sheet = false,
  onClose,
  children,
}: {
  g: GameView;
  seat: number;
  /** Whoever asks: a character, or a card by its art. */
  face: Avatar | number;
  title: string;
  line: string;
  /** Stays in view when the choice itself has to scroll. */
  footer: ReactNode;
  /** Leave the table in sight on a phone, for a choice that depends on it. */
  sheet?: boolean;
  onClose?: () => void;
  children: ReactNode;
}) {
  return (
    <Modal label={title} className={sheet ? 'skill sheet' : 'skill'} {...(onClose && { onClose })}>
      <header className="skill-head">
        <Portrait {...(typeof face === 'number' ? { art: face } : { avatar: face })} />
        <div>
          <h3>{title}</h3>
          <p>{line}</p>
        </div>
      </header>
      <TimeLeft g={g} seat={seat} />
      <div className="skill-main">{children}</div>
      <footer className="skill-foot">{footer}</footer>
    </Modal>
  );
}

/** Your bid, tricks won and hand, for choices that depend on them. */
export function Standing({ g, seat }: { g: GameView; seat: number }) {
  const left = tricksLeft(g);
  return (
    <div className="skill-standing">
      <span>
        Bid <b>{g.bids[seat]}</b> · Won <b>{tricksWon(g, seat)}</b>
        <br />
        {left} {left === 1 ? 'trick' : 'tricks'} left
      </span>
      <div role="group" aria-label="Your hand">
        {g.hand.map((c) => (
          <span key={c}>
            <CardView card={c} />
          </span>
        ))}
      </div>
    </div>
  );
}
