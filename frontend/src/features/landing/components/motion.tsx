import type { ReactNode } from 'react';
import { motion } from 'framer-motion';

/** Gentle ease-out — the "settle into place" feel used across the landing page. */
const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

type RevealProps = {
  children: ReactNode;
  className?: string;
  /** Seconds to wait before animating (use for sibling staggers). */
  delay?: number;
  /** Vertical travel in px. Kept small: subtle, not bouncy. */
  y?: number;
  /** Horizontal travel in px, for two-column sections. */
  x?: number;
  duration?: number;
  /** "mount" plays on load (hero), "view" plays once on first scroll into view. */
  trigger?: 'mount' | 'view';
  /** Render as `li` so staggered list markup stays valid inside `ul`. */
  as?: 'div' | 'li';
};

/**
 * Fade-and-settle reveal. Under `prefers-reduced-motion` (honoured globally
 * via `MotionConfig`) only the opacity fade plays; the movement is skipped.
 */
export function Reveal({
  children,
  className,
  delay = 0,
  y = 20,
  x = 0,
  duration = 0.55,
  trigger = 'view',
  as = 'div',
}: RevealProps) {
  const from = { opacity: 0, y, x };
  const to = { opacity: 1, y: 0, x: 0 };
  const transition = { duration, delay, ease: EASE };
  const viewport = { once: true, amount: 0.25 } as const;

  if (as === 'li') {
    return (
      <motion.li
        className={className}
        initial={from}
        {...(trigger === 'mount'
          ? { animate: to }
          : { whileInView: to, viewport })}
        transition={transition}
      >
        {children}
      </motion.li>
    );
  }
  return (
    <motion.div
      className={className}
      initial={from}
      {...(trigger === 'mount'
        ? { animate: to }
        : { whileInView: to, viewport })}
      transition={transition}
    >
      {children}
    </motion.div>
  );
}
