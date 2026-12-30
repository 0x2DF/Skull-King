import { useState, type CSSProperties } from 'react';
import {
  baseScore,
  cardKind,
  rascalBase,
  type CardId,
  type GameView,
  type Load,
  type PirateName,
} from '@skull-king/engine';
import { cardLabel } from '../cards.ts';
import { PIRATE_SKILLS, ruleOf } from '../cardRules.ts';
import { cardsDealt, tally, tricksLeft, tricksWon } from '../progress.ts';
import { useStore } from '../state/store.ts';
import { CardView } from './CardView.tsx';
import { Icon } from './Icon.tsx';
import { Portrait } from './Portrait.tsx';
import { Skill, Standing } from './Skill.tsx';

const nameOf = (g: GameView, seat: number) => g.seats[seat]?.name ?? `Seat ${seat + 1}`;
const skillName = (pirate: PirateName) => PIRATE_SKILLS.find((s) => s.id === pirate)?.name ?? '';
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const tricks = (n: number) => `${n} ${n === 1 ? 'trick' : 'tricks'}`;

/** How many rows share the height of a list of choices. */
const rows = (n: number) => ({ '--rows': n }) as CSSProperties;

interface Props {
  g: GameView;
  me: number;
}

function Rosie({ g, me }: Props) {
  const send = useStore((s) => s.send);
  const members = useStore((s) => s.view?.members);
  const [leader, setLeader] = useState(me);
  const n = g.seats.length;
  return (
    <Skill
      g={g}
      seat={me}
      face="rosie"
      title={skillName('rosie')}
      line="Choose who leads the next trick."
      footer={
        <button
          className="btn primary"
          onClick={() => send('ability', { payload: { ability: 'rosie', leader } })}
        >
          {leader === me ? 'Lead it yourself' : `Let ${nameOf(g, leader)} lead`}
        </button>
      }
    >
      <div className="skill-crew" role="group" aria-label="Who leads" style={rows(n)}>
        {g.seats.map((_, i) => {
          const seat = (me + i) % n;
          const turn = ((seat - leader + n) % n) + 1;
          const bid = g.bids[seat] ?? 0;
          const won = tricksWon(g, seat);
          const going = tally(bid, won);
          const name = `${nameOf(g, seat)}${seat === me ? ' (you)' : ''}`;
          return (
            <button
              key={seat}
              type="button"
              className="skill-pick"
              aria-pressed={seat === leader}
              aria-label={`${name}, won ${won} of ${bid}${
                going === 'met' ? ', on target' : going === 'over' ? ', over the bid' : ''
              }, plays number ${turn}`}
              onClick={() => setLeader(seat)}
            >
              <span className="skill-turn">{turn}</span>
              <Portrait avatar={members?.find((m) => m.id === g.seats[seat]?.id)?.avatar} />
              <span className="skill-name">{name}</span>
              <span className={`skill-tally ${going}`}>
                {won} of {bid}
              </span>
            </button>
          );
        })}
      </div>
    </Skill>
  );
}

function Bendt({ g, me }: Props) {
  const send = useStore((s) => s.send);
  const [picked, setPicked] = useState<CardId[]>([]);
  const toggle = (c: CardId) =>
    setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : p.length < 2 ? [...p, c] : p));
  const card = (c: CardId) => (
    <span key={c} className={`skill-card ${picked.includes(c) ? 'out' : ''}`}>
      <CardView card={c} tag pressed={picked.includes(c)} onClick={() => toggle(c)} />
      {picked.includes(c) && <Icon name="cross" />}
    </span>
  );
  const rest = g.hand.filter((c) => !g.drawn.includes(c));
  const [a, b] = picked;
  return (
    <Skill
      g={g}
      seat={me}
      face="bendt"
      title={skillName('bendt')}
      line="You drew two cards. Discard any two."
      footer={
        <>
          <p className="skill-note">
            Bid {g.bids[me]} · Won {tricksWon(g, me)} · {tricks(tricksLeft(g))} left
          </p>
          <button
            className="btn primary"
            disabled={b === undefined}
            onClick={() =>
              a !== undefined &&
              b !== undefined &&
              send('ability', { payload: { ability: 'bendt', discard: [a, b] } })
            }
          >
            {a === undefined
              ? 'Choose 2 cards to discard'
              : b === undefined
                ? 'Choose 1 more card'
                : `Discard ${cardLabel(a)} and ${cardLabel(b)}`}
          </button>
        </>
      }
    >
      <div className="skill-new" role="group" aria-label="New cards">
        <b aria-hidden="true">New</b>
        {g.drawn.map(card)}
      </div>
      <div
        className="skill-hand"
        role="group"
        aria-label="The rest of your hand"
        style={
          {
            '--in-row': rest.length < 5 ? rest.length : Math.ceil(rest.length / 2),
          } as CSSProperties
        }
      >
        {rest.map(card)}
      </div>
    </Skill>
  );
}

/** What the round is worth so far, before bonuses and any wager, for a number of tricks won. */
function roundBase(g: GameView, seat: number, won: number): number {
  const bid = g.bids[seat] ?? 0;
  return g.config.scoring === 'rascal'
    ? rascalBase(bid, won, cardsDealt(g), g.loads[seat] ?? 'grapeshot')
    : baseScore(bid, won, cardsDealt(g));
}

