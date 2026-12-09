import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store.ts';
import { Portrait } from './Portrait.tsx';

type Tab = 'log' | 'chat' | 'rules';

export function Chat() {
  const chat = useStore((s) => s.chat);
  const send = useStore((s) => s.send);
  const me = useStore((s) => s.view?.you.id);
  const members = useStore((s) => s.view?.members);
  const muted = useStore((s) => s.view?.you.muted ?? []);
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [chat.length]);
  return (
    <div className="chat">
      <details className="mutes">
        <summary>Mute players</summary>
        {members
          ?.filter((m) => m.id !== me)
          .map((m) => (
            <button
              key={m.id}
              className="btn small ghost"
              aria-pressed={muted.includes(m.id)}
              onClick={() => send('mute', { playerId: m.id, muted: !muted.includes(m.id) })}
            >
              {muted.includes(m.id) ? 'Unmute' : 'Mute'} {m.name}
            </button>
          ))}
      </details>
      <div className="lines" aria-live="polite">
        {chat.map((c, i) => (
          // Rendered as text only: never as HTML.
          <p key={i} className={c.from === me ? 'mine' : ''}>
            <Portrait avatar={members?.find((m) => m.id === c.from)?.avatar ?? c.avatar} />
            <span>
              <strong>{c.name}:</strong> {c.text}
            </span>
          </p>
        ))}
        <div ref={end} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send('chat', { text: text.trim().slice(0, 200) });
          setText('');
        }}
      >
        <input
          value={text}
          maxLength={200}
          onChange={(e) => setText(e.target.value)}
          placeholder="Say something…"
          aria-label="Chat message"
        />
        <button className="btn" type="submit">
          Send
        </button>
      </form>
    </div>
  );
}

export function Rules() {
  return (
    <div className="rules">
      <h4>Each round</h4>
      <p>
        Everyone bids how many tricks they will win, then you play tricks. Follow the led suit if
        you can; special cards can always be played.
      </p>
      <h4>Winning a trick</h4>
      <p>
        Jolly Roger (black) beats other suits; otherwise the highest card of the led suit wins.
        Pirates beat numbers, the Skull King beats pirates, mermaids beat numbers and the Skull
        King. If all three appear, the first mermaid wins.
      </p>
      <h4>Scoring</h4>
      <p>
        Bid hit exactly: +20 per trick. Miss: −10 per trick off. Bid 0: +10 per card dealt if you
        win nothing, −10 per card dealt if you win a trick. Bonuses only count when you hit your
        bid.
      </p>
    </div>
  );
}

/** Everyone's score, leader first. */
function Standings() {
  const game = useStore((s) => s.view?.game);
  const members = useStore((s) => s.view?.members);
  if (!game) return null;
  const ranked = game.seats
    .map((s, seat) => ({
      seat,
      name: s.name,
      avatar: members?.find((m) => m.id === s.id)?.avatar,
      score: game.scores[seat] ?? 0,
    }))
    .sort((a, b) => b.score - a.score);
  return (
    <section className="standings" aria-label="Standings">
      <h2>Standings</h2>
      <ol>
        {ranked.map((p) => (
          <li key={p.seat} className={p.seat === game.viewer ? 'mine' : ''}>
            <Portrait avatar={p.avatar} />
            <span className="standings-name">{p.name}</span>
            <strong>{p.score}</strong>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Which kind of news a log line is, so rounds and winners stand out. */
const logKind = (text: string): string =>
  text.startsWith('Round ')
    ? 'log-round'
    : text.endsWith('won the trick')
      ? 'log-win'
      : text.startsWith('Scores:')
        ? 'log-scores'
        : '';

export function SidePanel() {
  const [tab, setTab] = useState<Tab>('log');
  /** Narrow screens only: the panel starts folded away to leave room for the table. */
  const [open, setOpen] = useState(false);
  const log = useStore((s) => s.log);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [log.length, tab]);
  return (
    <aside className={`side ${open ? 'open' : ''}`}>
      <Standings />
      <div className="side-head">
        <div className="tabs" role="tablist">
          {(['log', 'chat', 'rules'] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              className={tab === t ? 'on' : ''}
              onClick={() => {
                setTab(t);
                setOpen(true);
              }}
            >
              {t === 'log' ? 'Log' : t === 'chat' ? 'Chat' : 'Rules'}
            </button>
          ))}
        </div>
        <button
          className="side-toggle"
          aria-expanded={open}
          aria-label="Side panel"
          onClick={() => setOpen(!open)}
        >
          {open ? '▾' : '▴'}
        </button>
      </div>
      <div className="side-body" role="tabpanel">
        {tab === 'log' && (
          <div className="log">
            {log.map((l) => (
              <p key={l.id} className={logKind(l.text)}>
                {l.text}
              </p>
            ))}
            <div ref={end} />
          </div>
        )}
        {tab === 'chat' && <Chat />}
        {tab === 'rules' && <Rules />}
      </div>
    </aside>
  );
}
