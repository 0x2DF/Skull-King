import { MotionConfig, motion } from 'framer-motion';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  baseScore,
  cardKind,
  legalPlaysFor,
  resolveTrick,
  trickBonuses,
  type CardId,
  type PlayedCard,
} from '@skull-king/engine';
import { PIRATE_SKILLS } from '../cardRules.ts';
import { artUrl, cardLabel } from '../cards.ts';
import { CREW, LESSONS, type LessonTrick, type Scene } from '../lessons.ts';
import { CardView } from './CardView.tsx';
import { Icon } from './Icon.tsx';
import { Portrait } from './Portrait.tsx';

const CARD_MS = 900;
/** Long enough to read why a trick was won before the next one. */
const READ_MS = 3200;

/** Steps through a scene, `delays[i]` being how long step i stays. The last step stays for good. */
function useSteps(delays: number[]): number {
  const [step, setStep] = useState(0);
  const last = step >= delays.length - 1;
  const delay = delays[step];
  useEffect(() => {
    if (last) return;
    const id = setTimeout(() => setStep(step + 1), delay);
    return () => clearTimeout(id);
  }, [step, last, delay]);
  return step;
}

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const who = (seat: number) => CREW[seat as 0 | 1 | 2];

function Player({ seat, children }: { seat: number; children: ReactNode }) {
  return (
    <div className="lesson-player">
      {children}
      <span className="lesson-name">
        <Portrait avatar={who(seat).avatar} />
        {who(seat).name}
      </span>
    </div>
  );
}

/** What is happening, under the picture. Its place is kept while there is nothing to say. */
const Caption = ({ children }: { children?: ReactNode }) => (
  <p className="lesson-caption" aria-live="polite">
    <span>{children}</span>
  </p>
);

/** The cards of one trick, as far as they have been played. */
function Plays({ plays, winner }: { plays: PlayedCard[]; winner: number | null }) {
  return (
    <div className="lesson-trick">
      {plays.map((p, i) => (
        <Player key={p.seat} seat={p.seat}>
          <CardView
            card={p.card}
            {...(p.as && { as: p.as })}
            highlight={winner === i}
            from={{ x: 0, y: -90 }}
          />
        </Player>
      ))}
    </div>
  );
}

function Tricks({ tricks, bonus = false }: { tricks: LessonTrick[]; bonus?: boolean }) {
  // Each trick: its cards one by one, then the result.
  const steps = tricks.flatMap(({ plays }, at) => [
    ...plays.map((_, i) => ({ at, shown: i + 1, done: false })),
    { at, shown: plays.length, done: true },
  ]);
  const { at, shown, done } = steps[
    useSteps(steps.map((s) => (s.done ? READ_MS : CARD_MS)))
  ] as (typeof steps)[number];
  const { plays, why } = tricks[at] as LessonTrick;
  const index = resolveTrick(plays, CREW.length);
  const winner = index === null ? null : (plays[index] as PlayedCard).seat;
  const points = trickBonuses({ leader: 1, plays, done: true, winner }, 0).reduce(
    (sum, b) => sum + b.points,
    0,
  );
  return (
    <>
      <Plays key={at} plays={plays.slice(0, shown)} winner={done ? index : null} />
      <Caption>
        {done && (
          <>
            <strong>
              {winner === null
                ? 'Nobody wins the trick.'
                : `${who(winner).name} ${winner === 0 ? 'win' : 'wins'} the trick.`}
              {bonus && points > 0 && <span className="lesson-gain"> {signed(points)}</span>}
            </strong>{' '}
            {why}
          </>
        )}
      </Caption>
    </>
  );
}

function Deal({ rounds }: { rounds: number[] }) {
  const step = useSteps(rounds.map(() => 1500));
  const cards = rounds[step] as number;
  return (
    <>
      <div className="lesson-trick">
        {[1, 2, 0].map((seat) => (
          <Player key={seat} seat={seat}>
            <div className="lesson-hand">
              {Array.from({ length: cards }, (_, i) => (
                <CardView key={`${step}-${i}`} faceDown small from={{ x: 0, y: -120 }} />
              ))}
            </div>
          </Player>
        ))}
      </div>
      <Caption>
        <strong>Round {step + 1}:</strong> {cards} {cards === 1 ? 'card' : 'cards'} each
        {step === rounds.length - 1 && ', and so on up to ten'}
      </Caption>
    </>
  );
}

