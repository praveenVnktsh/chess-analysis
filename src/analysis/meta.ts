import type { Classification } from '../types';

export const CLASSIFICATION_META: Record<Classification, { label: string; color: string; symbol: string }> = {
  brilliant: { label: 'Brilliant', color: '#26c2a3', symbol: '!!' },
  great: { label: 'Great', color: '#749bbf', symbol: '!' },
  best: { label: 'Best', color: '#81b64c', symbol: '★' },
  excellent: { label: 'Excellent', color: '#81b64c', symbol: '👍' },
  good: { label: 'Good', color: '#95b776', symbol: '✓' },
  book: { label: 'Book', color: '#a88865', symbol: '📖' },
  inaccuracy: { label: 'Inaccuracy', color: '#f7c631', symbol: '?!' },
  mistake: { label: 'Mistake', color: '#ffa459', symbol: '?' },
  miss: { label: 'Miss', color: '#ff7769', symbol: '✗' },
  blunder: { label: 'Blunder', color: '#fa412d', symbol: '??' },
  forced: { label: 'Forced', color: '#96af8b', symbol: '⟶' },
};

/** Display order used for summary tables (chess.com order). */
export const CLASSIFICATION_ORDER: Classification[] = [
  'brilliant', 'great', 'best', 'excellent', 'good', 'book',
  'inaccuracy', 'mistake', 'miss', 'blunder', 'forced',
];

export function emptyCounts(): Record<Classification, number> {
  const c = {} as Record<Classification, number>;
  for (const k of CLASSIFICATION_ORDER) c[k] = 0;
  return c;
}

/** Expected-points-loss thresholds (chess.com help center table). */
export const EP_THRESHOLDS = {
  excellent: 0.02,
  good: 0.05,
  inaccuracy: 0.1,
  mistake: 0.2,
} as const;
