export type BjorkTone = "ink" | "navy" | "cream" | "gold";

export interface BjorkTonePalette {
  /** Outline colour of the letters. */
  text: string;
  /** Pen-tip glow riding the leading end of each stroke. */
  accentInk: string;
}

/**
 * Tones tuned to the site palette (see `src/index.css`): `ink` for light
 * surfaces such as the cream sections, `cream` for the navy hero and footer,
 * `gold` for a metallic brand accent.
 */
export const BJORK_PALETTE: Record<BjorkTone, BjorkTonePalette> = {
  ink: { text: "#1e2d4a", accentInk: "#b08d57" },
  navy: { text: "#121a2c", accentInk: "#b08d57" },
  cream: { text: "#f4f1ec", accentInk: "#d4c4a0" },
  gold: { text: "#b08d57", accentInk: "#1e2d4a" },
};
