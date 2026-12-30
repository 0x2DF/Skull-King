import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CURSED_CARDS,
  cursedCard,
  cursedSeas,
  HAND_SIZE_PRESETS,
  type CursedCard,
  type HandSizePreset,
} from '@skull-king/engine';
import {
  AVATARS,
  BOT_LEVELS,
  type Avatar,
  type BotLevel,
  type RoomConfig,
} from '@skull-king/protocol';
import { artUrl, CURSED_NAMES } from '../cards.ts';
import { useMediaQuery } from '../hooks.ts';
import { LOBBY_NARROW } from '../layout.ts';
import { useInviteLink } from '../net/lan.ts';
import { Icon } from './Icon.tsx';
import { MuteButton } from './Mute.tsx';
import { useStore } from '../state/store.ts';
import { Portrait } from './Portrait.tsx';
import { QrCode } from './QrCode.tsx';
import { Chat } from './SidePanel.tsx';
import { SoundToggle } from './SoundToggle.tsx';

const BOT_LABELS: Record<BotLevel, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  veryHard: 'Very hard',
};

type RoundChoice = HandSizePreset | 'standard';

const ROUND_CHOICES: Record<RoundChoice, { name: string; about: string }> = {
  standard: { name: 'Standard', about: '10 rounds, from 1 card up to 10' },
  evenKeeled: { name: 'Even Keeled', about: '10 rounds of 2, 4, 6, 8 and 10 cards, twice each' },
  skipToTheBrawl: { name: 'Skip to the Brawl', about: '5 big rounds, from 6 cards up to 10' },
  swiftNSaltySkirmish: { name: 'Swift-n-Salty Skirmish', about: '5 rounds of 5 cards' },
  broadsideBarrage: { name: 'Broadside Barrage', about: '10 rounds of 10 cards' },
  whirlpool: { name: 'Whirlpool', about: '10 rounds of 9, 7, 5, 3 and 1 cards, twice each' },
  pastYourBedtime: { name: 'Past Your Bedtime', about: 'A single round of 1 card' },
};

const handSizesOf = (choice: RoundChoice): readonly number[] =>
  choice === 'standard' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : HAND_SIZE_PRESETS[choice];

