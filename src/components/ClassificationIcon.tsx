import type { ReactNode } from 'react';
import { CLASSIFICATION_META } from '../analysis';
import type { Classification } from '../types';
import './panel.css';

interface Props {
  classification: Classification;
  size?: number;
  title?: string;
  className?: string;
}

const W = '#fff';

/** Text glyph (punctuation marks) drawn as SVG text so it scales crisply. */
const txt = (s: string, fs: number, dx = 0): ReactNode => (
  <text
    x={12 + dx}
    y={12}
    dy="0.36em"
    textAnchor="middle"
    fontSize={fs}
    fontWeight={900}
    fill={W}
    fontFamily="'Segoe UI', -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif"
    letterSpacing={-0.6}
  >
    {s}
  </text>
);

/** Original white glyphs on a 24x24 canvas, centred on (12,12). */
const GLYPH: Record<Classification, ReactNode> = {
  brilliant: txt('!!', 13.5, -0.3),
  great: txt('!', 15),
  best: <path d="M12 4.6l2.2 4.5 4.95.72-3.58 3.49.85 4.93L12 15.9l-4.42 2.33.85-4.93L4.85 9.82l4.95-.72z" fill={W} />,
  excellent: (
    <path
      d="M10.6 6.1c.4-.9 1.9-.9 2.1.5.2 1-.2 2.3-.6 3.2h4c1 0 1.7.9 1.5 1.8l-1 4.6c-.2.8-.9 1.3-1.7 1.3H9.6V10.3c.5-.5.9-1.4 1-4.2zM6 10.3h2.4v7.2H6z"
      fill={W}
    />
  ),
  good: <path d="M6.2 12.4l1.7-1.7 2.6 2.6 5.6-5.6 1.7 1.7-7.3 7.3z" fill={W} />,
  book: (
    <g fill={W}>
      <path d="M5.5 7.2c2.2-.6 4.4-.3 6 .9v9.3c-1.6-1.1-3.8-1.4-6-.9z" />
      <path d="M18.5 7.2c-2.2-.6-4.4-.3-6 .9v9.3c1.6-1.1 3.8-1.4 6-.9z" opacity="0.82" />
    </g>
  ),
  inaccuracy: txt('?!', 12.5, -0.2),
  mistake: txt('?', 15),
  miss: <path d="M8.3 6.9L12 10.6l3.7-3.7 1.4 1.4-3.7 3.7 3.7 3.7-1.4 1.4-3.7-3.7-3.7 3.7-1.4-1.4 3.7-3.7-3.7-3.7z" fill={W} />,
  blunder: txt('??', 12.5, -0.3),
  forced: <path d="M6 11h8.2l-3-3 1.4-1.4L18 12l-5.4 5.4-1.4-1.4 3-3H6z" fill={W} />,
};

/** Round colored badge with the classification's symbol (e.g. "!!", "?", "★"), rendered as crisp SVG. */
export function ClassificationIcon({ classification, size = 18, title, className }: Props) {
  const meta = CLASSIFICATION_META[classification];
  if (!meta) return null;
  return (
    <span
      className={`cls-icon gr-cls-icon${className ? ` ${className}` : ''}`}
      title={title ?? meta.label}
      aria-label={meta.label}
      role="img"
      style={{ width: size, height: size, minWidth: size }}
    >
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false">
        <circle cx="12" cy="12" r="12" fill={meta.color} />
        <circle cx="12" cy="12" r="11.5" fill="none" stroke="#000" strokeOpacity="0.12" />
        {GLYPH[classification]}
      </svg>
    </span>
  );
}
