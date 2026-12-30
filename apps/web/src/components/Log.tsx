import { useLayoutEffect, useRef, useState } from 'react';
import { cardKind } from '@skull-king/engine';
import { cardLabel } from '../cards.ts';
import { groupLog, logRounds, type LogPart, type LogTrick } from '../state/log.ts';
import { useStore, type LogLine } from '../state/store.ts';
import { CardBadge } from './CardBadge.tsx';
import { Portrait } from './Portrait.tsx';

function LogPiece({ part }: { part: LogPart }) {
  const members = useStore((s) => s.view?.members);
  if (typeof part === 'string') return part;
  if ('player' in part) {
    const { id, name, avatar } = part.player;
    return (
      <span className="log-player">
        <Portrait avatar={members?.find((m) => m.id === id)?.avatar ?? avatar} />
        <span className="log-name">{name}</span>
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

const idOf = (part: LogPart | undefined) =>
  typeof part === 'object' && 'player' in part ? part.player.id : undefined;

/** One trick: who won it on top, then a row per card, player on the left and card on the right. */
function TrickBlock({ trick }: { trick: LogTrick<LogLine> }) {
  const me = useStore((s) => s.view?.you.id);
  const winner = idOf(trick.won?.who);
  return (
    <section className="log-trick" aria-label={`Trick ${trick.trick + 1}`}>
      <h4>
        <span>Trick {trick.trick + 1}</span>
        {trick.won?.who !== undefined && (
          <span className="log-win">
            <LogPiece part={trick.won.who} /> won
          </span>
        )}
      </h4>
      <ol>
        {trick.plays.map((p) => {
          const id = idOf(p.who);
          const won = winner !== undefined && id === winner;
          return (
            <li key={p.id} className={`${won ? 'won' : ''} ${id === me ? 'mine' : ''}`}>
              {p.who !== undefined && <LogPiece part={p.who} />}
              {p.card !== undefined && <LogPiece part={p.card} />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Line({ line }: { line: LogLine }) {
  if (!line.seats) {
    return (
      <p className={line.kind ? `log-${line.kind}` : ''}>
        {line.parts.map((part, i) => (
          <LogPiece key={i} part={part} />
        ))}
      </p>
    );
  }
  return (
    <section className="log-seats" aria-label={line.title}>
      <h4>{line.title}</h4>
      <ul>
        {line.seats.map(({ who, value }, i) => (
          <li key={i}>
            <LogPiece part={who} />
            <strong>{value}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The game so far, one round at a time. It follows the game until you pick an earlier round or
 * scroll up, and then stays where you are reading. `open` is whether it can be seen.
 */
export function Log({ open }: { open: boolean }) {
  const log = useStore((s) => s.log);
  const rounds = logRounds(log);
  const latest = rounds.at(-1) ?? 0;
  /** The round being read back, or null to follow the game. */
  const [picked, setPicked] = useState<number | null>(null);
  const following = picked === null || !rounds.includes(picked);
  const shown = following ? latest : picked;
  const lines = useRef<HTMLDivElement>(null);

  // Another round starts at its top. Scrolls the pane itself, never the page around it.
  useLayoutEffect(() => {
    if (lines.current) lines.current.scrollTop = 0;
  }, [shown]);
  useLayoutEffect(() => {
    if (following && lines.current) lines.current.scrollTop = lines.current.scrollHeight;
  }, [following, shown, log, open]);

  const onScroll = () => {
    const el = lines.current;
    if (!el || shown !== latest || !el.clientHeight) return;
    const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    setPicked(atEnd ? null : latest);
  };

  return (
    <div className="log">
      {rounds.length > 0 && (
        <div className="log-rounds" role="group" aria-label="Round">
          <span aria-hidden="true">Round</span>
          {rounds.map((r) => (
            <button
              key={r}
              type="button"
              className={r === shown ? 'on' : ''}
              aria-pressed={r === shown}
              aria-label={`Round ${r + 1}`}
              onClick={() => setPicked(r === latest ? null : r)}
            >
              {r + 1}
            </button>
          ))}
        </div>
      )}
      <div className="log-lines" ref={lines} onScroll={onScroll}>
        {groupLog(log, shown).map((item) =>
          'plays' in item ? (
            <TrickBlock key={`trick-${item.trick}`} trick={item} />
          ) : (
            <Line key={item.id} line={item} />
          ),
        )}
      </div>
      {!following && (
        <button type="button" className="log-latest" onClick={() => setPicked(null)}>
          Latest ▾
        </button>
      )}
    </div>
  );
}
