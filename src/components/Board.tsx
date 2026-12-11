import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import type { Piece, Square } from 'react-chessboard/dist/chessboard/types';
import type { Classification } from '../types';
import { ClassificationIcon } from './ClassificationIcon';
import { squareOrigin } from './chessUtils';
import { CUSTOM_PIECES, preloadPieces } from './pieces';
import './board.css';

export interface BoardArrow {
  from: string;
  to: string;
  color: string;
}

interface Props {
  fen: string;
  orientation: 'white' | 'black';
  /** Size of the 8x8 playing surface in px (coordinate gutters are added outside it). */
  width?: number;
  /** Alias of `width`; wins when both are given. */
  boardWidth?: number;
  lastMove?: { from: string; to: string } | null;
  classification?: Classification | null;
  arrows?: BoardArrow[];
  /** Return true if the move was accepted. */
  onMove?: (from: string, to: string, promotion?: string) => boolean;
  /** DOM id for the underlying board (must be unique per page). */
  id?: string;
  /** Render rank numbers / file letters outside the board (default true). */
  coordinates?: boolean;
}

/** Width of the rank-number column rendered left of the board when `coordinates` is on. */
export const BOARD_RANK_GUTTER = 22;
/** Height of the file-letter row rendered below the board when `coordinates` is on. */
export const BOARD_FILE_GUTTER = 24;

/** Outer footprint of <Board> for a given playing-surface size. */
export function boardFootprint(width: number, coordinates = true): { width: number; height: number; offsetLeft: number } {
  return coordinates
    ? { width: width + BOARD_RANK_GUTTER, height: width + BOARD_FILE_GUTTER, offsetLeft: BOARD_RANK_GUTTER }
    : { width, height: width, offsetLeft: 0 };
}

/** Recommended colour for the engine best-move arrow. */
export const BEST_ARROW_COLOR = 'rgba(150, 188, 75, 0.8)';

const LIGHT = '#ebecd0';
const DARK = '#739552';
const HL_LIGHT = '#f5f682';
const HL_DARK = '#b9ca43';

/** Legacy arrow colours from callers mapped to the chess.com-like palette. */
const ARROW_ALIASES: Record<string, string> = {
  'rgba(110, 190, 60, 0.85)': BEST_ARROW_COLOR,
};

function isDarkSquare(square: string): boolean {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  return (file + rank) % 2 === 1;
}

function highlight(square: string): string {
  return isDarkSquare(square) ? HL_DARK : HL_LIGHT;
}

/** Split a CSS colour into an opaque colour + alpha, so overlapping arrow parts don't darken. */
function splitAlpha(color: string): { solid: string; alpha: number } {
  const m = /^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/i.exec(color.trim());
  if (m) return { solid: `rgb(${m[1]}, ${m[2]}, ${m[3]})`, alpha: Number(m[4]) };
  return { solid: color, alpha: 0.8 };
}

/** Chessboard with chess.com-style last-move highlight, outside coordinates, arrows and a classification badge. */
export function Board({
  fen,
  orientation,
  width: widthProp,
  boardWidth,
  lastMove,
  classification,
  arrows,
  onMove,
  id = 'review-board',
  coordinates = true,
}: Props) {
  const width = boardWidth ?? widthProp ?? 480;
  useEffect(preloadPieces, []);

  // Click-to-move: first click selects a piece of the side to move, second click on a target plays it.
  const [selected, setSelected] = useState<{ fen: string; square: string } | null>(null);
  const sel = selected && selected.fen === fen && onMove ? selected.square : null;
  const targets = useMemo(() => {
    if (!sel) return [] as { to: string; capture: boolean }[];
    try {
      return new Chess(fen)
        .moves({ square: sel as Square, verbose: true })
        .map((m) => ({ to: m.to as string, capture: !!m.captured }));
    } catch {
      return [];
    }
  }, [fen, sel]);

  const squareStyles = useMemo(() => {
    const styles: Record<string, Record<string, string | number>> = {};
    if (lastMove) {
      for (const sq of [lastMove.from, lastMove.to]) styles[sq] = { backgroundColor: highlight(sq) };
    }
    if (sel) styles[sel] = { backgroundColor: highlight(sel) };
    for (const t of targets) {
      styles[t.to] = {
        ...(styles[t.to] ?? {}),
        backgroundImage: t.capture
          ? 'radial-gradient(circle, transparent 79%, rgba(0,0,0,0.14) 80%)'
          : 'radial-gradient(circle, rgba(0,0,0,0.14) 24%, transparent 25%)',
      };
    }
    return styles;
  }, [lastMove, sel, targets]);

  const onSquareClick = (square: Square) => {
    if (!onMove) return;
    const turn = fen.split(' ')[1];
    const pieceColor = pieceColorAt(fen, square);
    if (sel && targets.some((t) => t.to === square)) {
      setSelected(null);
      onMove(sel, square, isPromotionMove(fen, sel, square) ? 'q' : undefined);
      return;
    }
    if (pieceColor === turn && square !== sel) setSelected({ fen, square });
    else setSelected(null);
  };

  const sq = width / 8;
  const badgeSize = Math.max(16, Math.round(sq * 0.32));
  let badgePos: { left: number; top: number } | null = null;
  if (lastMove && classification) {
    const o = squareOrigin(lastMove.to, orientation, sq);
    badgePos = {
      left: Math.min(width - badgeSize * 0.55, o.x + sq - badgeSize * 0.62),
      top: Math.max(-badgeSize * 0.4, o.y - badgeSize * 0.38),
    };
  }

  const files = orientation === 'white' ? 'abcdefgh' : 'hgfedcba';
  const ranks = orientation === 'white' ? '87654321' : '12345678';
  const coordFont = Math.round(Math.max(11, Math.min(18, sq * 0.22)));

  const boardEl = (
    <div className="board-wrap cb-wrap" style={{ width, height: width }}>
      <Chessboard
        id={id}
        position={fen}
        boardWidth={width}
        boardOrientation={orientation}
        customPieces={CUSTOM_PIECES}
        customSquareStyles={squareStyles}
        customLightSquareStyle={{ backgroundColor: LIGHT }}
        customDarkSquareStyle={{ backgroundColor: DARK }}
        customBoardStyle={{ borderRadius: '3px' }}
        showBoardNotation={!coordinates}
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
      <ArrowLayer arrows={arrows} orientation={orientation} width={width} />
      {badgePos && classification ? (
        <div key={`${lastMove?.to}-${classification}`} className="board-badge cb-badge" style={{ left: badgePos.left, top: badgePos.top }}>
          <ClassificationIcon classification={classification} size={badgeSize} />
        </div>
      ) : null}
    </div>
  );

  if (!coordinates) return boardEl;

  return (
    <div className="cb-board" style={{ width: width + BOARD_RANK_GUTTER }}>
      <div className="cb-main">
        <div className="cb-ranks" style={{ width: BOARD_RANK_GUTTER, height: width, fontSize: coordFont }} aria-hidden>
          {[...ranks].map((r) => (
            <span key={r} style={{ height: sq }}>
              {r}
            </span>
          ))}
        </div>
        {boardEl}
      </div>
      <div className="cb-files" style={{ marginLeft: BOARD_RANK_GUTTER, width, height: BOARD_FILE_GUTTER, fontSize: coordFont }} aria-hidden>
        {[...files].map((f) => (
          <span key={f} style={{ width: sq }}>
            {f}
          </span>
        ))}
      </div>
    </div>
  );
}

