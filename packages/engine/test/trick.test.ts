import { describe, expect, it } from 'vitest';
import { ledSuit, legalPlaysFor, resolveTrick, trickWinner } from '../src/index.ts';
import {
  chest,
  escape,
  map,
  mermaid,
  parrot,
  pirate,
  plays,
  roger,
  skullKing,
  tigress,
} from './helpers.ts';

const winnerCard = (...cards: Parameters<typeof plays>) => {
  const p = plays(...cards);
  const i = resolveTrick(p);
  return i === null ? null : p[i]?.card;
};

// Cases ported from skullking/models/card_test.go after review (Kraken/Whale cases wait for M5).
describe('trick winner', () => {
  it('highest card of the led suit wins', () => {
    expect(winnerCard(parrot(1), parrot(4), parrot(2))).toBe(parrot(4));
    expect(winnerCard(parrot(1), parrot(4), map(12))).toBe(parrot(4));
    expect(winnerCard(parrot(3), map(3), parrot(4), chest(10))).toBe(parrot(4));
  });
  it('highest Jolly Roger beats the led suit, whatever its value', () => {
    expect(winnerCard(map(14), map(3), roger(1), chest(10))).toBe(roger(1));
    expect(winnerCard(map(14), roger(2), roger(9))).toBe(roger(9));
  });
  it('pirate beats numbers and mermaid', () => {
    expect(winnerCard(map(13), chest(2), roger(1), pirate(), parrot(6))).toBe(pirate());
    expect(winnerCard(map(13), mermaid(), roger(1), pirate(), parrot(6))).toBe(pirate());
  });
  it('mermaid beats numbers, including trump', () => {
    expect(winnerCard(map(13), mermaid(), roger(1), parrot(6))).toBe(mermaid());
  });
  it('skull king beats pirates and trump', () => {
    expect(winnerCard(map(13), pirate(), roger(1), skullKing(), pirate('bendt'))).toBe(skullKing());
  });
  it('mermaid beats the skull king; with all three the first mermaid wins in any order', () => {
    expect(winnerCard(map(13), pirate(), roger(1), skullKing(), pirate('bendt'), mermaid())).toBe(
      mermaid(),
    );
    expect(winnerCard(mermaid(), skullKing(), pirate())).toBe(mermaid());
    expect(winnerCard(pirate(), skullKing(), mermaid())).toBe(mermaid());
    expect(winnerCard(skullKing(), pirate(), mermaid(0), mermaid(1))).toBe(mermaid(0));
  });
  it('the first of several pirates wins', () => {
    expect(winnerCard(map(1), pirate('bendt'), pirate('rosie'))).toBe(pirate('bendt'));
  });
  it('the first of several mermaids wins', () => {
    expect(winnerCard(map(1), mermaid(1), mermaid(0))).toBe(mermaid(1));
  });
  it('escapes never win while any other card is played', () => {
    expect(winnerCard(chest(1), escape(0), escape(1), escape(2))).toBe(chest(1));
    expect(winnerCard(escape(0), chest(1), escape(1), escape(2))).toBe(chest(1));
    expect(winnerCard(escape(0), chest(1), escape(1), pirate())).toBe(pirate());
    expect(winnerCard(escape(0), chest(1), escape(1), chest(2), escape(2))).toBe(chest(2));
  });
  it('all escapes: the first one played wins', () => {
    expect(winnerCard(escape(2), escape(0), escape(1), escape(4))).toBe(escape(2));
  });
  it('a number played after escapes sets the suit', () => {
    // Chest is led by the second card, so the higher parrot does not count.
    expect(winnerCard(escape(0), chest(2), parrot(13))).toBe(chest(2));
  });
  it('trickWinner returns the seat', () => {
    expect(trickWinner(plays(parrot(1), parrot(9)))).toBe(1);
  });
});

describe('Tigress', () => {
  it('as a pirate she beats a mermaid and is captured by the skull king', () => {
    expect(winnerCard([tigress(), 'pirate'], mermaid())).toBe(tigress());
    expect(winnerCard([tigress(), 'pirate'], skullKing())).toBe(skullKing());
  });
  it('as an escape she never wins against a card', () => {
    expect(winnerCard([tigress(), 'escape'], parrot(1))).toBe(parrot(1));
  });
});

describe('led suit', () => {
  it('numbered lead sets the suit', () => {
    expect(ledSuit(plays(chest(3), parrot(2)))).toBe('chest');
  });
  it('escape lead: next numbered card sets the suit, chains through escapes', () => {
    expect(ledSuit(plays(escape(0), escape(1), map(5)))).toBe('map');
    expect(ledSuit(plays([tigress(), 'escape'], map(5)))).toBe('map');
  });
  it('a character before any number means no suit', () => {
    expect(ledSuit(plays(pirate(), map(5)))).toBeNull();
    expect(ledSuit(plays(escape(), skullKing(), map(5)))).toBeNull();
    expect(ledSuit(plays(mermaid(), map(5)))).toBeNull();
    expect(ledSuit(plays([tigress(), 'pirate'], map(5)))).toBeNull();
  });
  it('is empty with no plays or only escapes', () => {
    expect(ledSuit([])).toBeNull();
    expect(ledSuit(plays(escape(), escape(1)))).toBeNull();
  });
});

describe('legalPlaysFor', () => {
  const hand = [parrot(2), chest(3), roger(4), escape(), pirate(), mermaid(), skullKing()];
  it('anything may be led', () => {
    expect(legalPlaysFor(hand, [])).toEqual(hand);
  });
  it('must follow the led suit; special cards are always allowed', () => {
    const legal = legalPlaysFor(hand, plays(chest(9)));
    expect(legal).toEqual([chest(3), escape(), pirate(), mermaid(), skullKing()]);
  });
  it('trump does not satisfy or replace the led suit', () => {
    expect(legalPlaysFor(hand, plays(parrot(9)))).not.toContain(roger(4));
  });
  it('any card is legal when you cannot follow', () => {
    expect(legalPlaysFor(hand, plays(map(9)))).toEqual(hand);
  });
  it('no suit to follow after a character lead', () => {
    expect(legalPlaysFor(hand, plays(pirate('bendt')))).toEqual(hand);
    expect(legalPlaysFor(hand, plays(escape(1), skullKing()))).toEqual(hand);
  });
  it('after an escape lead there is no suit until a number is played', () => {
    expect(legalPlaysFor(hand, plays(escape(1)))).toEqual(hand);
    expect(legalPlaysFor(hand, plays(escape(1), chest(9)))).not.toContain(parrot(2));
  });
  it('trump led: must follow with roger when held', () => {
    expect(legalPlaysFor(hand, plays(roger(1)))).not.toContain(parrot(2));
  });
});