/** One bubble per schedule, each drawing its rounds as bars as tall as the hand it deals. */
function RoundPicker({
  value,
  disabled,
  onChange,
}: {
  value: RoundChoice;
  disabled: boolean;
  onChange: (choice: RoundChoice) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const scroll = (direction: -1 | 1) =>
    row.current?.scrollBy({ left: direction * row.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <div className="carousel">
      <button
        type="button"
        className="carousel-arrow"
        aria-label="Earlier round options"
        onClick={() => scroll(-1)}
      >
        ‹
      </button>
      <div className="rounds" ref={row} role="radiogroup" aria-label="Rounds">
        {(Object.keys(ROUND_CHOICES) as RoundChoice[]).map((k) => (
          <label key={k} className="round-option">
            <input
              type="radio"
              name="rounds"
              className="visually-hidden"
              checked={value === k}
              disabled={disabled}
              onChange={() => onChange(k)}
            />
            <span className="round-bars" aria-hidden="true">
              {handSizesOf(k).map((cards, i) => (
                <i key={i} style={{ height: `${cards * 10}%` }} />
              ))}
            </span>
            <strong>{ROUND_CHOICES[k].name}</strong>
            <span className="round-about">{ROUND_CHOICES[k].about}</span>
          </label>
        ))}
      </div>
      <button
        type="button"
        className="carousel-arrow"
        aria-label="More round options"
        onClick={() => scroll(1)}
      >
        ›
      </button>
    </div>
  );
}

const SPECIAL_CARDS = [
  { key: 'tigress', name: 'Tigress', art: 7 },
  { key: 'loot', name: 'Loot', art: 71 },
  { key: 'kraken', name: 'Kraken', art: 73 },
  { key: 'whale', name: 'White Whale', art: 74 },
] as const;

const CURSED_SEAS = CURSED_CARDS.map((key) => ({
  key,
  name: CURSED_NAMES[key],
  art: cursedCard(key),
}));

/** As many cards as fit in the picture of a switch. */
const FANNED = 5;

/**
 * A set of optional cards as their own art, washed green when in the deck and red when left out,
 * under one switch for them all.
 */
function CardSet<K extends string>({
  label,
  set,
  cards,
  disabled,
  onChange,
}: {
  label: string;
  set: readonly { key: K; name: string; art: number }[];
  cards: Partial<Record<K, boolean>>;
  disabled: boolean;
  onChange: (cards: Record<K, boolean>) => void;
}) {
  const count = set.filter((c) => cards[c.key]).length;
  const all = count === set.length;
  const choose = (on: (key: K) => boolean) =>
    onChange(Object.fromEntries(set.map((c) => [c.key, on(c.key)])) as Record<K, boolean>);
  return (
    <>
      <Switch
        label={label}
        about={`${count} of ${set.length} in the deck`}
        art={set.slice(0, FANNED).map((c) => c.art)}
        checked={all}
        mixed={count > 0 && !all}
        disabled={disabled}
        onChange={(on) => choose(() => on)}
      />
      <div className="special-cards">
        {set.map((c) => (
          <label key={c.key} className="special-card">
            <input
              type="checkbox"
              className="visually-hidden"
              aria-label={c.name}
              checked={cards[c.key] ?? false}
              disabled={disabled}
              onChange={(e) =>
                choose((key) => (key === c.key ? e.target.checked : (cards[key] ?? false)))
              }
            />
            <span className="special-art">
              <img src={artUrl(c.art)} alt="" />
            </span>
            <span>{c.name}</span>
          </label>
        ))}
      </div>
    </>
  );
}

/** An on/off setting as a plaque: some card art, what it does, and a sliding switch. */
function Switch({
  label,
  about,
  art,
  checked,
  mixed = false,
  disabled,
  onChange,
}: {
  label: string;
  about: string;
  art: readonly number[];
  checked: boolean;
  /** Some, but not all, of what this switch governs is on. */
  mixed?: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) input.current.indeterminate = mixed;
  }, [mixed, checked]);
  return (
    <label className="switch">
      <input
        ref={input}
        type="checkbox"
        className="visually-hidden"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="switch-art" aria-hidden="true">
        {art.map((id) => (
          <img key={id} src={artUrl(id)} alt="" />
        ))}
      </span>
      <span className="switch-text">
        <strong>{label}</strong>
        <span>{about}</span>
      </span>
      <span className="switch-track" aria-hidden="true" />
    </label>
  );
}

const faceName = (avatar: Avatar) =>
  avatar
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

/** The faces nobody is wearing, to swap your own for one of them. */
function FacePicker({ taken, onPick }: { taken: Avatar[]; onPick: (avatar: Avatar) => void }) {
  return (
    <div className="face-picker" role="group" aria-label="Choose your face">
      {AVATARS.filter((a) => !taken.includes(a)).map((a) => (
        <button
          key={a}
          type="button"
          className="face-btn"
          aria-label={faceName(a)}
          title={faceName(a)}
          onClick={() => onPick(a)}
        >
          <Portrait avatar={a} />
        </button>
      ))}
    </div>
  );
}

/** A group of settings that folds away, showing what is chosen while it is shut. */
function Group({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <details className="group" open>
      <summary>
        <strong>{title}</strong>
        <span>{note}</span>
      </summary>
      <div className="group-body">{children}</div>
    </details>
  );
}

/**
 * The room code spelt out in tiles, a button that copies the invite link and one that shows it
 * as a QR code. On a plain-http LAN address there is no clipboard, so copying falls back to the
 * share sheet, then to the link shown selected for copying by hand.
 */