function Rascal({ g, me }: Props) {
  const send = useStore((s) => s.send);
  const [stake, setStake] = useState<0 | 10 | 20>(0);
  const bid = g.bids[me] ?? 0;
  const need = bid - tricksWon(g, me);
  const lost = need < 0 || need > tricksLeft(g);
  // The nearest miss still possible.
  const miss = lost ? (need < 0 ? -need : need - tricksLeft(g)) : 1;
  const hit = roundBase(g, me, bid);
  const missed = roundBase(g, me, bid > 0 && need >= 0 ? bid - miss : bid + miss);
  return (
    <Skill
      g={g}
      seat={me}
      face="rascal"
      title={skillName('rascal')}
      line="Bet on hitting your bid exactly."
      footer={
        <>
          <p className="skill-note">
            {lost
              ? `You can no longer win exactly ${bid}, so any bet is lost.`
              : `Total before bonuses if you win exactly ${bid}, or miss by one.`}
          </p>
          <Standing g={g} seat={me} />
          <button className="btn primary" onClick={() => send('wager', { amount: stake })}>
            {stake ? `Bet ${stake} points` : 'Don’t bet'}
          </button>
        </>
      }
    >
      <div className="skill-options" role="group" aria-label="Your bet" style={rows(3)}>
        {([0, 10, 20] as const).map((n) => (
          <button
            key={n}
            type="button"
            className="skill-pick bet"
            aria-pressed={stake === n}
            aria-label={`Bet ${n}: ${signed(n)} if you hit your bid, ${signed(-n)} if you miss. Round total ${signed(hit + n)} or ${signed(missed - n)}`}
            onClick={() => setStake(n)}
          >
            <span className="skill-coin">{n}</span>
            <span>
              <small>Bid hit</small>
              <strong className={n ? 'gain' : ''}>{signed(n)}</strong>
            </span>
            <span>
              <small>Missed</small>
              <strong className={n ? 'loss' : ''}>{signed(-n)}</strong>
            </span>
            <span className="skill-total">
              <small>Round total</small>
              <strong className="gain">{signed(hit + n)}</strong>
              <strong className="loss">{signed(missed - n)}</strong>
            </span>
          </button>
        ))}
      </div>
    </Skill>
  );
}

/** Specials in the order they matter; everything else about them is in the card rules. */
const SPECIAL_ORDER = ['skullKing', 'pirate', 'tigress', 'mermaid', 'kraken', 'whale', 'loot'];
const SUITS = ['parrot', 'chest', 'map', 'roger'] as const;

function Juanita({ g, me }: Props) {
  const send = useStore((s) => s.send);
  const [reading, setReading] = useState<CardId | null>(null);
  // Cards that are the same, such as Escapes, share one picture with a count.
  const specials = new Map<string, CardId[]>();
  const suits = new Map<string, CardId[]>(SUITS.map((s) => [s, []]));
  for (const c of g.peek ?? []) {
    const k = cardKind(c);
    if (k.kind === 'number') suits.get(k.suit)?.push(c);
    else specials.set(cardLabel(c), [...(specials.get(cardLabel(c)) ?? []), c]);
  }
  const rank = (c: CardId) => {
    const at = SPECIAL_ORDER.indexOf(cardKind(c).kind);
    return at < 0 ? SPECIAL_ORDER.length : at;
  };
  const groups = [...specials].sort(([, a], [, b]) => rank(a[0]!) - rank(b[0]!));
  return (
    <Skill
      g={g}
      seat={me}
      face="juanita"
      title={skillName('juanita')}
      line="These cards were not dealt this round."
      footer={
        <button
          className="btn primary"
          onClick={() => send('ability', { payload: { ability: 'juanita' } })}
        >
          Done
        </button>
      }
    >
      {groups.length > 0 && (
        <>
          <div
            className="skill-specials"
            role="group"
            aria-label="Special cards"
            style={
              {
                '--in-row': groups.length === 8 ? 8 : 7,
                '--in-a-line': Math.max(7, groups.length),
              } as CSSProperties
            }
          >
            {groups.map(([label, cards]) => (
              <button
                key={label}
                type="button"
                aria-pressed={reading === cards[0]}
                aria-label={cards.length > 1 ? `${label}, ${cards.length} cards` : label}
                onClick={() => setReading(cards[0]!)}
              >
                <CardView card={cards[0]!} />
                {cards.length > 1 && <span className="skill-count">×{cards.length}</span>}
              </button>
            ))}
          </div>
          <p className="skill-rule" aria-live="polite">
            {reading === null ? (
              'Tap a special card for its rule.'
            ) : (
              <>
                <b>{cardLabel(reading)}.</b> {ruleOf(reading).rule.effect}
              </>
            )}
          </p>
        </>
      )}
      <div className="skill-strips">
        {[...suits].map(
          ([suit, cards]) =>
            cards.length > 0 && (
              <div key={suit} role="group" aria-label={`${cards.length} undealt`}>
                {cards.map((c) => (
                  <CardView key={c} card={c} tag />
                ))}
              </div>
            ),
        )}
      </div>
    </Skill>
  );
}

