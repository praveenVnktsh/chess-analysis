import { winChance } from '../analysis';
import type { Score } from '../types';
import { formatBarScore, scoreSide } from './chessUtils';
import './board.css';

interface Props {
  score: Score | undefined;
  orientation: 'white' | 'black';
  height: number;
  /** Final result override, e.g. "1-0" at checkmate. */
  resultLabel?: string;
  loading?: boolean;
  /** Position FEN; lets a mate-0 (checkmate on board) score resolve to the winner. */
  fen?: string;
  /** Bar width in px (must match the width the board layout reserves). Default 26. */
  width?: number;
}

/** Vertical evaluation bar (chess.com style). White portion grows from White's side of the board. */
export function EvalBar({ score, orientation, height, resultLabel, loading, fen, width = 26 }: Props) {
  const whitePct = score ? Math.min(100, Math.max(0, winChance(score, 'w', fen))) : 50;
  const side = scoreSide(score) ?? (whitePct < 50 ? 'b' : 'w');
  const label = resultLabel ?? formatBarScore(score);
  const whiteAtBottom = orientation === 'white';
  // Label sits on the end of the bar belonging to the side that is better.
  const labelAtBottom = (side === 'w') === whiteAtBottom;
  const fontSize = width < 22 ? 9 : 11;
  return (
    <div
      className={`eval-bar cb-evalbar${loading ? ' loading' : ''}`}
      style={{ height, width }}
      title={score ? `Evaluation ${label}` : 'Evaluation'}
    >
      <div
        className="eval-bar-white cb-evalbar-white"
        style={{
          height: `${whitePct}%`,
          [whiteAtBottom ? 'bottom' : 'top']: 0,
        }}
      />
      <span
        className={`eval-bar-label cb-evalbar-label ${side === 'w' ? 'on-white' : 'on-black'}`}
        style={{ ...(labelAtBottom ? { bottom: 5 } : { top: 5 }), fontSize }}
      >
        {label}
      </span>
    </div>
  );
}
