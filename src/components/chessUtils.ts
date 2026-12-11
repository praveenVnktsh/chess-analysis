import { Chess } from 'chess.js';
import type { MoveAnalysis, Score } from '../types';

/** Format a white-POV score like chess.com: "+1.3", "-0.4", "M3", "-M2". */
export function formatScore(score: Score | undefined): string {
  if (!score) return '0.0';
  if (score.type === 'mate') {
    if (score.value === 0) return '#';
    return `${score.value < 0 ? '-' : ''}M${Math.abs(score.value)}`;
  }
  const v = score.value / 100;
  if (Math.abs(v) < 0.05) return '0.0';
  return `${v > 0 ? '+' : ''}${v.toFixed(Math.abs(v) >= 10 ? 0 : 1)}`;
}

/** Short label shown inside the eval bar (no plus sign). */
export function formatBarScore(score: Score | undefined): string {
  if (!score) return '0.0';
  if (score.type === 'mate') return score.value === 0 ? '#' : `M${Math.abs(score.value)}`;
  const v = Math.abs(score.value / 100);
  return v.toFixed(v >= 10 ? 0 : 1);
}

/** Who the score favours: 'w', 'b' or null when roughly equal. */
export function scoreSide(score: Score | undefined): 'w' | 'b' | null {
  if (!score) return null;
  if (score.type === 'mate') return score.value > 0 ? 'w' : score.value < 0 ? 'b' : null;
  if (score.value > 0) return 'w';
  if (score.value < 0) return 'b';
  return null;
}

/** Convert a UCI PV into SAN moves, stopping at the first illegal move. */
export function uciLineToSan(fen: string, uciMoves: string[], max = 20): string[] {
  const out: string[] = [];
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return out;
  }
  for (const uci of uciMoves.slice(0, max)) {
    try {
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
      out.push(m.san);
    } catch {
      break;
    }
  }
  return out;
}

/** Fullmove number and side to move from a FEN. */
export function fenMoveInfo(fen: string): { moveNumber: number; turn: 'w' | 'b' } {
  const parts = fen.split(' ');
  return { turn: parts[1] === 'b' ? 'b' : 'w', moveNumber: Number(parts[5]) || 1 };
}

/** Format seconds remaining as a clock string. */
export function formatClock(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return '';
  const s = Math.max(0, seconds);
  if (s < 20) return `0:${s.toFixed(1).padStart(4, '0')}`;
  const total = Math.floor(s);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}

const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const START_COUNT: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };

export interface MaterialInfo {
  /** Pieces captured BY each side (i.e. missing opponent pieces), lowercase type letters, sorted. */
  captured: { w: string[]; b: string[] };
  /** Material advantage in pawns for white (negative = black ahead). */
  diff: number;
}

/** Captured pieces and material balance derived from the board in a FEN. */
export function materialFromFen(fen: string): MaterialInfo {
  const board = fen.split(' ')[0] ?? '';
  const count = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 } as Record<string, number>, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } as Record<string, number> };
  let wMat = 0;
  let bMat = 0;
  for (const ch of board) {
    const lower = ch.toLowerCase();
    if (!(lower in PIECE_VALUE) || lower === 'k') continue;
    if (ch === lower) {
      count.b[lower]++;
      bMat += PIECE_VALUE[lower];
    } else {
      count.w[lower]++;
      wMat += PIECE_VALUE[lower];
    }
  }
  const order = ['p', 'n', 'b', 'r', 'q'];
  const missing = (side: 'w' | 'b') => {
    const res: string[] = [];
    for (const t of order) {
      const n = Math.max(0, START_COUNT[t] - count[side][t]);
      for (let i = 0; i < n; i++) res.push(t);
    }
    return res;
  };
  // White captured black's missing pieces and vice versa.
  return { captured: { w: missing('b'), b: missing('w') }, diff: wMat - bMat };
}

/** Pixel position of a square's top-left corner on a board of given square size. */
export function squareOrigin(square: string, orientation: 'white' | 'black', squareSize: number): { x: number; y: number } {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 8 - rank : rank - 1;
  return { x: col * squareSize, y: row * squareSize };
}

/** Is the given position checkmate? Returns the winner if so. */
export function checkmateWinner(fen: string): 'w' | 'b' | null {
  try {
    const c = new Chess(fen);
    if (c.isCheckmate()) return c.turn() === 'w' ? 'b' : 'w';
  } catch {
    /* ignore */
  }
  return null;
}

/** Full-move number of a move, from the position before it (correct for FEN / Black-first games). */
export function numFor(m: MoveAnalysis): number {
  const parts = m.move.fenBefore.split(' ');
  return Number(parts[5]) || Math.ceil(m.move.ply / 2);
}
