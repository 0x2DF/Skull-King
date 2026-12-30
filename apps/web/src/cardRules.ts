import {
  cardKind,
  type CardId,
  type CardKind,
  type GameConfig,
  type Suit,
} from '@skull-king/engine';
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
  option?: keyof GameConfig['cards'] | 'pirateAbilities';
}

const suit = (s: Suit): CardKind => ({ kind: 'number', suit: s, value: 14 });
const COLOUR =
  'Numbers 1 to 14. Follow this suit if it was led and you can. The highest card of the led suit ' +
  'wins, unless a Jolly Roger or a special card beats it. Capturing the 14: +10.';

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

/** Whether the room has switched this off. With no room to ask, nothing is. */
export const isOff = (
  { option }: CardRule,
  config: Pick<GameConfig, 'cards' | 'pirateAbilities'> | undefined,
): boolean =>
  !!config &&
  !!option &&
  !(option === 'pirateAbilities' ? config.pirateAbilities : config.cards[option]);

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/’/g, "'")
    .toLowerCase();
/** Every row that has all the words of `query` in its name or effect; names first. */
export function searchRules(query: string): CardRule[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const has = (text: string) => words.every((w) => plain(text).includes(w));
  const all = [...CARD_RULES, ...PIRATE_SKILLS];
  const named = all.filter((r) => has(r.name));
  return [...named, ...all.filter((r) => !named.includes(r) && has(`${r.name} ${r.effect}`))];
}
