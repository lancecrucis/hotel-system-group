import type { BjorkTone } from "./palette";

export const DEFAULT_BJORK_TONE: BjorkTone = "ink";

/**
 * Resolves the tone a stroke-draw instance should paint with. Kept as a hook
 * so a theme context or CSS-variable driven tone can be added later without
 * touching call sites.
 */
export function useBjorkTone(tone?: BjorkTone): BjorkTone {
  return tone ?? DEFAULT_BJORK_TONE;
}
