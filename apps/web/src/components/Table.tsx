import { AnimatePresence } from 'framer-motion';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  HIDDEN_CARD,
  isFoggy,
  resolveTrick,
  type CardId,
  type GameView,
  type Trick,
} from '@skull-king/engine';
import {
  BUBBLES,
  NARROW,
  TRICK_GAP as gap,
  bubbleSpot,
  flyFrom,
  flyFromTop,
  seatColumns,
  seatPosition,
  trickCardWidth,
  trickGrid,
} from '../layout.ts';
import {
  HURRY_MS,
  seatDeadline,
  useGameKeys,
  useHurryCue,
  useMediaQuery,
  useRoundScores,
  useServerNow,
  useTrickDisplay,
} from '../hooks.ts';
import { tally, tricksWon } from '../progress.ts';
import { cardNote, trickNotes } from '../trickNotes.ts';
import { useStore, type ChatNotice } from '../state/store.ts';
import { CardIconsToggle, cardIconsOn } from './CardIconsToggle.tsx';
import { CardView } from './CardView.tsx';
import { AbilityPanel } from './Ability.tsx';
import { Hand } from './Hand.tsx';
import { Icon } from './Icon.tsx';
import { Modal } from './Modal.tsx';
import { Portrait } from './Portrait.tsx';
import { RoundSummary } from './RoundSummary.tsx';
import { CardRule } from './Rules.tsx';
import { Scoreboard } from './Scoreboard.tsx';
import { SidePanel, type Panel } from './SidePanel.tsx';
import { SoundToggle } from './SoundToggle.tsx';

/** The seat that leads the round's first trick: the one to the dealer's left. */
const starterOf = (g: GameView) => (g.dealer + 1) % g.seats.length;

/** The one seat ahead on points, or null while the top score is shared. */
const scoreLeader = (g: GameView) => {
  const top = Math.max(...g.scores);
  return g.scores.indexOf(top) === g.scores.lastIndexOf(top) ? g.scores.indexOf(top) : null;
};

interface SeatProps {
  g: GameView;
  seat: number;
  rel: number;
  /** Whether this seat opens the trick on the table. */
  leads: boolean;
  /** What this player just said, if there is room to show it here. */
  says: ChatNotice | null;
  onChat: () => void;
}

function SeatBadge({ g, seat, rel, leads, says, onChat }: SeatProps) {
  const members = useStore((s) => s.view?.members);
  const paused = useStore((s) => s.view?.paused);
  const now = useServerNow();
  const n = g.seats.length;
  const pos = seatPosition(rel, n);
  const spot = bubbleSpot(rel, n);
  const me = seat === g.viewer;
  const member = members?.find((m) => m.id === g.seats[seat]?.id);
  const phase = g.phase;
  const deadline = seatDeadline(g, seat);
  const active = deadline !== null;
  const t = g.config.timeouts;
  const total = phase.t === 'bidding' ? t.bidMs : phase.t === 'playing' ? t.playMs : t.abilityMs;
  const left = active ? Math.max(0, deadline - now) : 0;
  const frac = Math.min(1, left / total);
  const hurry = !paused && left > 0 && left <= HURRY_MS;
  const bid = g.bids[seat] ?? null;
  const won = tricksWon(g, seat);
  return (
    <div
      className={`seat ${active ? 'active' : ''} ${hurry ? 'hurry' : ''} ${me ? 'me' : ''}`}
      style={{ '--x': `${pos.x}%`, '--y': `${pos.y}%`, '--rel': rel } as CSSProperties}
      role="group"
      aria-label={`${g.seats[seat]?.name}${me ? ' (you)' : ''}`}
    >
      <div className="seat-face">
        <Portrait avatar={member?.avatar} />
        {seat === g.dealer && (
          <span className="chip dealer" title="Dealer">
            D
          </span>
        )}
        {leads && (
          <span className="seat-flag lead" role="img" aria-label="Leads this trick">
            lead
          </span>
        )}
        {seat === scoreLeader(g) && (
          <span className="seat-flag trophy" role="img" aria-label="Top score" title="Top score">
            🏆
          </span>
        )}
        <span className={`coin ${(g.scores[seat] ?? 0) < 0 ? 'debt' : ''}`} title="Score">
          {g.scores[seat]}
        </span>
      </div>
      <div className="seat-name">
        {g.seats[seat]?.name}
        {member?.bot && (
          <span className="chip bot" title={`Bot (${member.bot})`}>
            bot
          </span>
        )}
        {member && !member.connected && (
          <span className="away" title="Disconnected">
            {' '}
            ⚠
          </span>
        )}
      </div>
      <div className={`seat-stats ${tally(bid, won)}`}>
        {bid !== null ? (
          <>
            bid {bid} · won {won}
          </>
        ) : g.hasBid[seat] ? (
          'bid placed'
        ) : (
          'no bid yet'
        )}
      </div>
      {((g.wagers[seat] ?? 0) > 0 || g.loads[seat] === 'cannonball') && (
        <div className="seat-extra">
          {(g.wagers[seat] ?? 0) > 0 && `wager ${g.wagers[seat]}`}
          {g.loads[seat] === 'cannonball' && ' cannonball'}
        </div>
      )}
      {active && (
        <div
          className="timer"
          role="progressbar"
          aria-label="Time left"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(frac * 100)}
        >
          <div style={{ width: `${frac * 100}%` }} />
        </div>
      )}
      {says && (
        <button
          key={says.id}
          type="button"
          className={`bubble ${spot.side} ${spot.align}`}
          title="Open the chat"
          onClick={onChat}
        >
          <span>{says.line.text}</span>
        </button>
      )}
    </div>
  );
}