function Bids({ bids }: { bids: number[] }) {
  const step = useSteps([1000, 1800, 0]);
  return (
    <>
      <div className="lesson-trick">
        {[1, 2, 0].map((seat) => (
          <Player key={seat} seat={seat}>
            <motion.span
              key={step === 2 ? 'open' : 'secret'}
              className="lesson-coin"
              initial={{ rotateY: 90 }}
              animate={{ rotateY: 0 }}
            >
              {step === 0 ? '…' : step === 1 ? '?' : bids[seat]}
            </motion.span>
          </Player>
        ))}
      </div>
      <Caption>
        {step === 0
          ? 'Everyone is thinking…'
          : step === 1
            ? 'The bids are in, still hidden.'
            : 'All shown at once! Now win exactly that many tricks.'}
      </Caption>
    </>
  );
}

function Scores({ rounds }: { rounds: { bid: number; won: number; dealt: number }[] }) {
  // Each round: the bid, its tricks one by one, then the points.
  const steps = rounds.flatMap((r, at) => [
    ...Array.from({ length: r.won + 1 }, (_, won) => ({ at, won, done: false })),
    { at, won: r.won, done: true },
  ]);
  const { at, won, done } = steps[
    useSteps(steps.map((s) => (s.done ? READ_MS : CARD_MS)))
  ] as (typeof steps)[number];
  const r = rounds[at] as (typeof rounds)[number];
  const points = baseScore(r.bid, r.won, r.dealt);
  const off = Math.abs(r.won - r.bid);
  return (
    <>
      <div className="lesson-score" key={at}>
        <span className="lesson-label">Bid</span>
        <span className="lesson-coin">{r.bid}</span>
        <span className="lesson-label">Won</span>
        <span className="lesson-marks">
          {Array.from({ length: Math.max(r.bid, won) }, (_, i) => (
            <span key={i} className={i >= won ? 'todo' : i >= r.bid ? 'over' : 'won'}>
              {i < won && <Icon name={i >= r.bid ? 'cross' : 'check'} />}
            </span>
          ))}
          {r.bid === 0 && won === 0 && '0'}
        </span>
        <span className={`lesson-points ${points > 0 ? 'good' : 'bad'}`}>
          {done && (
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }}>
              {signed(points)}
            </motion.span>
          )}
        </span>
      </div>
      <Caption>
        {done &&
          (r.bid === 0
            ? `${off ? 'You won a trick after all' : 'Not a single trick'}: ${signed(points / r.dealt)} for each of the ${r.dealt} cards dealt.`
            : off
              ? `${off} off: ${signed(points)} points.`
              : `Exactly right: ${r.bid} × 20 points.`)}
      </Caption>
    </>
  );
}

function Try({ plays, hand }: { plays: PlayedCard[]; hand: CardId[] }) {
  const [picked, setPicked] = useState<CardId | null>(null);
  const legal = legalPlaysFor(hand, plays);
  const allowed = picked !== null && legal.includes(picked);
  const lead = cardLabel((plays[0] as PlayedCard).card).replace(/ \d+$/, '');
  return (
    <>
      <div className="lesson-try">
        <Plays plays={plays} winner={null} />
        <div className="lesson-choices" role="group" aria-label="Your cards">
          {hand.map((c) => (
            <CardView
              key={c}
              card={c}
              highlight={allowed && picked === c}
              dimmed={picked === c && !allowed}
              onClick={() => setPicked(c)}
            />
          ))}
        </div>
      </div>
      <Caption>
        {picked !== null && (
          <>
            <strong>{allowed ? 'Yes!' : 'No.'}</strong>{' '}
            {!allowed
              ? `You hold a ${lead}, so you can’t play another suit.`
              : cardKind(picked).kind === 'number'
                ? `It follows the ${lead} that was led.`
                : 'Special cards may always be played.'}
          </>
        )}
      </Caption>
    </>
  );
}

