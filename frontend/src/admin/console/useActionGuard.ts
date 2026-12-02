import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * Double-press guard for the console's action column. Returns a wrapper that drops the call
 * for `ms` after `key` changed (the column got new actions: from a click or from the server,
 * e.g. the timer ran out or a team pressed its button) and after the last accepted call
 * (a double click whose second click arrives before the server answers).
 */
export function useActionGuard(key: string, ms = 600): (fn: () => void) => void {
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