function RoomCode({ code }: { code: string }) {
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const link = useInviteLink(code);
  useEffect(() => {
    if (!status) return;
    const id = setTimeout(() => setStatus(''), 1600);
    return () => clearTimeout(id);
  }, [status]);
  useEffect(() => {
    if (open) field.current?.select();
  }, [open]);

  const copy = async () => {
    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(link);
        return setStatus('Link copied');
      } catch {
        // denied: fall through to showing the link
      }
    } else if (navigator.share) {
      try {
        return await navigator.share({ title: 'Skull King', url: link });
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return; // the player closed it
      }
    }
    setOpen(true);
    field.current?.select();
    setStatus('Copy the link below');
  };

  return (
    <div className="room-code">
      <h2 aria-label={`Room ${code}`}>
        <span className="room-label">Room</span>
        <span className="tiles">
          {[...code].map((letter, i) => (
            <span key={i}>{letter}</span>
          ))}
        </span>
      </h2>
      <button
        type="button"
        className="btn icon-btn"
        aria-label="Copy invite link"
        title="Copy invite link"
        onClick={() => void copy()}
      >
        {status === 'Link copied' ? <Icon name="check" /> : <Icon name="copy" />}
      </button>
      <button
        type="button"
        className="btn icon-btn"
        aria-label="Show invite QR code"
        aria-expanded={open}
        title="Show invite QR code"
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="qr" />
      </button>
      <span className="copied" role="status">
        {status}
      </span>
      {open && (
        <div className="invite">
          <QrCode text={link} label={`QR code for ${link}`} />
          <label>
            <span>Scan to join, or open this link on the same Wi-Fi</span>
            <input
              ref={field}
              readOnly
              value={link}
              aria-label="Invite link"
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
        </div>
      )}
    </div>
  );
}

const secs = (ms: number) => `${ms / 1000}s`;

function Timeout({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  /** The slider's stops, shortest first. */
  options: number[];
  disabled: boolean;
  onChange: (ms: number) => void;
}) {
  // A time set some other way sits on the nearest stop, and the readout still shows it exactly.
  const gaps = options.map((o) => Math.abs(o - value));
  const index = gaps.indexOf(Math.min(...gaps));
  return (
    <div className="timeout">
      <div className="row between">
        <span>{label}</span>
        <strong>{secs(value)}</strong>
      </div>
      <input
        type="range"
        min={0}
        max={options.length - 1}
        step={1}
        value={index}
        disabled={disabled}
        aria-label={label}
        aria-valuetext={secs(value)}
        onChange={(e) => onChange(options[Number(e.target.value)] ?? value)}
      />
      <div className="ticks" aria-hidden="true">
        {options.map((o) => (
          <span key={o}>{secs(o)}</span>
        ))}
      </div>
    </div>
  );
}

/** Which named hand-size preset the config uses ('standard' when none is set). */
function presetOf(handSizes: number[] | undefined): HandSizePreset | 'standard' {
  if (!handSizes) return 'standard';
  const hit = (Object.keys(HAND_SIZE_PRESETS) as HandSizePreset[]).find(
    (k) => JSON.stringify(HAND_SIZE_PRESETS[k]) === JSON.stringify(handSizes),
  );
  return hit ?? 'standard';
}

const CHAT_KEY = 'sk:lobby-chat';

/** The chat under a header that folds it away: shut at first on a phone, and as you left it after. */
function LobbyChat() {
  const chat = useStore((s) => s.chat);
  const unread = useStore((s) => s.unread);
  const phone = useMediaQuery(LOBBY_NARROW);
  const [choice, setChoice] = useState(() => globalThis.localStorage?.getItem(CHAT_KEY) ?? null);
  const open = choice ? choice === 'open' : !phone;
  const last = chat.at(-1);
  const toggle = () => {
    const next = open ? 'folded' : 'open';
    globalThis.localStorage?.setItem(CHAT_KEY, next);
    setChoice(next);
  };
  return (
    <div className="lobby-chat">
      <button
        type="button"
        className="chat-fold"
        aria-expanded={open}
        aria-label={!open && unread ? `Chat, ${unread} unread` : 'Chat'}
        onClick={toggle}
      >
        <strong>Chat</strong>
        <span className="chat-last">{!open && last && `${last.name}: ${last.text}`}</span>
        {!open && unread > 0 && <span className="unread">{unread > 99 ? '99+' : unread}</span>}
        <span className="chat-arrow" aria-hidden="true">
          {open ? '▴' : '▾'}
        </span>
      </button>
      {open && <Chat />}
    </div>
  );
}