function Skills() {
  const step = useSteps(PIRATE_SKILLS.map(() => READ_MS));
  return (
    <>
      <div className="lesson-trick">
        {PIRATE_SKILLS.map((p, i) => (
          <motion.img
            key={p.id}
            className="lesson-pirate"
            src={artUrl(p.art[0] as number)}
            alt={p.name}
            animate={{ scale: i === step ? 1.25 : 0.9, opacity: i === step ? 1 : 0.5 }}
            style={{ zIndex: i === step ? 1 : 0 }}
          />
        ))}
      </div>
      <Caption>
        <strong>{PIRATE_SKILLS[step]?.name}:</strong> {PIRATE_SKILLS[step]?.effect}
      </Caption>
    </>
  );
}

function End({ cards }: { cards: CardId[] }) {
  return (
    <div className="lesson-fan">
      {cards.map((c, i) => {
        const off = i - (cards.length - 1) / 2;
        return (
          <motion.div
            key={c}
            initial={{ rotate: 0, x: '0%', y: 40, opacity: 0 }}
            animate={{ rotate: off * 9, x: `${off * 45}%`, y: off * off * 6, opacity: 1 }}
            transition={{ delay: i * 0.12 }}
          >
            <CardView card={c} />
          </motion.div>
        );
      })}
    </div>
  );
}

function Stage({ scene }: { scene: Scene }) {
  switch (scene.t) {
    case 'deal':
      return <Deal rounds={scene.rounds} />;
    case 'bids':
      return <Bids bids={scene.bids} />;
    case 'tricks':
      return <Tricks tricks={scene.tricks} bonus={scene.bonus ?? false} />;
    case 'try':
      return <Try plays={scene.plays} hand={scene.hand} />;
    case 'scores':
      return <Scores rounds={scene.rounds} />;
    case 'skills':
      return <Skills />;
    case 'end':
      return <End cards={scene.cards} />;
  }
}

/**
 * Teaches the game from nothing, one animated page at a time, for the title screen and the
 * Android app's menu. The Rules tab is the short version to look things up in.
 */
export function HowToPlay({ onClose }: { onClose: () => void }) {
  const [page, setPage] = useState(0);
  /** Counts replays, to start a scene over. */
  const [run, setRun] = useState(0);
  const lesson = LESSONS[page] as (typeof LESSONS)[number];
  const last = page === LESSONS.length - 1;
  const turn = useCallback(
    (by: number) => setPage((p) => Math.max(0, Math.min(LESSONS.length - 1, p + by))),
    [],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') turn(1);
      else if (e.key === 'ArrowLeft') turn(-1);
      else if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [turn, onClose]);
  const replays = lesson.scene.t !== 'try' && lesson.scene.t !== 'end';
  return (
    <MotionConfig reducedMotion="user">
      <main className="home how-to">
        <header className="row between">
          <span className="muted">
            How to play · {page + 1} / {LESSONS.length}
          </span>
          <button
            type="button"
            className="btn small ghost lesson-close"
            aria-label="Close"
            title="Close"
            onClick={onClose}
          >
            <Icon name="cross" />
          </button>
        </header>
        <div className="lesson-progress" aria-hidden="true">
          <span style={{ width: `${((page + 1) / LESSONS.length) * 100}%` }} />
        </div>
        <motion.section
          key={lesson.id}
          className="lesson"
          aria-label={lesson.title}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
        >
          <h1>{lesson.title}</h1>
          <p className="lesson-text">{lesson.text}</p>
          <div className="lesson-stage">
            <Stage key={run} scene={lesson.scene} />
            {replays && (
              <button
                type="button"
                className="lesson-replay"
                aria-label="Play again"
                title="Play again"
                onClick={() => setRun(run + 1)}
              >
                ↻
              </button>
            )}
          </div>
        </motion.section>
        <nav className="row lesson-nav" aria-label="Pages">
          <button type="button" className="btn" disabled={page === 0} onClick={() => turn(-1)}>
            Back
          </button>
          <button type="button" className="btn primary" onClick={last ? onClose : () => turn(1)}>
            {last ? 'Done' : 'Next'}
          </button>
        </nav>
      </main>
    </MotionConfig>
  );
}
