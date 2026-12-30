import { useEffect, useState } from 'react';
import type { CardId } from '@skull-king/engine';
import {
  CARD_RULES,
  PIRATE_SKILLS,
  isOff,
  listed,
  ruleOf,
  searchRules,
  type CardRule as Rule,
} from '../cardRules.ts';
import { artId, artUrl, cardLabel } from '../cards.ts';
import { useStore } from '../state/store.ts';
import { CardBadge } from './CardBadge.tsx';
import { Modal } from './Modal.tsx';

const useConfig = () => useStore((s) => s.view?.game?.config ?? s.view?.config);

const OffTag = () => <em className="off-tag">not in this game</em>;

/** One row per card: its picture, its name, and what it does. */
function RuleRows({
  rules,
  onPeek,
  tagOff = true,
}: {
  rules: Rule[];
  onPeek: (art: number) => void;
  /** Say so on each row that is off; not needed under a heading that does. */
  tagOff?: boolean;
}) {
  const config = useConfig();
  return (
    <ul className="rule-rows">
      {rules.map((r) => {
        const off = isOff(r, config);
        return (
          <li key={r.id} className={off ? 'off' : ''}>
            <button
              type="button"
              className="card-peek"
              aria-label={`Show ${r.name} larger`}
              onClick={() => onPeek(r.art[0] as number)}
            >
              <img src={artUrl(r.art[0] as number)} alt="" />
            </button>
            <div>
              <strong className="rule-name">
                {r.kind && <CardBadge kind={r.kind} inline iconOnly />}
                {r.name}
              </strong>{' '}
              {off && tagOff && <OffTag />}
              <p>{r.effect}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The rules in short, to look things up during a game. HowToPlay is what teaches them. */
export function Rules() {
  const config = useConfig();
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    if (shown === null) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setShown(null);
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [shown]);
  const searching = query.trim() !== '';
  const found = searching ? searchRules(query, config) : [];
  return (
    <div className="rules">
      {shown !== null && (
        <div
          className="card-preview"
          role="dialog"
          aria-label="Card preview"
          onClick={() => setShown(null)}
        >
          <img src={artUrl(shown)} alt="" />
        </div>
      )}
      <input
        type="search"
        className="rule-search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search the cards…"
        aria-label="Search the cards"
      />
      {searching && (
        <div aria-live="polite">
          {found.length ? (
            <RuleRows rules={found} onPeek={setShown} />
          ) : (
            <p>No card matches “{query.trim()}”.</p>
          )}
        </div>
      )}
      {/* Hidden rather than removed, so the sections are as they were after a search. */}
      <div hidden={searching}>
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
          <summary>Cards</summary>
          <p>
            In a game, tap a card on the table to read its rule. For one in your hand, tap it during
            the bidding, or hold it or right-click it at any time.
          </p>
          <RuleRows rules={listed(CARD_RULES, config)} onPeek={setShown} />
          <p>If both the Kraken and the White Whale are played, the second one decides.</p>
        </details>
        <details>
          <summary>Pirate skills {config && !config.pirateAbilities && <OffTag />}</summary>
          <p>
            Win a trick with a named pirate to use its skill. Skills do not trigger on the last
            trick of a round.
          </p>
          <RuleRows rules={PIRATE_SKILLS} onPeek={setShown} tagOff={false} />
        </details>
      </div>
    </div>
  );
}

/** What one card does, opened from the card itself. */
export function CardRule({ card, onClose }: { card: CardId; onClose: () => void }) {
  const config = useConfig();
  const { rule, skill } = ruleOf(card);
  const label = cardLabel(card);
  return (
    <Modal label={`${label}: rule`} onClose={onClose} tapToClose>
      <div className="card-rule">
        <img src={artUrl(artId(card))} alt="" />
        <div>
          <h3>
            {rule.kind && <CardBadge kind={rule.kind} inline iconOnly />} {skill?.name ?? label}
          </h3>
          <p>{rule.effect}</p>
          {skill && (
            <p>
              <strong>Skill:</strong> {skill.effect} {isOff(skill, config) && <OffTag />}
            </p>
          )}
        </div>
      </div>
      {/* No handler: a click anywhere closes the dialog, this button included. */}
      <button type="button" className="btn primary board-close">
        Close
      </button>
    </Modal>
  );
}
