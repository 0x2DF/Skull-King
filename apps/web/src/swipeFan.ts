import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from 'react';
import { fanPose, handFits } from './layout.ts';

const slotsOf = (el: HTMLElement) => [...el.children] as HTMLElement[];

/** Distance between two neighbouring cards, and the width of a whole one (the last slot). */
function sizes(el: HTMLElement): { step: number; card: number } {
  const slots = slotsOf(el);
  const step = (slots[1]?.offsetLeft ?? 0) - (slots[0]?.offsetLeft ?? 0);
  return { step, card: slots.at(-1)?.offsetWidth ?? 0 };
}

/** Fans the cards out around whichever one is in the middle. */
function pose(el: HTMLElement): void {
  const { step, card } = sizes(el);
  if (step <= 0) return;
  slotsOf(el).forEach((slot, i) => {
    const { x, y, tilt } = fanPose(i - el.scrollLeft / step, card - step);
    // On the slot's child: a transform on the slot itself would move the point it snaps to.
    const inner = slot.firstElementChild as HTMLElement;
    inner.style.transform = `translate(${x}px, ${y}px) rotate(${tilt}deg)`;
  });
}

/**
 * A hand too wide for the screen becomes a fan that is swiped sideways. Fingers use the browser's
 * own scrolling, with its momentum and snapping; a mouse can drag. `deal` changes with each new
 * hand, which starts at its middle card.
 */
export function useSwipeFan(ref: RefObject<HTMLElement | null>, count: number, deal: number) {
  const [swipe, setSwipe] = useState(false);
  const dragged = useRef(false);
  const present = count > 0;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !present) return;
    const measure = () => {
      const card = el.querySelector<HTMLElement>('.card')?.offsetWidth ?? 0;
      setSwipe(!handFits(count, el.clientWidth, card));
      if (el.classList.contains('swipe')) pose(el);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref, present, count]);

  const centre = useCallback(
    (i: number, behavior: ScrollBehavior = 'smooth') => {
      const el = ref.current;
      if (!el || !swipe) return;
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollTo({ left: i * sizes(el).step, behavior: still ? 'instant' : behavior });
    },
    [ref, swipe],
  );

  const centred = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !present) return;
    if (!swipe) {
      centred.current = null;
      for (const slot of slotsOf(el)) (slot.firstElementChild as HTMLElement).style.transform = '';
      return;
    }
    if (centred.current !== deal) {
      centred.current = deal;
      centre(Math.floor((count - 1) / 2), 'instant');
    }
    pose(el);
  }, [ref, present, swipe, count, deal, centre]);

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    const el = ref.current;
    dragged.current = false;
    if (!el || !swipe || e.pointerType !== 'mouse' || e.button !== 0) return;
    const from = { x: e.clientX, left: el.scrollLeft };
    const move = (m: globalThis.PointerEvent) => {
      if (!dragged.current && Math.abs(m.clientX - from.x) <= 5) return;
      dragged.current = true;
      el.classList.add('dragging');
      el.scrollLeft = from.left - (m.clientX - from.x);
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      if (!dragged.current) return;
      el.classList.remove('dragging');
      centre(Math.round(el.scrollLeft / sizes(el).step));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };

  // Letting go of a drag over a card must not play it. A key press (detail 0) is never a drag.
  const onClickCapture = (e: MouseEvent) => {
    if (dragged.current && e.detail !== 0) e.stopPropagation();
    dragged.current = false;
  };

  const onScroll = () => {
    if (swipe && ref.current) pose(ref.current);
  };

  return { swipe, centre, handlers: { onPointerDown, onClickCapture, onScroll } };
}
