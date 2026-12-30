import type { CardId, PlayedCard } from '@skull-king/engine';

/** The three players of the lesson. You always play last, so the others set the scene. */
export const CREW = [
  { name: 'You', avatar: 'bendt' },
  { name: 'Ann', avatar: 'juanita' },
  { name: 'Bo', avatar: 'harry' },
] as const;

export interface LessonTrick {
  plays: PlayedCard[];
  /** Why it went that way. Who won, and any bonus, is worked out by the game's own rules. */
  why: string;
}
export type Scene =
  /** Hands of these sizes, one round after the other. */
  | { t: 'deal'; rounds: number[] }
  /** Secret bids, by player, then turned over. */
  | { t: 'bids'; bids: number[] }
  | { t: 'tricks'; tricks: LessonTrick[]; bonus?: boolean }
  /** The reader's go: any card in hand can be tried against what is on the table. */
  | { t: 'try'; plays: PlayedCard[]; hand: CardId[] }
  | { t: 'scores'; rounds: { bid: number; won: number; dealt: number }[] }
  | { t: 'skills' }
  | { t: 'end'; cards: CardId[] };

export interface Lesson {
  id: string;
  title: string;
  text: string;
  scene: Scene;
}

const parrot = (v: number): CardId => v;
const chest = (v: number): CardId => 14 + v;
const map = (v: number): CardId => 28 + v;
const roger = (v: number): CardId => 42 + v;
const ESCAPE = 57;
const PIRATE = 62;
const TIGRESS = 67;
const SKULL_KING = 68;
const MERMAID = 69;
const LOOT = 71;
const KRAKEN = 73;
const WHALE = 74;

/** Ann leads, then Bo, then you. */
const trick = (
  ann: CardId,
  bo: CardId,
  you: CardId,
  why: string,
  as?: 'pirate' | 'escape',
): LessonTrick => ({
  plays: [
    { seat: 1, card: ann },
    { seat: 2, card: bo, ...(as && { as }) },
    { seat: 0, card: you },
  ],
  why,
});

