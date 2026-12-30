import {
  cardKind,
  cursedCard,
  isCursed,
  type CardId,
  type CardKind,
  type CursedCard,
  type GameConfig,
  type Suit,
} from '@skull-king/engine';
import { CURSED_NAMES } from './cards.ts';
import type { SpecialKind } from './components/cardFaces.tsx';

export interface CardRule {
  /** The suit, kind or pirate this row is about. */
  id: Suit | SpecialKind | Extract<CardKind, { kind: 'pirate' }>['name'];
  name: string;
  /** Its icon; pirates' skills go by their pictures alone. */
  kind?: CardKind;
  art: number[];
  effect: string;
  /** The room setting that adds the card or skill; rows without one are always in. */
  option?: keyof GameConfig['cards'] | 'pirateAbilities' | CursedCard;
}

const suit = (s: Suit): CardKind => ({ kind: 'number', suit: s, value: 14 });
const COLOUR =
  'Numbers 1 to 14. Follow this suit if it was led and you can. The highest card of the led suit ' +
  'wins, unless a Jolly Roger or a special card beats it. Capturing the 14: +10.';

const cursed = (kind: CursedCard, effect: string): CardRule => ({
  id: kind,
  name: CURSED_NAMES[kind],
  kind: { kind },
  art: [cursedCard(kind)],
  option: kind,
  effect,
});
/** All but two of these are played like an Escape, on top of what they do. */
const LOSES = 'Otherwise it is an Escape.';

export const CARD_RULES: CardRule[] = [
  { id: 'parrot', name: 'Parrot', kind: suit('parrot'), art: [37], effect: COLOUR },
  { id: 'chest', name: 'Chest', kind: suit('chest'), art: [51], effect: COLOUR },
  { id: 'map', name: 'Map', kind: suit('map'), art: [65], effect: COLOUR },
  {
    id: 'roger',
    name: 'Jolly Roger',
    kind: suit('roger'),
    art: [23],
    effect:
      'The black trump suit, 1 to 14. Beats every other suit, but you must still follow the led ' +
      'suit if you can. Capturing the 14: +20.',
  },
  {
    id: 'escape',
    name: 'Escape',
    kind: { kind: 'escape' },
    art: [66],
    effect: 'Loses the trick. If only Escapes and Loot are played, the first one wins.',
  },
  {
    id: 'pirate',
    name: 'Pirates',
    kind: { kind: 'pirate', name: 'rosie' },
    art: [6, 2, 5, 4, 3],
    effect: 'Beat all numbers and mermaids. +20 for each mermaid captured.',
  },
  {
    id: 'skullKing',
    name: 'Skull King',
    kind: { kind: 'skullKing' },
    art: [1],
    effect: 'Beats numbers and pirates. +30 for each pirate captured.',
  },
  {
    id: 'mermaid',
    name: 'Mermaids',
    kind: { kind: 'mermaid', name: 'alyra' },
    art: [8, 9],
    effect: 'Beat numbers and the Skull King. +40 for capturing the Skull King.',
  },
  {
    id: 'tigress',
    name: 'Tigress',
    kind: { kind: 'tigress' },
    art: [7],
    option: 'tigress',
    effect: 'Played as a Pirate or an Escape, your choice. It has no pirate skill.',
  },
  {
    id: 'loot',
    name: 'Loot',
    kind: { kind: 'loot' },
    art: [71],
    option: 'loot',
    effect:
      'Plays like an Escape. If you and the trick’s winner both hit your bids, you each get +20.',
  },
  {
    id: 'kraken',
    name: 'Kraken',
    kind: { kind: 'kraken' },
    art: [73],
    option: 'kraken',
    effect: 'Nobody wins the trick. The player to the left of the Kraken leads next.',
  },
  {
    id: 'whale',
    name: 'White Whale',
    kind: { kind: 'whale' },
    art: [74],
    option: 'whale',
    effect:
      'Special cards turn into Escapes and the highest number of any suit wins. With no numbers, ' +
      'nobody wins and the Whale’s player leads next.',
  },
  cursed('lookout', `Secretly see one random card in another player’s hand. ${LOSES}`),
  cursed(
    'navigator',
    'If it leads, you name the suit everyone must follow. It wins if nobody plays a number of ' +
      `that suit, a Jolly Roger or a character. ${LOSES}`,
  ),
  cursed(
    'fogBank',
    'Everyone after you plays any card face down, whatever suit was led. All are turned over at ' +
      `the end of the trick. A face-down card can’t ask its player for a choice. ${LOSES}`,
  ),
  cursed(
    'siren',
    `Choose a player who hasn’t played yet. On their turn they play a random legal card. ${LOSES}`,
  ),
  cursed(
    'underTheTable',
    `Choose a player. You each secretly pick a card from your hand, then swap them. ${LOSES}`,
  ),
  cursed(
    'powderKeg',
    'Destroys the highest number in the trick, and the next best card wins. A destroyed 14 pays ' +
      `no bonus. ${LOSES}`,
  ),
  cursed(
    'nethersea',
    'Turns this trick upside down: low beats high, other suits beat the led one and all beat ' +
      'Jolly Roger, Escapes beat numbers, and numbers beat characters. It can never win itself.',
  ),
  cursed(
    'shipsRat',
    'Loses to everything but the Skull King. +40 for capturing him. If a mermaid is in the trick ' +
      'too, she wins.',
  ),
  cursed('hydra', `This trick counts as two for whoever wins it. ${LOSES}`),
  cursed(
    'ghostShip',
    `The trick before this one goes to the winner of this one. Bonuses stay put. ${LOSES}`,
  ),
  cursed(
    'maelstrom',
    `After the trick, everyone passes their hand to the left. Bids stay put. ${LOSES}`,
  ),
  cursed(
    'ledger',
    `After the trick, everyone passes their bid to the player on their right. ${LOSES}`,
  ),
  cursed(
    'bottle',
    `If you miss your bid by exactly one this round, you lose no points for it. ${LOSES}`,
  ),
];

