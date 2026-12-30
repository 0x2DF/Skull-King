import { useEffect, useRef, useState } from 'react';
import { cardKind } from '@skull-king/engine';
import { cardLabel } from '../cards.ts';
import { useMediaQuery } from '../hooks.ts';
import { SHEET } from '../layout.ts';
import type { LogPart } from '../state/log.ts';
import { useStore, type LogLine } from '../state/store.ts';
import { CardBadge } from './CardBadge.tsx';
import { Icon } from './Icon.tsx';
import { MuteButton, useMute } from './Mute.tsx';
import { Portrait } from './Portrait.tsx';
import { Rules } from './Rules.tsx';

type Tab = 'log' | 'chat' | 'rules';

type Line = ReturnType<typeof useStore.getState>['chat'][number];

/** One chat line. Tapping someone else's face or name mutes them, and again to undo. */
function ChatLine({ line }: { line: Line }) {
  const me = useStore((s) => s.view?.you.id);
  const members = useStore((s) => s.view?.members);
  const { muted, toggle } = useMute(line.from);
  const member = members?.find((m) => m.id === line.from);
  const face = <Portrait avatar={member?.avatar ?? line.avatar} />;
  // Someone who has left the room can no longer be muted.
  const canMute = line.from !== me && member !== undefined;
  const label = `${muted ? 'Unmute' : 'Mute'} ${line.name}`;
  const who = (
    <>
      {face}
      <strong>{line.name}:</strong>
    </>
  );
  // Rendered as text only: never as HTML.
  return (
    <p className={line.from === me ? 'mine' : ''}>
      {canMute ? (
        <button type="button" className="who" aria-label={label} title={label} onClick={toggle}>
          {who}
          {muted && <Icon name="muted" />}
        </button>
      ) : (
        <span className="who">{who}</span>
      )}
      <span className="said">{line.text}</span>
    </p>
  );
}

export function Chat() {
  const chat = useStore((s) => s.chat);
  const send = useStore((s) => s.send);
  const [text, setText] = useState('');
  const lines = useRef<HTMLDivElement>(null);
  // Scroll the pane itself, never the page around it.
  useEffect(() => {
    if (lines.current) lines.current.scrollTop = lines.current.scrollHeight;
  }, [chat.length]);
  return (
    <div className="chat">
      <div className="lines" ref={lines} aria-live="polite">
        {chat.map((c, i) => (
          <ChatLine key={i} line={c} />
        ))}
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

/** Everyone's score, leader first. */
function Standings() {
  const game = useStore((s) => s.view?.game);
  const members = useStore((s) => s.view?.members);
  if (!game) return null;
  const ranked = game.seats
    .map((s, seat) => ({
      seat,
      id: s.id,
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
            {p.seat === game.viewer ? (
              <span className="mini-btn" />
            ) : (
              <MuteButton playerId={p.id} name={p.name} />
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function LogPiece({ part }: { part: LogPart }) {
  const members = useStore((s) => s.view?.members);
  if (typeof part === 'string') return part;
  if ('player' in part) {
    const { id, name, avatar } = part.player;
    return (
      <span className="log-player">
        <Portrait avatar={members?.find((m) => m.id === id)?.avatar ?? avatar} />
        {name}
      </span>
    );
  }
  return (
    <span className="log-card">
      <CardBadge kind={cardKind(part.card)} inline />
      {cardLabel(part.card, part.as)}
    </span>
  );
}

const LogRow = ({ line }: { line: LogLine }) => (
  <p className={line.kind ? `log-${line.kind}` : ''}>
    {line.parts.map((part, i) => (
      <LogPiece key={i} part={part} />
    ))}
  </p>
);

export function SidePanel() {
  const [tab, setTab] = useState<Tab>('log');
  /** Narrow screens only: the panel starts folded away to leave room for the table. */
  const [open, setOpen] = useState(false);
  const log = useStore((s) => s.log);
  const end = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLElement>(null);
  const sheet = useMediaQuery(SHEET);
  // Tapping the game area behind the open sheet closes it, and does nothing else: no card is
  // played by a tap meant to close. On the element itself, as iOS only reports taps on
  // something that listens.
  useEffect(() => {
    const table = side.current?.parentElement?.querySelector('.felt');
    if (!sheet || !open || !table) return;
    const close = (e: Event) => {
      e.stopPropagation();
      setOpen(false);
    };
    table.addEventListener('click', close, true);
    return () => table.removeEventListener('click', close, true);
  }, [sheet, open]);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [log.length, tab]);
  return (
    <aside ref={side} className={`side ${open ? 'open' : ''}`}>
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
                // On a phone, tapping the tab that is already open folds the panel away.
                if (open && tab === t) return setOpen(false);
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
              <LogRow key={l.id} line={l} />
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