/** chess.com-style arrows: solid shapes with group opacity; knight moves drawn as an L. */
function ArrowLayer({ arrows, orientation, width }: { arrows?: BoardArrow[]; orientation: 'white' | 'black'; width: number }) {
  const list = (arrows ?? []).filter((a) => a.from !== a.to && /^[a-h][1-8]$/.test(a.from) && /^[a-h][1-8]$/.test(a.to));
  if (!list.length) return null;
  const sq = width / 8;
  const center = (s: string) => {
    const o = squareOrigin(s, orientation, sq);
    return { x: o.x + sq / 2, y: o.y + sq / 2 };
  };
  const shaft = sq * 0.2;
  const headW = sq * 0.5;
  const headL = sq * 0.42;
  return (
    <svg className="cb-arrows" width={width} height={width} viewBox={`0 0 ${width} ${width}`}>
      {list.map((a, i) => {
        const { solid, alpha } = splitAlpha(ARROW_ALIASES[a.color] ?? a.color);
        const p0 = center(a.from);
        const p2 = center(a.to);
        const df = Math.abs(a.from.charCodeAt(0) - a.to.charCodeAt(0));
        const dr = Math.abs(Number(a.from[1]) - Number(a.to[1]));
        const knight = (df === 1 && dr === 2) || (df === 2 && dr === 1);
        // Points of the shaft polyline; last segment ends at the arrow tip.
        let pts: { x: number; y: number }[];
        if (knight) {
          const dx = p2.x - p0.x;
          const dy = p2.y - p0.y;
          const corner = Math.abs(dx) > Math.abs(dy) ? { x: p2.x, y: p0.y } : { x: p0.x, y: p2.y };
          pts = [p0, corner, p2];
        } else {
          pts = [p0, p2];
        }
        // Shorten start (begin a bit off-centre) and compute head on the last segment.
        const a0 = pts[0];
        const a1 = pts[1];
        const l0 = Math.hypot(a1.x - a0.x, a1.y - a0.y) || 1;
        const startOff = knight ? 0 : sq * 0.12;
        pts[0] = { x: a0.x + ((a1.x - a0.x) / l0) * startOff, y: a0.y + ((a1.y - a0.y) / l0) * startOff };
        const b0 = pts[pts.length - 2];
        const tip0 = pts[pts.length - 1];
        const lb = Math.hypot(tip0.x - b0.x, tip0.y - b0.y) || 1;
        const ux = (tip0.x - b0.x) / lb;
        const uy = (tip0.y - b0.y) / lb;
        const tip = { x: tip0.x + ux * sq * 0.12, y: tip0.y + uy * sq * 0.12 };
        const base = { x: tip.x - ux * headL, y: tip.y - uy * headL };
        const nx = -uy;
        const ny = ux;
        const shaftPts = [...pts.slice(0, -1), base];
        const head = [
          `${tip.x},${tip.y}`,
          `${base.x + nx * headW / 2},${base.y + ny * headW / 2}`,
          `${base.x - nx * headW / 2},${base.y - ny * headW / 2}`,
        ].join(' ');
        return (
          <g key={`${a.from}${a.to}${i}`} opacity={alpha}>
            <polyline
              points={shaftPts.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke={solid}
              strokeWidth={shaft}
              strokeLinejoin="miter"
              strokeLinecap={knight ? 'square' : 'butt'}
            />
            <polygon points={head} fill={solid} />
          </g>
        );
      })}
    </svg>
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