/** How to play, one idea per page and in the order you meet them in a game. */
export const LESSONS: Lesson[] = [
  {
    id: 'goal',
    title: 'Call your shot',
    text:
      'Each round, you say how many tricks you will win. Then you try to win exactly that many: ' +
      'not one less, and not one more.',
    scene: { t: 'scores', rounds: [{ bid: 2, won: 2, dealt: 3 }] },
  },
  {
    id: 'deal',
    title: 'Ten rounds, growing hands',
    text:
      'A normal game has ten rounds. You get one card in the first round, two in the second, and ' +
      'so on. The more cards, the harder it is to guess right.',
    scene: { t: 'deal', rounds: [1, 2, 3, 4, 5] },
  },
  {
    id: 'bid',
    title: 'Everyone bids together',
    text:
      'Look at your cards and pick a number in secret. All the bids are shown at the same moment. ' +
      'Bidding 0 is allowed, and brave.',
    scene: { t: 'bids', bids: [1, 0, 2] },
  },
  {
    id: 'trick',
    title: 'Playing a trick',
    text:
      'Everyone plays one card, in turn. The best card wins them all: that is one trick. Whoever ' +
      'won it plays first in the next.',
    scene: {
      t: 'tricks',
      tricks: [trick(parrot(5), parrot(12), parrot(8), 'All the same suit: the highest wins.')],
    },
  },
  {
    id: 'follow',
    title: 'Follow the suit',
    text:
      'The first number card sets the suit. If you hold that suit, you can’t play another one. If ' +
      'you don’t, play what you like, but a different colour won’t win.',
    scene: {
      t: 'tricks',
      tricks: [
        trick(chest(7), chest(11), map(13), 'Map 13 is higher, but Chest was led.'),
        trick(map(4), parrot(14), map(6), 'Map was led, so even a Parrot 14 loses.'),
      ],
    },
  },
  {
    id: 'try',
    title: 'Your turn!',
    text: 'Ann led a Map. Which of your cards may you play? Tap them to find out.',
    scene: {
      t: 'try',
      plays: [
        { seat: 1, card: map(9) },
        { seat: 2, card: map(4) },
      ],
      hand: [map(6), parrot(14), ESCAPE],
    },
  },
  {
    id: 'roger',
    title: 'The Jolly Roger is trump',
    text:
      'The black suit beats the other three, whatever was led. You still have to follow suit ' +
      'first, so save it for when you run out.',
    scene: {
      t: 'tricks',
      tricks: [
        trick(parrot(14), roger(2), parrot(9), 'The smallest Jolly Roger beats a Parrot 14.'),
        trick(roger(5), roger(3), roger(11), 'Among Jolly Rogers, the highest wins.'),
      ],
    },
  },
  {
    id: 'escape',
    title: 'Escape!',
    text:
      'Already won all the tricks you wanted? An Escape loses on purpose. Like every special ' +
      'card, you may play it even when you could follow suit.',
    scene: {
      t: 'tricks',
      tricks: [trick(map(3), map(2), ESCAPE, 'You slip away, and Ann is stuck with the trick.')],
    },
  },
  {
    id: 'crew',
    title: 'Pirates, mermaids and the king',
    text: 'These beat every number card, and each other in a circle.',
    scene: {
      t: 'tricks',
      tricks: [
        trick(roger(14), MERMAID, PIRATE, 'Pirates beat mermaids.'),
        trick(PIRATE, SKULL_KING, chest(14), 'The Skull King beats pirates.'),
        trick(SKULL_KING, parrot(3), MERMAID, 'Mermaids beat the Skull King.'),
        trick(PIRATE, MERMAID, SKULL_KING, 'All three together? The mermaid wins.'),
      ],
    },
  },
  {
    id: 'extras',
    title: 'Stranger things at sea',
    text: 'The host can add these cards to the deck for a wilder game.',
    scene: {
      t: 'tricks',
      tricks: [
        trick(map(12), TIGRESS, map(5), 'The Tigress is a pirate if her player says so…', 'pirate'),
        trick(map(12), TIGRESS, map(5), '…or an Escape.', 'escape'),
        trick(
          chest(9),
          LOOT,
          chest(4),
          'Loot loses, but if Ann and Bo both hit their bids: +20 each.',
        ),
        trick(PIRATE, KRAKEN, roger(10), 'The Kraken drags the whole trick under.'),
        trick(
          PIRATE,
          WHALE,
          map(13),
          'The White Whale sinks special cards: the highest number wins.',
        ),
      ],
    },
  },
  {
    id: 'score',
    title: 'Counting your points',
    text:
      'Hit your bid for 20 points a trick. Miss it and lose 10 for each trick you were off. A bid ' +
      'of 0 wins or loses 10 for every card you were dealt.',
    scene: {
      t: 'scores',
      rounds: [
        { bid: 2, won: 2, dealt: 5 },
        { bid: 2, won: 3, dealt: 5 },
        { bid: 0, won: 0, dealt: 5 },
        { bid: 0, won: 1, dealt: 5 },
      ],
    },
  },
  {
    id: 'bonus',
    title: 'Bonus treasure',
    text: 'Some captures pay extra, but only if you also hit your bid that round.',
    scene: {
      t: 'tricks',
      bonus: true,
      tricks: [
        trick(parrot(14), parrot(6), parrot(10), 'A 14 in the trick you win.'),
        trick(parrot(3), roger(14), parrot(8), 'The Jolly Roger 14 is worth double.'),
        trick(MERMAID, chest(2), PIRATE, 'A pirate captures a mermaid.'),
        trick(PIRATE, SKULL_KING, map(7), 'The Skull King captures a pirate.'),
        trick(SKULL_KING, map(1), MERMAID, 'A mermaid captures the Skull King!'),
      ],
    },
  },
  {
    id: 'skills',
    title: 'Every pirate has a skill',
    text:
      'If the host turned skills on, winning a trick with a pirate lets you use theirs, except on ' +
      'the last trick of a round.',
    scene: { t: 'skills' },
  },
  {
    id: 'end',
    title: 'Ready to set sail',
    text:
      'The most points after the last round wins. You don’t have to remember it all: during a ' +
      'game, the Rules tab is there to look things up, and so is each card. Tap one on the table, ' +
      'or hold one in your hand.',
    scene: { t: 'end', cards: [MERMAID, PIRATE, SKULL_KING, TIGRESS, ESCAPE] },
  },
];
