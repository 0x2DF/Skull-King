import type { GameEvent, SeatIdx } from '@skull-king/engine';
import { pick, type Rng } from './types.ts';

/** A line of table talk, and the seat that says it. */
export interface Taunt {
  seat: SeatIdx;
  text: string;
}

/** `{name}` is replaced by the name of whoever the line is aimed at. */
const LINES = {
  start: [
    'Say goodbye to your doubloons, landlubbers.',
    'I have seen better crews on a sinking raft.',
    'Deal them out. I could use an easy win.',
    'Last one in the standings swabs the deck!',
  ],
  gloat: [
    'That trick is mine. Weep quietly.',
    'Too easy. Were you even trying?',
    'Yoink! Straight into me treasure chest.',
    'I would apologise, but I am not sorry.',
  ],
  jeer: [
    'Enjoy that one, {name}. It will not happen again.',
    'Even a barnacle wins a trick now and then, {name}.',
    'Did you mean to take that, {name}?',
    'Beginner’s luck, {name}.',
  ],
  kraken: [
    'The Kraken has better taste than to pick any of you.',
    'All that scheming, and the squid gets it.',
    'Nobody wins! Which is the closest some of you will get.',
  ],
  missed: [
    'Counting is hard, eh, {name}?',
    '{name}, did you bid with your eyes shut?',
    'Walk the plank, {name}. That bid was shameful.',
    'I have met parrots who bid better than {name}.',
  ],
  nailed: [
    'Called it. Exactly as I said.',
    'Bid it, took it. Take notes.',
    'Precision, mateys. Look it up.',
  ],
  champion: [
    'Bow to your captain!',
    'Beaten by a bot. How will you tell your families?',
    'I will spend your gold wisely. Probably on a bigger hat.',
  ],
  sore: [
    'Rigged! {name} marked the cards.',
    'Enjoy it, {name}. I let you win.',
    'The sea was against me. And so was {name}.',
  ],
};

/** How often each kind of moment draws a comment, so the chat is lively rather than flooded. */
const CHANCE = { gloat: 0.3, jeer: 0.15, kraken: 0.4, round: 0.6 };

/**
 * What a bot has to say about a game event, if anything. `speakers` are the seats allowed to
 * talk and `names` is indexed by seat. Only public information is used.
 */
export function trashTalk(
  event: GameEvent,
  speakers: readonly SeatIdx[],
  names: readonly string[],
  rng: Rng,
): Taunt | null {
  if (speakers.length === 0) return null;
  const say = (kind: keyof typeof LINES, seat: SeatIdx, target?: SeatIdx): Taunt => ({
    seat,
    text: pick(LINES[kind], rng).replaceAll('{name}', () => names[target ?? seat] ?? 'matey'),
  });

  switch (event.e) {
    case 'gameStarted':
      return say('start', pick(speakers, rng));
    case 'trickWon': {
      const { winner } = event;
      if (winner === null) return rng() < CHANCE.kraken ? say('kraken', pick(speakers, rng)) : null;
      if (speakers.includes(winner)) return rng() < CHANCE.gloat ? say('gloat', winner) : null;
      return rng() < CHANCE.jeer ? say('jeer', pick(speakers, rng), winner) : null;
    }
    case 'roundScored': {
      if (rng() >= CHANCE.round) return null;
      const seats = event.result.seats;
      const missed = seats.flatMap((r, seat) => (r.bid === r.won ? [] : [seat]));
      if (missed.length > 0) {
        const target = pick(missed, rng);
        const others = speakers.filter((s) => s !== target);
        if (others.length > 0) return say('missed', pick(others, rng), target);
      }
      const hit = speakers.filter((s) => !missed.includes(s));
      return hit.length > 0 ? say('nailed', pick(hit, rng)) : null;
    }
    case 'gameOver': {
      const winners = event.ranks.flatMap((rank, seat) => (rank === 1 ? [seat] : []));
      const champions = winners.filter((s) => speakers.includes(s));
      if (champions.length > 0) return say('champion', pick(champions, rng));
      return say('sore', pick(speakers, rng), winners[0]);
    }
    default:
      return null;
  }
}
