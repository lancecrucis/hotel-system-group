import { useCallback, useEffect, useRef } from "react";
import type { RefObject } from "react";

type FrameFn = (dt: number) => boolean;

export interface VisibleLoopOptions {
  /** When false the loop stays parked (reduced motion, frozen previews). */
  enabled?: boolean;
}

/**
 * Drives `frame(dt)` on animation frames while the element is on screen.
 *
 * - `frame` receives elapsed seconds and returns whether it still has work;
 *   once it reports idle the loop parks instead of burning frames.
 * - `wake()` forces at least one more run — used for hover input and to start
 *   after a trigger fires.
 * - Scrolling the element out of view parks the loop; re-entering view wakes
 *   it, so animations resume when the user scrolls back.
 */
export function useVisibleLoop(
  ref: RefObject<HTMLElement | null>,
  frame: FrameFn,
  { enabled = true }: VisibleLoopOptions = {},
): { wake: () => void } {
  const frameRef = useRef(frame);
  const enabledRef = useRef(enabled);
  const visibleRef = useRef(true);
  const forcedRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const lastRef = useRef(0);

  useEffect(() => {
    frameRef.current = frame;
  }, [frame]);
  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  const stop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastRef.current = 0;
  }, []);

  const tick = useCallback(function tickFrame(now: number): void {
    rafRef.current = null;
    if (!enabledRef.current) {
      lastRef.current = 0;
      return;
    }
    const last = lastRef.current;
    // Clamp long gaps (tab hidden, debugger) so springs don't explode.
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    lastRef.current = now;
    const forced = forcedRef.current;
    forcedRef.current = false;
    if (!visibleRef.current && !forced) {
      lastRef.current = 0;
      return;
    }
    const busy = frameRef.current(dt);
    if (busy || forced || forcedRef.current) {
      rafRef.current = requestAnimationFrame(tickFrame);
    } else {
      lastRef.current = 0;
    }
  }, []);

  const schedule = useCallback(() => {
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(tick);
    }
  }, [tick]);

  const wake = useCallback(() => {
    forcedRef.current = true;
    if (enabledRef.current) schedule();
  }, [schedule]);

  // Start when enabled becomes true, park when it flips off (and on unmount).
  useEffect(() => {
    if (enabled) {
      forcedRef.current = true;
      schedule();
    } else {
      stop();
    }
    return stop;
  }, [enabled, schedule, stop]);

  // Track visibility so off-screen calendars don't animate.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      visibleRef.current = true;
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        visibleRef.current = entry.isIntersecting;
        if (entry.isIntersecting && enabledRef.current) {
          forcedRef.current = true;
          schedule();
        }
      },
      { threshold: 0.1 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, schedule]);

  return { wake };
}