const skill = (id: CardRule['id'], name: string, art: number, effect: string): CardRule => ({
  id,
  name,
  art: [art],
  effect,
  option: 'pirateAbilities',
});
export const PIRATE_SKILLS: CardRule[] = [
  skill('rosie', 'Rosie D’Laney', 6, 'Choose who leads the next trick.'),
  skill('bendt', 'Bendt the Bandit', 2, 'Draw 2 undealt cards, then discard any 2 from your hand.'),
  skill(
    'rascal',
    'Rascal of Roatán',
    5,
    'Wager 0, 10 or 20 points: win them on an exact bid, lose them if not.',
  ),
  skill('juanita', 'Juanita Jade', 4, 'Look at the cards that were not dealt this round.'),
  skill('harry', 'Harry the Giant', 3, 'Raise or lower your bid by 1, or keep it.'),
];

/** The rule of one card, and the skill that comes with a named pirate. */
export function ruleOf(card: CardId): { rule: CardRule; skill?: CardRule | undefined } {
  const k = cardKind(card);
  const id = k.kind === 'number' ? k.suit : k.kind;
  const rule = CARD_RULES.find((r) => r.id === id) as CardRule;
  return k.kind === 'pirate'
    ? { rule, skill: PIRATE_SKILLS.find((r) => r.id === k.name) }
    : { rule };
}

type RuleConfig = Pick<GameConfig, 'cards' | 'cursed' | 'pirateAbilities'>;

/** Whether the room has switched this off. With no room to ask, nothing is. */
export const isOff = ({ option }: CardRule, config: RuleConfig | undefined): boolean => {
  if (!config || !option) return false;
  if (option === 'pirateAbilities') return !config.pirateAbilities;
  return !(isCursed(option) ? config.cursed?.[option] : config.cards[option]);
};

/**
 * The rows to list in a room. Cursed Seas cards that are off are left out: there are too many to
 * list as "not in this game" like the others.
 */
export const listed = (rules: CardRule[], config: RuleConfig | undefined): CardRule[] =>
  rules.filter((r) => !(r.kind && isCursed(r.kind.kind) && isOff(r, config)));

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/’/g, "'")
    .toLowerCase();
/** Every row that has all the words of `query` in its name or effect; names first. */
export function searchRules(query: string, config?: RuleConfig): CardRule[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const has = (text: string) => words.every((w) => plain(text).includes(w));
  const all = listed([...CARD_RULES, ...PIRATE_SKILLS], config);
  const named = all.filter((r) => has(r.name));
  return [...named, ...all.filter((r) => !named.includes(r) && has(`${r.name} ${r.effect}`))];
}
