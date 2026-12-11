import { Chess, type Square, type PieceSymbol } from 'chess.js';

export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king',
};

/** Material of `color` minus material of the other side. */
export function materialBalance(fen: string, color: 'w' | 'b'): number {
  const c = new Chess(fen);
  let bal = 0;
  for (const row of c.board()) {
    for (const p of row) {
      if (!p) continue;
      bal += (p.color === color ? 1 : -1) * PIECE_VALUE[p.type];
    }
  }
  return bal;
}

/**
 * Static exchange evaluation on `square` for the side to move in `chess`,
 * using legal move generation (so pins/checks are respected).
 * Returns the material the side to move can win by starting captures there (>= 0).
 */
export function see(chess: Chess, square: Square, depth = 0): number {
  if (depth > 32) return 0;
  const target = chess.get(square);
  if (!target || target.type === 'k') return 0;
  const captures = chess
    .moves({ verbose: true })
    .filter((m) => m.to === square && m.captured);
  if (captures.length === 0) return 0;
  // least valuable attacker first; prefer non-promotions then queen promotions
  captures.sort((a, b) => PIECE_VALUE[a.piece] - PIECE_VALUE[b.piece]);
  const m = captures[0];
  chess.move(m);
  const value = PIECE_VALUE[target.type] + (m.promotion ? PIECE_VALUE[m.promotion] - 1 : 0);
  const gain = value - see(chess, square, depth + 1);
  chess.undo();
  return Math.max(0, gain);
}

export interface HangingInfo {
  /** Largest SEE gain available to the side to move against an opposing piece. */
  gain: number;
  square?: Square;
  piece?: PieceSymbol;
}

/** Max material the side to move can win immediately by an exchange on any one square. */
export function maxHanging(fen: string): HangingInfo {
  const chess = new Chess(fen);
  const victim: 'w' | 'b' = chess.turn() === 'w' ? 'b' : 'w';
  let best: HangingInfo = { gain: 0 };
  const board = chess.board();
  for (const row of board) {
    for (const p of row) {
      if (!p || p.color !== victim || p.type === 'k') continue;
      const g = see(chess, p.square);
      if (g > best.gain) best = { gain: g, square: p.square, piece: p.type };
    }
  }
  return best;
}

/** FEN with the side to move flipped (null move). Returns undefined if that would be illegal. */
export function nullMoveFen(fen: string): string | undefined {
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  const f = parts.join(' ');
  try {
    const c = new Chess(fen);
    if (c.inCheck()) return undefined; // side to move in check → null move illegal
    new Chess(f);
    return f;
  } catch {
    return undefined;
  }
}

/**
 * Net material sacrificed by the move fenBefore → fenAfter (played by `color`),
 * measured statically: what the opponent can now win by exchange, minus what the
 * move itself captured, minus what was already hanging before the move.
 * Positive result = material offered.
 */
export function sacrificedMaterial(fenBefore: string, fenAfter: string, capturedValue: number): number {
  const after = maxHanging(fenAfter).gain;
  if (after <= 0) return 0;
  const nf = nullMoveFen(fenBefore);
  const before = nf ? maxHanging(nf).gain : 0;
  return after - capturedValue - before;
}

export interface LineMaterialResult {
  /** Change of `color`'s material balance over the line (negative = lost material). */
  delta: number;
  /** Most valuable piece of `color` captured along the line, if any. */
  biggestLost?: PieceSymbol;
  /** Most valuable opposing piece captured by `color` along the line, if any. */
  biggestWon?: PieceSymbol;
}

/**
 * Plays a UCI line from `fen` (up to `maxPlies`, extended while captures continue)
 * and returns how `color`'s material balance changed.
 */
export function lineMaterial(fen: string, uciLine: string[], color: 'w' | 'b', maxPlies = 6): LineMaterialResult {
  const c = new Chess(fen);
  const start = materialBalance(fen, color);
  let biggestLost: PieceSymbol | undefined;
  let biggestWon: PieceSymbol | undefined;
  let lastCapture = false;
  for (let i = 0; i < uciLine.length; i++) {
    if (i >= maxPlies && !lastCapture) break;
    if (i >= maxPlies + 4) break;
    const u = uciLine[i];
    let mv;
    try {
      mv = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u.length > 4 ? u[4] : undefined });
    } catch {
      break;
    }
    lastCapture = !!mv.captured;
    if (mv.captured && mv.color !== color) {
      if (!biggestLost || PIECE_VALUE[mv.captured] > PIECE_VALUE[biggestLost]) biggestLost = mv.captured;
    }
    if (mv.captured && mv.color === color) {
      if (!biggestWon || PIECE_VALUE[mv.captured] > PIECE_VALUE[biggestWon]) biggestWon = mv.captured;
    }
  }
  return { delta: materialBalance(c.fen(), color) - start, biggestLost, biggestWon };
}
