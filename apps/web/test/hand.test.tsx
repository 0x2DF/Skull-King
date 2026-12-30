// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARDS, defaultConfig, type GameView } from '@skull-king/engine';
import type { RoomView } from '@skull-king/protocol';
import { CardTag } from '../src/components/CardTag.tsx';
import { Hand } from '../src/components/Hand.tsx';
import { fanPose, handFits } from '../src/layout.ts';
import { useStore } from '../src/state/store.ts';

const STEP = 44;
const CARD = 104;
let sent: unknown[][] = [];
let scrolledTo: number[] = [];

const show = (hand: number[], width: number, legal = hand) => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
  const game = {
    viewer: 0,
    config: defaultConfig(3),
    round: 9,
    phase: { t: 'playing', turn: 0, deadline: 0 },
    hand,
    legal,
  } as unknown as GameView;
  useStore.setState({ view: { game } as RoomView });
  return render(<Hand />);
};

beforeEach(() => {
  sent = [];
  scrolledTo = [];
  useStore.setState({ send: ((...a: unknown[]) => sent.push(a)) as never });
  // jsdom has no layout: give the slots and cards the sizes they have on a phone.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(CARD);
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return [...(this.parentElement?.children ?? [])].indexOf(this) * STEP;
  });
  Element.prototype.scrollTo = function (this: Element, o?: unknown) {
    this.scrollLeft = (o as ScrollToOptions).left ?? 0;
    scrolledTo.push(this.scrollLeft / STEP);
  } as never;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (Element.prototype as Partial<Element>).scrollTo;
});

const ten = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const hand = () => screen.getByRole('group', { name: 'Your hand' });

describe('hand layout', () => {
  it('swipes only a hand of six or more that is too wide', () => {
    expect(handFits(5, 300, CARD)).toBe(true);
    expect(handFits(6, 374, CARD)).toBe(false);
    expect(handFits(10, 1000, CARD)).toBe(true);
  });
  it('never covers the middle card, and moves the ones to its right clear of it', () => {
    const aside = CARD - STEP;
    expect(fanPose(0, aside)).toEqual({ x: 0, y: -12, tilt: 0 });
    expect(STEP + fanPose(1, aside).x).toBe(CARD);
    expect(fanPose(-1, aside).x).toBe(0);
  });
  it('lies side by side when it fits', () => {
    show(ten.slice(0, 5), 374);
    expect(hand().classList.contains('swipe')).toBe(false);
    expect(scrolledTo).toEqual([]);
  });
});

describe('swiped hand', () => {
  it('starts at the middle card and plays any card with one tap', () => {
    show(ten, 374);
    expect(hand().classList.contains('swipe')).toBe(true);
    expect(scrolledTo).toEqual([4]);
    fireEvent.click(screen.getByLabelText('Parrot 9'), { detail: 1 });
    expect(sent).toEqual([['play', { card: 9 }]]);
  });
  it('brings the card reached with the arrow keys to the middle', () => {
    show(ten, 374, [3, 4]);
    fireEvent.keyDown(document.body, { key: 'ArrowRight' }); // the first playable card
    expect(document.activeElement).toBe(screen.getByLabelText('Parrot 3'));
    expect(scrolledTo.at(-1)).toBe(2);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByLabelText('Parrot 4'));
    expect(scrolledTo.at(-1)).toBe(3);
  });
  it('does not play the card a mouse drag ends on', () => {
    show(ten, 374);
    const card = screen.getByLabelText('Parrot 5');
    const at = (clientX: number) => ({ clientX, button: 0, pointerType: 'mouse' });
    fireEvent(card, new PointerEvent('pointerdown', { ...at(200), bubbles: true }));
    fireEvent(window, new PointerEvent('pointermove', at(110)));
    fireEvent(window, new PointerEvent('pointerup', at(110)));
    fireEvent.click(card, { detail: 1 });
    expect(sent).toEqual([]);
    expect(scrolledTo.at(-1)).toBe(6); // 90px further on, settled on the nearest card
    fireEvent.click(card, { detail: 1 });
    expect(sent).toHaveLength(1);
  });
});

describe('card tag', () => {
  it('shows a number or a name for every card in the deck', () => {
    for (const kind of CARDS.values()) {
      const { container } = render(<CardTag kind={kind} />);
      const text = container.querySelector('.card-tag')?.textContent;
      expect(text).toMatch(kind.kind === 'number' ? /^\d+$/ : /^[A-Z][A-Za-z ]+$/);
      cleanup();
    }
  });
});