/** What a bid still asks for. */
function toGo(bid: number, won: number, left: number): string {
  const need = bid - won;
  if (need < 0) return `Already ${tricks(-need)} over.`;
  if (need === 0) return 'Already there: win no more tricks.';
  if (need > left) return `Out of reach: only ${tricks(left)} left.`;
  return left === 1 ? 'Win the last trick.' : `Win ${need} of the last ${left} tricks.`;
}

function Harry({ g, me }: Props) {
  const send = useStore((s) => s.send);
  const [delta, setDelta] = useState<-1 | 0 | 1>(0);
  const bid = g.bids[me] ?? 0;
  return (
    <Skill
      g={g}
      seat={me}
      face="harry"
      title={skillName('harry')}
      line="Change your bid by one, or keep it."
      footer={
        <>
          <Standing g={g} seat={me} />
          <button
            className="btn primary"
            onClick={() => send('ability', { payload: { ability: 'harry', delta } })}
          >
            {delta ? `Change my bid to ${bid + delta}` : `Keep my bid of ${bid}`}
          </button>
        </>
      }
    >
      <div className="skill-options" role="group" aria-label="Your bid" style={rows(3)}>
        {([-1, 0, 1] as const)
          // The cards dealt this round, not those left in hand: a bid counts tricks already won.
          .filter((d) => bid + d >= 0 && bid + d <= cardsDealt(g))
          .map((d) => (
            <button
              key={d}
              type="button"
              className="skill-pick"
              aria-pressed={delta === d}
              onClick={() => setDelta(d)}
            >
              <span className="skill-coin" aria-hidden="true">
                {bid + d}
              </span>
              <span>
                <strong>
                  {d < 0 ? 'Lower to' : d > 0 ? 'Raise to' : 'Keep'} {bid + d}
                </strong>
                <span className="muted">{toGo(bid + d, tricksWon(g, me), tricksLeft(g))}</span>
              </span>
            </button>
          ))}
      </div>
    </Skill>
  );
}

function Cannon({ g, me }: Props) {
  const send = useStore((s) => s.send);
  const [load, setLoad] = useState<Load>('grapeshot');
  const dealt = cardsDealt(g);
  return (
    <Skill
      g={g}
      seat={me}
      face="skull-king"
      title="Load the cannons"
      line="Choose how your bid is scored."
      footer={
        <>
          <Standing g={g} seat={me} />
          <button className="btn primary" onClick={() => send('cannon', { load })}>
            Load {load}
          </button>
        </>
      }
    >
      <div className="skill-options" role="group" aria-label="Your load" style={rows(2)}>
        {(['grapeshot', 'cannonball'] as const).map((l) => (
          <button
            key={l}
            type="button"
            className="skill-pick load"
            aria-pressed={load === l}
            onClick={() => setLoad(l)}
          >
            <strong>{l === 'grapeshot' ? 'Grapeshot' : 'Cannonball'}</strong>
            {['Bid hit', 'Off by one', 'Worse'].map((when, miss) => (
              <span key={when}>
                <small>{when}</small>
                <b>{signed(rascalBase(0, miss, dealt, l))}</b>
              </span>
            ))}
          </button>
        ))}
      </div>
    </Skill>
  );
}

/** What the others are told while a pirate's skill is being used. */
const DOING: Record<PirateName, string> = {
  rosie: 'is choosing who leads',
  bendt: 'drew two cards and is discarding two',
  rascal: 'is betting on their bid',
  juanita: 'is looking at the undealt cards',
  harry: 'may change their bid by one',
};
const SCREENS = { rosie: Rosie, bendt: Bendt, rascal: Rascal, juanita: Juanita, harry: Harry };

/** Cannonball/Grapeshot, wagers, and the pirate abilities, for whoever the game is waiting on. */
export function AbilityPanel({ g }: { g: GameView }) {
  const me = g.viewer;
  const p = g.phase;

  if (p.t === 'cannon') {
    if (me === 'spectator') return null;
    if (!g.hasLoaded[me]) return <Cannon g={g} me={me} />;
    const waiting = g.seats.filter((_, i) => !g.hasLoaded[i]).map((s) => s.name);
    return <p className="status">Waiting for {waiting.join(', ')}…</p>;
  }

  if (p.t !== 'ability' && p.t !== 'wager' && p.t !== 'bidAdjust') return null;
  const pirate = p.t === 'wager' ? 'rascal' : p.t === 'bidAdjust' ? 'harry' : p.ability;
  if (p.actor !== me) {
    return (
      <p className="status skill-watch">
        <Portrait avatar={pirate} />
        <span>
          {cardName(pirate)}: {nameOf(g, p.actor)} {DOING[pirate]}…
        </span>
      </p>
    );
  }
  const Screen = SCREENS[pirate];
  return <Screen g={g} me={me} />;
}

const cardName = (pirate: PirateName) => pirate.charAt(0).toUpperCase() + pirate.slice(1);