export function Lobby() {
  const view = useStore((s) => s.view);
  const send = useStore((s) => s.send);
  const leave = useStore((s) => s.leave);
  const solo = useStore((s) => s.solo);
  const phone = useMediaQuery(LOBBY_NARROW);
  const [picking, setPicking] = useState(false);
  if (!view) return null;
  const host = view.hostId === view.you.id;
  const set = (patch: Partial<RoomConfig>) =>
    send('setConfig', { config: { ...view.config, ...patch } });
  const t = view.config.timeouts;
  // Missing in a room set up before there were any.
  const cursed = view.config.cursed ?? cursedSeas(false);
  const ready = view.members.find((m) => m.id === view.you.id)?.ready ?? false;
  const rounds = presetOf(view.config.handSizes);
  const waitingOn = view.members.filter((m) => m.id !== view.you.id && !m.ready);
  const canStart = host && view.members.length >= 3 && waitingOn.length === 0;

  const start = (
    <div className="start">
      <button
        className="btn primary start-btn"
        disabled={!canStart}
        onClick={() => send('start', {})}
      >
        {host ? 'Start game' : 'Waiting for the host…'}
      </button>
      {host && view.members.length < 3 && <p className="muted">At least 3 players are needed.</p>}
      {host && view.members.length >= 3 && waitingOn.length > 0 && (
        <p className="muted">Waiting for {waitingOn.map((m) => m.name).join(', ')} to be ready.</p>
      )}
    </div>
  );

  return (
    <main className="lobby">
      <div className="row between">
        {solo ? <h2>Single player</h2> : <RoomCode code={view.code} />}
        <span className="row">
          <button
            className="btn leave-btn"
            aria-label="Leave"
            title={solo ? 'Back to the menu' : 'Leave the room'}
            // The app watches for this address and closes the game screen.
            onClick={solo ? () => location.assign('skullking://menu') : leave}
          >
            <Icon name="door" />
          </button>
          <SoundToggle />
        </span>
      </div>
      {/* On a phone the host should not have to scroll past the crew and the chat to start. */}
      {phone && start}
      <div className="lobby-grid">
        <section className="crew">
          <div className="crew-head">
            <h3>Crew ({view.members.length}/8)</h3>
            {host && (
              <div className="add-bot" role="group" aria-label="Add a bot">
                <Icon name="addPlayer" />
                {BOT_LEVELS.map((level) => (
                  <button
                    key={level}
                    type="button"
                    className={level}
                    aria-label={`Add ${BOT_LABELS[level]} bot`}
                    title={`Add ${BOT_LABELS[level]} bot`}
                    disabled={view.members.length >= 8}
                    onClick={() => send('addBot', { level })}
                  >
                    {BOT_LABELS[level]}
                  </button>
                ))}
              </div>
            )}
          </div>
          <ul className="members">
            {view.members.map((m) => (
              <li
                key={m.id}
                className={[!m.connected && 'offline', m.ready && 'is-ready']
                  .filter(Boolean)
                  .join(' ')}
              >
                <span className="face">
                  {m.id === view.hostId && (
                    <span className="crown" role="img" aria-label="Host" title="Host">
                      👑
                    </span>
                  )}
                  {m.id === view.you.id ? (
                    <button
                      type="button"
                      className="face-btn"
                      aria-label="Change your face"
                      title="Change your face"
                      aria-expanded={picking}
                      onClick={() => setPicking(!picking)}
                    >
                      <Portrait avatar={m.avatar} />
                    </button>
                  ) : (
                    <Portrait avatar={m.avatar} />
                  )}
                </span>
                <span className="member-name">
                  {m.name}
                  {m.bot && ` (bot, ${BOT_LABELS[m.bot] ?? m.bot})`}
                  {m.id === view.you.id && ' (you)'}
                  {!m.connected && ' — disconnected'}
                </span>
                <span className="row">
                  {m.ready && <span className="visually-hidden">ready</span>}
                  {m.id === view.you.id ? (
                    <button
                      className="btn ready-btn"
                      aria-label="Toggle ready"
                      aria-pressed={ready}
                      title={ready ? 'Ready. Click to stand down' : 'Click when you are ready'}
                      onClick={() => send('ready', { ready: !ready })}
                    >
                      <Icon name="check" />
                    </button>
                  ) : (
                    <MuteButton playerId={m.id} name={m.name} />
                  )}
                  {host && m.id !== view.you.id && (
                    <button
                      type="button"
                      className="mini-btn kick-btn"
                      aria-label={`${m.bot ? 'Remove' : 'Kick'} ${m.name}`}
                      title={`${m.bot ? 'Remove' : 'Kick'} ${m.name}`}
                      onClick={() => send('kick', { playerId: m.id })}
                    >
                      <Icon name="cross" />
                    </button>
                  )}
                </span>
                {picking && m.id === view.you.id && (
                  <FacePicker
                    taken={view.members.map((other) => other.avatar)}
                    onPick={(avatar) => {
                      send('setAvatar', { avatar });
                      setPicking(false);
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
          <LobbyChat />
        </section>
        <section>
          {!host && <p className="muted">Only the host can change the settings.</p>}
          {!phone && start}
          <div className="settings">
            <Group title="Settings" note={`${secs(t.bidMs)} bid, ${secs(t.playMs)} turn`}>
              <Timeout
                label="Bidding time"
                value={t.bidMs}
                options={[15000, 30000, 60000, 120000]}
                disabled={!host}
                onChange={(bidMs) => set({ timeouts: { ...t, bidMs } })}
              />
              <Timeout
                label="Turn time"
                value={t.playMs}
                options={[10000, 20000, 30000, 60000]}
                disabled={!host}
                onChange={(playMs) => set({ timeouts: { ...t, playMs } })}
              />
              <Timeout
                label="Ability time"
                value={t.abilityMs}
                options={[10000, 20000, 30000, 60000]}
                disabled={!host}
                onChange={(abilityMs) => set({ timeouts: { ...t, abilityMs } })}
              />
              <Switch
                label="Bot trash talk"
                about="Bots taunt the crew in chat during the game"
                art={[2]}
                checked={view.config.botChatter ?? false}
                disabled={!host}
                onChange={(botChatter) => set({ botChatter })}
              />
            </Group>
            <Group
              title="Rounds"
              note={`${ROUND_CHOICES[rounds].name} · ${Object.keys(ROUND_CHOICES).length} options`}
            >
              <RoundPicker
                value={rounds}
                disabled={!host}
                onChange={(k) => {
                  const rest = { ...view.config };
                  delete rest.handSizes;
                  send('setConfig', {
                    config:
                      k === 'standard' ? rest : { ...rest, handSizes: [...HAND_SIZE_PRESETS[k]] },
                  });
                }}
              />
            </Group>
            <Group
              title="Special cards"
              note={`${Object.values(view.config.cards).filter(Boolean).length} of 4 cards, abilities ${view.config.pirateAbilities ? 'on' : 'off'}`}
            >
              <CardSet
                label="All special cards"
                set={SPECIAL_CARDS}
                cards={view.config.cards}
                disabled={!host}
                onChange={(cards) => set({ cards })}
              />
              <Switch
                label="Pirate abilities"
                about="Each pirate who takes a trick gets a special power"
                art={[6, 2, 5, 4, 3]}
                checked={view.config.pirateAbilities}
                disabled={!host}
                onChange={(pirateAbilities) => set({ pirateAbilities })}
              />
            </Group>
            <Group
              title="Cursed Seas"
              note={`${CURSED_CARDS.filter((c) => cursed[c]).length} of ${CURSED_CARDS.length} cards`}
            >
              <CardSet<CursedCard>
                label="All Cursed Seas cards"
                set={CURSED_SEAS}
                cards={cursed}
                disabled={!host}
                onChange={(cursed) => set({ cursed })}
              />
            </Group>
            <Group title="Scoring" note={view.config.scoring === 'rascal' ? 'Rascal' : 'Classic'}>
              <select
                aria-label="Scoring system"
                value={view.config.scoring}
                disabled={!host}
                onChange={(e) => {
                  const scoring = e.target.value as RoomConfig['scoring'];
                  set(scoring === 'rascal' ? { scoring } : { scoring, cannon: false });
                }}
              >
                <option value="classic">Classic</option>
                <option value="rascal">Rascal</option>
              </select>
              <Switch
                label="Cannonball / Grapeshot"
                about="Rascal scoring only: choose your shot each round"
                art={[5]}
                checked={view.config.cannon}
                disabled={!host || view.config.scoring !== 'rascal'}
                onChange={(cannon) => set({ cannon })}
              />
            </Group>
          </div>
        </section>
      </div>
    </main>
  );
}
