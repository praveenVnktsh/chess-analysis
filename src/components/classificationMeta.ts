import { CLASSIFICATION_META } from '../analysis';
import type { Classification } from '../types';

export function classificationLabel(c: Classification): string {
  return CLASSIFICATION_META[c]?.label ?? c;
}

export function classificationColor(c: Classification): string {
  return CLASSIFICATION_META[c]?.color ?? '#888';
}
