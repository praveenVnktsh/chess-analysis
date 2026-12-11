/** Arrow colour for Maia ("strong human") suggestions — distinct from Stockfish's green/blue arrows. */
export const MAIA_ARROW = 'rgba(176, 102, 230, 0.85)';
/** Lighter Maia arrows for 2nd/3rd choices. */
export const MAIA_ARROW_2 = 'rgba(176, 102, 230, 0.55)';
export const MAIA_ARROW_3 = 'rgba(176, 102, 230, 0.35)';

/** Format a probability 0..1 as a short percentage. */
export function pct(p: number): string {
  if (p >= 0.995) return '>99%';
  if (p < 0.005) return '<1%';
  return `${Math.round(p * 100)}%`;
}
