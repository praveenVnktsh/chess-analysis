import { CLASSIFICATION_META } from '../analysis';
import type { Classification } from '../types';

interface Props {
  classification: Classification;
  size?: number;
  title?: string;
  className?: string;
}

/** Round colored badge with the classification's symbol (e.g. "!!", "?", "★"). */
export function ClassificationIcon({ classification, size = 18, title, className }: Props) {
  const meta = CLASSIFICATION_META[classification];
  if (!meta) return null;
  const symbol = meta.symbol;
  const fontSize = size * ([...symbol].length >= 2 ? 0.5 : 0.62);
  return (
    <span
      className={`cls-icon${className ? ` ${className}` : ''}`}
      title={title ?? meta.label}
      aria-label={meta.label}
      style={{
        width: size,
        height: size,
        minWidth: size,
        background: meta.color,
        fontSize,
      }}
    >
      {symbol}
    </span>
  );
}
