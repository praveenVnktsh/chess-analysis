import { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import type { Arrow, Piece, Square } from 'react-chessboard/dist/chessboard/types';
import type { Classification } from '../types';
import { ClassificationIcon } from './ClassificationIcon';
import { classificationColor } from './classificationMeta';
import { squareOrigin } from './chessUtils';

export interface BoardArrow {
  from: string;
  to: string;
  color: string;
}

interface Props {
  fen: string;
  orientation: 'white' | 'black';
  width: number;
  lastMove?: { from: string; to: string } | null;
  classification?: Classification | null;
  arrows?: BoardArrow[];
  /** Return true if the move was accepted. */
  onMove?: (from: string, to: string, promotion?: string) => boolean;
  /** DOM id for the underlying board (must be unique per page). */
  id?: string;
}

const LIGHT = '#ebecd0';
const DARK = '#739552';

function hexToRgba(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Chessboard with last-move highlight tinted by classification, engine arrows and a badge on the destination square. */
export function Board({ fen, orientation, width, lastMove, classification, arrows, onMove, id = 'review-board' }: Props) {
  // Click-to-move: first click selects a piece of the side to move, second click on a target plays it.
  const [selected, setSelected] = useState<{ fen: string; square: string } | null>(null);
  const sel = selected && selected.fen === fen && onMove ? selected.square : null;
  const targets = useMemo(() => {
    if (!sel) return [] as string[];
    try {
      return new Chess(fen).moves({ square: sel as Square, verbose: true }).map((m) => m.to as string);
    } catch {
      return [];
    }
  }, [fen, sel]);

  const squareStyles = useMemo(() => {
    const styles: Record<string, Record<string, string | number>> = {};
    if (lastMove) {
      const tint = classification ? hexToRgba(classificationColor(classification), 0.5) : 'rgba(255, 255, 51, 0.45)';
      for (const sq of [lastMove.from, lastMove.to]) styles[sq] = { background: tint };
    }
    if (sel) styles[sel] = { background: 'rgba(255, 255, 51, 0.55)' };
    for (const t of targets) {
      styles[t] = { ...(styles[t] ?? {}), backgroundImage: 'radial-gradient(circle, rgba(0,0,0,0.28) 22%, transparent 24%)' };
    }
    return styles;
  }, [lastMove, classification, sel, targets]);

  const onSquareClick = (square: Square) => {
    if (!onMove) return;
    const turn = fen.split(' ')[1];
    const pieceColor = pieceColorAt(fen, square);
    if (sel && targets.includes(square)) {
      setSelected(null);
      onMove(sel, square, isPromotionMove(fen, sel, square) ? 'q' : undefined);
      return;
    }
    if (pieceColor === turn && square !== sel) setSelected({ fen, square });
    else setSelected(null);
  };

  const customArrows = useMemo<Arrow[]>(
    () => (arrows ?? []).filter((a) => a.from !== a.to).map((a) => [a.from as Square, a.to as Square, a.color]),
    [arrows],
  );

  const sq = width / 8;
  const badgeSize = Math.max(16, Math.round(sq * 0.36));
  let badgePos: { left: number; top: number } | null = null;
  if (lastMove && classification) {
    const o = squareOrigin(lastMove.to, orientation, sq);
    badgePos = {
      left: Math.min(width - badgeSize * 0.75, o.x + sq - badgeSize * 0.6),
      top: Math.max(-badgeSize * 0.3, o.y - badgeSize * 0.35),
    };
  }

  return (
    <div className="board-wrap" style={{ width, height: width }}>
      <Chessboard
        id={id}
        position={fen}
        boardWidth={width}
        boardOrientation={orientation}
        customSquareStyles={squareStyles}
        customArrows={customArrows}
        customLightSquareStyle={{ backgroundColor: LIGHT }}
        customDarkSquareStyle={{ backgroundColor: DARK }}
        customBoardStyle={{ borderRadius: '4px', boxShadow: '0 6px 20px rgba(0,0,0,0.45)' }}
        customNotationStyle={{ fontWeight: 700, fontSize: `${Math.max(10, Math.round(sq * 0.17))}px` }}
        animationDuration={180}
        arePiecesDraggable={!!onMove}
        onSquareClick={onSquareClick}
        onPieceDrop={(from: Square, to: Square, piece: Piece) => {
          if (!onMove) return false;
          setSelected(null);
          const promo = piece[1] && piece[1] !== 'P' && isPromotionMove(fen, from, to) ? piece[1].toLowerCase() : undefined;
          return onMove(from, to, promo);
        }}
      />
      {badgePos && classification ? (
        <div className="board-badge" style={{ left: badgePos.left, top: badgePos.top }}>
          <ClassificationIcon classification={classification} size={badgeSize} />
        </div>
      ) : null}
    </div>
  );
}

/** Colour ('w'/'b') of the piece on `square` in `fen`, or null if empty. */
function pieceColorAt(fen: string, square: string): 'w' | 'b' | null {
  const rows = fen.split(' ')[0].split('/');
  const file = square.charCodeAt(0) - 97;
  const row = rows[8 - Number(square[1])] ?? '';
  let col = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) {
      col += Number(ch);
      continue;
    }
    if (col === file) return ch === ch.toUpperCase() ? 'w' : 'b';
    col++;
  }
  return null;
}

/** True when a pawn on the 7th/2nd rank moves to the last rank in this position. */
function isPromotionMove(fen: string, from: string, to: string): boolean {
  const rows = fen.split(' ')[0].split('/');
  const file = from.charCodeAt(0) - 97;
  const rank = Number(from[1]);
  const row = rows[8 - rank] ?? '';
  let col = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) {
      col += Number(ch);
      continue;
    }
    if (col === file) return (ch === 'P' && to[1] === '8') || (ch === 'p' && to[1] === '1');
    col++;
  }
  return false;
}
