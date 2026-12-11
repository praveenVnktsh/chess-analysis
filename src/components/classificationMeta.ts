import { CLASSIFICATION_META } from '../analysis';
import type { Classification } from '../types';

export function classificationLabel(c: Classification): string {
  return CLASSIFICATION_META[c]?.label ?? c;
}

export function classificationColor(c: Classification): string {
  return CLASSIFICATION_META[c]?.color ?? '#888';
}

/** Coach headline phrase, e.g. "Nf3 is a blunder". */
export const CLASSIFICATION_PHRASE: Record<Classification, string> = {
  brilliant: 'is brilliant',
  great: 'is a great move',
  best: 'is best',
  excellent: 'is excellent',
  good: 'is good',
  book: 'is a book move',
  inaccuracy: 'is an inaccuracy',
  mistake: 'is a mistake',
  miss: 'is a miss',
  blunder: 'is a blunder',
  forced: 'is forced',
};

/** Rows of the report table, in chess.com order. */
export const SUMMARY_ROWS: Classification[] = [
  'brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder',
];