/** What was just said, along the foot of the table where there is no room for bubbles. */
function SaidLine({ notice, onChat }: { notice: ChatNotice; onChat: () => void }) {
  const { avatar, name, text } = notice.line;
  return (
    <button
      key={notice.id}
      type="button"
      className="said-line"
      title="Open the chat"
      onClick={onChat}
    >
      <Portrait avatar={avatar} />
      <span>
        <strong>{name}:</strong> {text}
      </span>
    </button>
  );
}

/** Who opens the round, shown until the first card is down. */
function RoundStarter({ g }: { g: GameView }) {
  const members = useStore((s) => s.view?.members);
  const seat = starterOf(g);
  const player = g.seats[seat];
  return (
    <div className="round-starter">
      <Portrait avatar={members?.find((m) => m.id === player?.id)?.avatar} />
      <span>
        {seat === g.viewer ? (
          <>
            <strong>You</strong> start this round
          </>
        ) : (
          <>
            <strong>{player?.name}</strong> starts this round
          </>
        )}
      </span>
    </div>
  );
}

function CenterTrick({
  g,
  trick,
  held,
  onInfo,
}: {
  g: GameView;
  trick: Trick | null;
  held: boolean;
  onInfo: (card: CardId) => void;
}) {
  const members = useStore((s) => s.view?.members);
  const n = g.seats.length;
  const me = g.viewer === 'spectator' ? 0 : g.viewer;
  // Face-down cards could still change everything, so nothing leads until they are turned over.
  const open = trick && trick.plays.length > 0 && (trick.done || !isFoggy(trick.plays));
  const winIdx = open ? resolveTrick(trick.plays, n) : null;
  const notes = held && trick ? trickNotes(g, trick) : [];
  const narrow = useMediaQuery(NARROW);
  const fly = narrow ? flyFromTop : flyFrom;
  const { cols, rows } = trickGrid(n);
  const ref = useRef<HTMLDivElement>(null);
  const [cardW, setCardW] = useState<number | null>(null);
  // On a phone the table measures itself, so the grid never depends on the browser's CSS units.
  useLayoutEffect(() => {
    const room = ref.current?.parentElement;
    if (!narrow || !room) {
      setCardW(null);
      return;
    }
    const measure = () =>
      setCardW(
        trickCardWidth({ width: room.clientWidth, height: room.clientHeight }, { cols, rows }),
      );
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(room);
    return () => watch.disconnect();
  }, [narrow, cols, rows]);
  const plays = trick?.plays.length ?? 0;
  const cell = narrow && cardW !== null ? { w: cardW, h: (cardW * 430) / 300 } : null;
  const sized: CSSProperties | undefined = cell
    ? ({
        '--cols': cols,
        '--rows': rows,
        '--w': `${cell.w}px`,
        // Each card is placed by hand below: no wrapping or grid for a browser to get wrong.
        ...(plays > 0 && {
          display: 'block',
          width: cols * (cell.w + gap) - gap,
          height: rows * (cell.h + gap) - gap,
        }),
      } as CSSProperties)
    : undefined;
  const place = (i: number): CSSProperties | undefined =>
    cell && plays > 0
      ? {
          position: 'absolute',
          width: cell.w,
          left: (i % cols) * (cell.w + gap),
          top: Math.floor(i / cols) * (cell.h + gap),
        }
      : undefined;
  return (
    <div ref={ref} className={`trick ${n >= 6 ? 'crowd' : ''}`} style={sized} aria-live="polite">
      {!trick?.plays.length && (g.phase.t === 'bidding' || g.phase.t === 'playing') && (
        <div className="trick-empty">
          {g.tricks.length <= 1 && <RoundStarter g={g} />}
          {g.phase.t === 'bidding' ? 'Name your bid' : `Trick ${g.tricks.length || 1}`}
        </div>
      )}
      <AnimatePresence>
        {trick?.plays.map((p, i) => (
          <div
            className={`trick-card ${winIdx === i ? 'leading' : ''}`}
            style={place(i)}
            key={`${g.round}-${trick.leader}-${i}`}
          >
            <CardView
              {...(p.card === HIDDEN_CARD
                ? { faceDown: true }
                : { card: p.card, onInfo: () => onInfo(p.card) })}
              {...(p.as && { as: p.as })}
              note={cardNote(g.seats, trick, i)}
              highlight={winIdx === i}
              from={fly((p.seat - me + n) % n, n)}
            />
            <span className="trick-name">
              <Portrait avatar={members?.find((m) => m.id === g.seats[p.seat]?.id)?.avatar} />
              <span className="trick-who">{g.seats[p.seat]?.name}</span>
            </span>
          </div>
        ))}
      </AnimatePresence>
      {held && trick?.winner != null && (
        <div className="trick-winner">{g.seats[trick.winner]?.name} wins the trick</div>
      )}
      {notes.length > 0 && (
        <ul className="trick-notes">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** How long "1" waits for a "0" when 10 is a possible bid. */
const TWO_DIGIT_MS = 700;

function BidButtons({ max }: { max: number }) {
  const placeBid = useStore((s) => s.placeBid);
  const one = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(one.current ?? undefined), []);
  useGameKeys(
    useCallback(
      (e) => {
        if (!/^[0-9]$/.test(e.key) || e.repeat) return;
        let n = Number(e.key);
        if (one.current) {
          clearTimeout(one.current);
          one.current = null;
          if (n === 0) n = 10;
        } else if (n === 1 && max >= 10) {
          one.current = setTimeout(() => placeBid(1), TWO_DIGIT_MS);
          return;
        }
        if (n <= max) placeBid(n);
      },
      [max, placeBid],
    ),
  );
  return (
    <div className="bid-picker" role="group" aria-label="Place your bid">
      <p className="status">How many tricks will you win?</p>
      <div className="row wrap">
        {Array.from({ length: max + 1 }, (_, n) => (
          <button key={n} className="btn bid" onClick={() => placeBid(n)} aria-label={`Bid ${n}`}>
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

function BidPicker({ g }: { g: GameView }) {
  const me = g.viewer;
  if (me === 'spectator' || g.phase.t !== 'bidding') return null;
  if (g.hasBid[me]) {
    const waiting = g.seats.filter((_, i) => !g.hasBid[i]).map((s) => s.name);
    return <p className="status">Waiting for {waiting.join(', ') || 'everyone'}…</p>;
  }
  return <BidButtons max={g.handCounts[me] ?? 0} />;
}

/** Walk away mid-game. The server keeps the seat and plays it, so ask before leaving. */
function AbandonShip({ code }: { code: string }) {
  const leave = useStore((s) => s.leave);
  const solo = useStore((s) => s.solo);
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button
        className="btn small ghost abandon"
        aria-label="Abandon ship"
        title="Abandon ship"
        onClick={() => setAsking(true)}
      >
        <Icon name="door" />
        <span>Abandon ship</span>
      </button>
      {asking && (
        <Modal label="Abandon ship?" onClose={() => setAsking(false)}>
          <h3>Abandon ship?</h3>
          <p className="muted">
            {solo
              ? 'This game will be lost and you go back to an empty lobby.'
              : `Your turns will be played for you. While the game is running you can come back with room code ${code}.`}
          </p>
          <div className="row">
            <button className="btn" onClick={leave}>
              Leave the game
            </button>
            <button className="btn primary" onClick={() => setAsking(false)}>
              Stay aboard
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Single player: stop the clock and the bots until the player is ready. */
function PauseGame({ paused }: { paused: boolean }) {
  const setPaused = useStore((s) => s.setPaused);
  const resume = () => setPaused(false);
  return (
    <>
      <button
        className="btn small ghost pause-btn"
        aria-label="Pause"
        title="Pause"
        onClick={() => setPaused(true)}
      >
        <Icon name="pause" />
      </button>
      {paused && (
        <Modal label="Game paused" onClose={resume}>
          <h3>Game paused</h3>
          <p className="muted">The crew waits for you. Turn timers start over when you resume.</p>
          <div className="row">
            <button className="btn primary" onClick={resume}>
              Resume
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

export function Table() {
  const view = useStore((s) => s.view);
  const solo = useStore((s) => s.solo);
  const g = view?.game;
  const [cardIcons, setCardIcons] = useState(cardIconsOn);
  const { trick, held } = useTrickDisplay(g?.tricks ?? [], g?.round ?? 0);
  const [roundScores, closeRoundScores] = useRoundScores(g, { held, paused: !!view?.paused });
  useHurryCue(g, !!view?.paused);
  const notice = useStore((s) => s.notice);
  const roomy = useMediaQuery(BUBBLES);
  /** On narrow screens the panel starts folded away to leave room for the table. */
  const [panel, setPanel] = useState<Panel>({ tab: 'log', open: false });
  const openChat = () => setPanel({ tab: 'chat', open: true });
  const [scoreboard, setScoreboard] = useState(false);
  /** The card whose rule is open. */
  const [ruleCard, setRuleCard] = useState<CardId | null>(null);
  if (!view || !g) return null;
  const n = g.seats.length;
  const me = g.viewer === 'spectator' ? 0 : g.viewer;
  const grid = trickGrid(n);
  const layout = { '--seat-cols': seatColumns(n), '--cols': grid.cols, '--rows': grid.rows };
  // Nobody moves while a finished trick is still on the table.
  const myTurn = !held && g.phase.t === 'playing' && g.phase.turn === g.viewer;
  // Follows the trick being shown, so the flag moves on only when the cards are cleared.
  const lead = (trick ?? g.tricks[g.tricks.length - 1])?.leader ?? starterOf(g);
  // Someone without a seat, such as a spectator, has nowhere to hang a bubble.
  const speaker = notice ? g.seats.findIndex((s) => s.id === notice.line.from) : -1;
  const bubble = roomy && speaker !== -1;
  const status =
    g.phase.t === 'playing' && !held
      ? myTurn
        ? 'Your turn — play a card'
        : `${g.seats[g.phase.turn]?.name}'s turn`
      : '';

  return (
    <div className={`table-screen ${cardIcons ? '' : 'no-card-icons'}`}>
      <header className="topbar">
        <span className="wordmark">Skull King</span>
        <div className="voyage">
          <span className="voyage-label">
            Round {g.round + 1} / {g.config.handSizes.length}
          </span>
          {/* One mark per round, numbered with the cards it deals. */}
          <ol aria-hidden="true">
            {g.config.handSizes.map((cards, i) => (
              <li key={i} className={i < g.round ? 'past' : i === g.round ? 'now' : ''}>
                {cards}
              </li>
            ))}
          </ol>
        </div>
        <span className="row topbar-end">
          {!solo && <span className="room-tag">Room {view.code}</span>}
          {solo && <PauseGame paused={view.paused} />}
          <AbandonShip code={view.code} />
          <button
            type="button"
            className="btn small ghost scores-btn"
            aria-label="Scoreboard"
            title="Scoreboard"
            onClick={() => setScoreboard(true)}
          >
            <Icon name="scores" />
          </button>
          <CardIconsToggle on={cardIcons} onChange={setCardIcons} />
          <SoundToggle />
        </span>
      </header>
      {view.paused && !solo && (
        <div className="banner pause" role="status">
          Game paused — waiting for a player to return
        </div>
      )}
      <div className="main">
        <section className="felt" aria-label="Table">
          <div className="oval" style={layout as CSSProperties}>
            {/* Both wrappers only take shape on a phone; on wider screens they are not there. */}
            <div className="seats">
              {g.seats.map((_, seat) => (
                <SeatBadge
                  key={seat}
                  g={g}
                  seat={seat}
                  rel={(seat - me + n) % n}
                  leads={seat === lead}
                  says={bubble && seat === speaker ? notice : null}
                  onChat={openChat}
                />
              ))}
            </div>
            <div className="trick-area">
              <CenterTrick g={g} trick={trick} held={held} onInfo={setRuleCard} />
            </div>
            {notice && !bubble && <SaidLine notice={notice} onChat={openChat} />}
          </div>
          <p className="visually-hidden" aria-live="polite">
            {notice && `${notice.line.name} says: ${notice.line.text}`}
          </p>
          <div className={`dock ${myTurn ? 'mine' : ''}`}>
            {/* `hold`: on a phone the line keeps its room while empty, so the cards don't resize. */}
            <p
              className={`status ${myTurn ? 'mine' : ''} ${held || g.phase.t === 'playing' ? 'hold' : ''}`}
              role="status"
            >
              {status}
            </p>
            <BidPicker g={g} />
            {/* Its dialogs wait for the others to close, instead of taking focus from under them. */}
            {!held && !roundScores && !scoreboard && ruleCard === null && <AbilityPanel g={g} />}
            <Hand held={held} onInfo={setRuleCard} />
          </div>
        </section>
        <SidePanel panel={panel} onChange={setPanel} />
      </div>
      {roundScores ? (
        <RoundSummary
          key={g.history.length}
          g={g}
          onClose={() => {
            closeRoundScores();
            setScoreboard(false);
            setRuleCard(null);
          }}
        />
      ) : (
        <>
          {scoreboard && <Scoreboard g={g} onClose={() => setScoreboard(false)} />}
          {ruleCard !== null && <CardRule card={ruleCard} onClose={() => setRuleCard(null)} />}
        </>
      )}
    </div>
  );
}
