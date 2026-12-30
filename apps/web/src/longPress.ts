import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

const HOLD_MS = 450;
/** A finger wanders a little while it holds; further than this it is swiping. */
const SLOP_PX = 10;

/**
 * Holding a finger or the mouse button down, or right-clicking, runs `onHold`. The click that
 * follows a hold is dropped, so reading about a card never plays it.
 */
export function useLongPress(onHold: (() => void) | undefined) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const from = useRef({ x: 0, y: 0 });
  const fired = useRef(false);
  const cancel = () => clearTimeout(timer.current);
  useEffect(() => cancel, []);
  if (!onHold) return {};
  const hold = () => {
    cancel();
    fired.current = true;
    onHold();
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      cancel();
      fired.current = false;
      if (e.button !== 0) return;
      from.current = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(hold, HOLD_MS);
    },
    onPointerMove: (e: PointerEvent) => {
      if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > SLOP_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    // Also how the browser says that it took the touch over to scroll.
    onPointerCancel: cancel,
    // Android reports a long press this way too, in place of or as well as the timer.
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault();
      if (!fired.current) hold();
    },
    onClickCapture: (e: MouseEvent) => {
      // Enter and Space click with a detail of 0 and never follow a hold.
      if (fired.current && e.detail !== 0) e.stopPropagation();
      fired.current = false;
    },
  };
}
