import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { GameConfig } from '@skull-king/engine';
import { artUrl } from '../cards.ts';
import { useStore } from '../state/store.ts';
import { Icon } from './Icon.tsx';
import { MuteButton, useMute } from './Mute.tsx';
import { Portrait } from './Portrait.tsx';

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

const PIRATES = [
  ['Rosie D’Laney', 6, 'Choose who leads the next trick.'],
  ['Bendt the Bandit', 2, 'Draw 2 undealt cards, then discard any 2 from your hand.'],
  ['Rascal of Roatán', 5, 'Wager 0, 10 or 20 points: win them on an exact bid, lose them if not.'],
  ['Juanita Jade', 4, 'Look at the cards that were not dealt this round.'],
  ['Harry the Giant', 3, 'Raise or lower your bid by 1, or keep it.'],
] as const;

/** The card shown large: on hover or focus, or kept up by a click until clicked away. */
const PreviewContext = createContext<(id: number | null, pin?: boolean) => void>(() => {});

/** Card pictures standing in for a name, which stays as the alt text and tooltip. */
const CardIcons = ({ name, art }: { name: string; art: readonly number[] }) => {
  const preview = useContext(PreviewContext);
  return (
    <dt title={name}>
      {art.map((id, i) => (
        <button
          key={id}
          type="button"
          className="card-peek"
          aria-label={`Show ${name} larger`}
          onMouseEnter={() => preview(id)}
          onMouseLeave={() => preview(null)}
          onFocus={() => preview(id)}
          onBlur={() => preview(null)}
          onClick={() => preview(id, true)}
        >
          <img src={artUrl(id)} alt={i === 0 ? name : ''} />
        </button>
      ))}
    </dt>
  );
};

/** `option` names the room setting that adds the card; cards without one are always in. */
const SPECIALS: {
  name: string;
  art: number[];
  option?: keyof GameConfig['cards'];
  effect: string;
}[] = [
  {
    name: 'Escape',
    art: [66],
    effect: 'Loses the trick. If only Escapes and Loot are played, the first one wins.',
  },
  {
    name: 'Pirates',
    art: [6, 2, 5, 4, 3],
    effect: 'Beat all numbers and mermaids. +20 for each mermaid captured.',
  },
  {
    name: 'Skull King',
    art: [1],
    effect: 'Beats numbers and pirates. +30 for each pirate captured.',
  },
  {
    name: 'Mermaids',
    art: [8, 9],
    effect: 'Beat numbers and the Skull King. +40 for capturing the Skull King.',
  },
  {
    name: 'Tigress',
    art: [7],
    option: 'tigress',
    effect: 'Played as a Pirate or an Escape, your choice. It has no pirate skill.',
  },
  {
    name: 'Loot',
    art: [71],
    option: 'loot',
    effect:
      'Plays like an Escape. If you and the trick’s winner both hit your bids, you each get +20.',
  },
  {
    name: 'Kraken',
    art: [73],
    option: 'kraken',
    effect: 'Nobody wins the trick. The player to the left of the Kraken leads next.',
  },
  {
    name: 'White Whale',
    art: [74],
    option: 'whale',
    effect:
      'Special cards turn into Escapes and the highest number of any suit wins. With no numbers, ' +
      'nobody wins and the Whale’s player leads next.',
  },
];

const OffTag = () => <em className="off-tag">not in this game</em>;

export function Rules() {
  const config = useStore((s) => s.view?.game?.config ?? s.view?.config);
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const shown = pinned ?? hover;
  const preview = (id: number | null, pin = false) => {
    if (pin) setPinned((p) => (p === id ? null : id));
    else setHover(id);
  };
  useEffect(() => {
    if (pinned === null) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setPinned(null);
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [pinned]);
  return (
    <PreviewContext.Provider value={preview}>
      <div className="rules">
        {shown !== null && (
          <div
            className="card-preview"
            role="dialog"
            aria-label="Card preview"
            onClick={() => setPinned(null)}
          >
            <img src={artUrl(shown)} alt="" />
          </div>
        )}
        <details>
          <summary>General</summary>
          <h4>Each round</h4>
          <p>
            Everyone bids how many tricks they will win, then you play tricks. Follow the led suit
            if you can; special cards can always be played.
          </p>
          <h4>Winning a trick</h4>
          <p>
            Jolly Roger (black) beats other suits; otherwise the highest card of the led suit wins.
            Pirates beat numbers, the Skull King beats pirates, mermaids beat numbers and the Skull
            King. If all three appear, the first mermaid wins.
          </p>
          <h4>Scoring</h4>
          <p>
            Bid hit exactly: +20 per trick. Miss: −10 per trick off. Bid 0: +10 per card dealt if
            you win nothing, −10 per card dealt if you win a trick. Bonuses only count when you hit
            your bid.
          </p>
        </details>
        <details>
          <summary>Pirate skills {!config?.pirateAbilities && <OffTag />}</summary>
          <p>
            Win a trick with a named pirate to use its skill. Skills do not trigger on the last
            trick of a round.
          </p>
          <dl className={config?.pirateAbilities ? '' : 'off'}>
            {PIRATES.map(([name, art, skill]) => (
              <div key={name}>
                <CardIcons name={name} art={[art]} />
                <dd>{skill}</dd>
              </div>
            ))}
          </dl>
        </details>
        <details>
          <summary>Special card effects</summary>
          <dl>
            {SPECIALS.map(({ name, art, option, effect }) => {
              const off = option !== undefined && !config?.cards[option];
              return (
                <div key={name} className={off ? 'off' : ''}>
                  <CardIcons name={name} art={art} />
                  <dd>
                    {effect} {off && <OffTag />}
                  </dd>
                </div>
              );
            })}
          </dl>
          <p>If both the Kraken and the White Whale are played, the second one decides.</p>
        </details>
      </div>
    </PreviewContext.Provider>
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
