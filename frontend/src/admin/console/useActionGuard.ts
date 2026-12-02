import { useCallback, useLayoutEffect, useRef } from "react";

export type Guard = (fn: () => void) => void;

/**
 * Double-press guard. Returns a wrapper that drops the call for `ms` after `key` changed
 * (the column got new actions: from a click or from the server, e.g. the timer ran out or
 * a team pressed its button) and after the last accepted call (a double click whose second
 * click arrives before the server answers). With a constant key it blocks only after mount
 * and after an accepted call.
 * Used by the action column (with its team rows), «Отменить» and the centre's question arrows.
 */
export function useActionGuard(key: string, ms = 600): Guard {
  const blockedUntil = useRef(0);
  // a layout effect runs before the browser paints the new buttons, so no click or key gets in between
  useLayoutEffect(() => {
    blockedUntil.current = Date.now() + ms;
  }, [key, ms]);
  return useCallback(
    (fn: () => void) => {
      const now = Date.now();
      if (now < blockedUntil.current) return;
      blockedUntil.current = now + ms;
      fn();
    },
    [ms],
  );
}
