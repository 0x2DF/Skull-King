// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { legalPlaysFor, resolveTrick } from '@skull-king/engine';
import { cardLabel } from '../src/cards.ts';
import { Home } from '../src/components/Home.tsx';
import { HowToPlay } from '../src/components/HowToPlay.tsx';
import { LESSONS } from '../src/lessons.ts';
import { useStore } from '../src/state/store.ts';

/** The cards that have to win, as the lesson's words say they do. */
const WINNERS: Record<string, (string | null)[]> = {
  trick: ['Parrot 12'],
  follow: ['Chest 11', 'Map 6'],
  roger: ['Jolly Roger 2', 'Jolly Roger 11'],
  escape: ['Map 3'],
  crew: ['Pirate Rosie', 'Skull King', 'Mermaid Alyra', 'Mermaid Alyra'],
  extras: ['Tigress (as pirate)', 'Map 12', 'Chest 9', null, 'Map 13'],
  bonus: ['Parrot 14', 'Jolly Roger 14', 'Pirate Rosie', 'Skull King', 'Mermaid Alyra'],
};

beforeEach(() => {
  vi.useFakeTimers();
  history.replaceState(null, '', '/');
  useStore.setState({ view: null, status: 'open' });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const open = (id: string) => {
  const { container } = render(<HowToPlay onClose={() => {}} />);
  for (let i = LESSONS.findIndex((l) => l.id === id); i > 0; i--)
    fireEvent.click(screen.getByText('Next'));
  return container;
};
const caption = (c: HTMLElement) => c.querySelector('.lesson-caption')?.textContent ?? '';
/** Lets a scene run to its end, noting every caption on the way. */
const watch = (c: HTMLElement) => {
  const seen: string[] = [];
  for (let i = 0; i < 400; i++) {
    const now = caption(c);
    if (now && now !== seen.at(-1)) seen.push(now);
    act(() => vi.advanceTimersByTime(100));
  }
  return seen;
};

describe('the lesson', () => {
  it('has tricks that go the way it says, by the game’s own rules', () => {
    const played = LESSONS.flatMap((l) =>
      l.scene.t === 'tricks' ? [[l.id, l.scene] as const] : [],
    );
    expect(played.map(([id]) => id)).toEqual(Object.keys(WINNERS));
    for (const [id, scene] of played) {
      const won = scene.tricks.map(({ plays }) => {
        const i = resolveTrick(plays, 3);
        return i === null ? null : cardLabel(plays[i]!.card, plays[i]!.as);
      });
      expect(won).toEqual(WINNERS[id]);
    }
  });
  it('plays every trick, then says who won and why', () => {
    const c = open('extras');
    expect(caption(c)).toBe('');
    expect(c.querySelectorAll('.lesson-stage .card')).toHaveLength(1);
    const seen = watch(c);
    expect(seen).toHaveLength(5);
    expect(seen[0]).toMatch(/^Bo wins the trick/);
    expect(seen[3]).toMatch(/^Nobody wins the trick/);
    expect(seen[4]).toMatch(/^You win the trick/);
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(c.querySelectorAll('.lesson-stage .card')).toHaveLength(1);
  });
  it('pays the bonuses the game does', () => {
    const gains = watch(open('bonus')).map((t) => /[+]\d+/.exec(t)?.[0]);
    expect(gains).toEqual(['+10', '+20', '+20', '+30', '+40']);
  });
  it('scores bids as the game does', () => {
    const c = open('score');
    const points: string[] = [];
    for (let i = 0; i < 400; i++) {
      const now = c.querySelector('.lesson-points')?.textContent;
      if (now && now !== points.at(-1)) points.push(now);
      act(() => vi.advanceTimersByTime(100));
    }
    expect(points).toEqual(['+40', '−10', '+50', '−50']);
  });
  it('lets you try which cards may be played', () => {
    const c = open('try');
    const scene = LESSONS.find((l) => l.id === 'try')!.scene;
    if (scene.t !== 'try') throw new Error('not a try');
    const cards = within(screen.getByRole('group', { name: 'Your cards' }));
    const legal = legalPlaysFor(scene.hand, scene.plays);
    expect(legal.length).toBeLessThan(scene.hand.length);
    for (const card of scene.hand) {
      fireEvent.click(cards.getByLabelText(cardLabel(card)));
      expect(caption(c)).toMatch(legal.includes(card) ? /^Yes!/ : /^No\./);
    }
  });
  it('turns pages with buttons and arrow keys, and ends with Done', () => {
    const close = vi.fn();
    render(<HowToPlay onClose={close} />);
    expect(screen.getByText('Back')).toHaveProperty('disabled', true);
    for (const l of LESSONS) {
      expect(screen.getByRole('heading').textContent).toBe(l.title);
      fireEvent.keyDown(window, { key: 'ArrowRight' });
    }
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByRole('heading').textContent).toBe(LESSONS.at(-2)!.title);
    fireEvent.click(screen.getByText('Next'));
    expect(close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Done'));
    expect(close).toHaveBeenCalledOnce();
  });
  it('opens from the title screen and goes back to it', () => {
    render(<Home />);
    fireEvent.click(screen.getByText('How to play'));
    expect(screen.getByRole('heading', { name: LESSONS[0]!.title })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByText('Create room')).toBeTruthy();
  });
});
