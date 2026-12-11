import { Chess } from 'chess.js';
import type { PositionEval, Score } from '../types';

/** Centipawn clamp used by lichess before converting to win% (±10 pawns). */
export const CP_CLAMP = 1000;
/** Logistic coefficient fitted by lichess on real games (WinPercent.scala). */
export const WIN_COEFF = 0.00368208;

/** Raw lichess curve: white win% (0..100) from a white-POV centipawn score. */
export function cpToWhiteWin(cp: number): number {
  const c = Math.max(-CP_CLAMP, Math.min(CP_CLAMP, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-WIN_COEFF * c)) - 1);
}

type TerminalState = 'white-mated' | 'black-mated' | 'draw' | null;

const terminalCache = new Map<string, TerminalState>();

/** Detects checkmate / stalemate / insufficient material from a FEN (cached). */
export function terminalState(fen: string): TerminalState {
  const cached = terminalCache.get(fen);
  if (cached !== undefined) return cached;
  let state: TerminalState = null;
  try {
    const c = new Chess(fen);
    if (c.isCheckmate()) state = c.turn() === 'w' ? 'white-mated' : 'black-mated';
    else if (c.isStalemate() || c.isInsufficientMaterial()) state = 'draw';
  } catch {
    state = null;
  }
  if (terminalCache.size > 5000) terminalCache.clear();
  terminalCache.set(fen, state);
  return state;
}

/**
 * Winning chance (0..100) for `color` given a WHITE-POV engine score.
 * - cp scores use the lichess logistic curve (clamped to ±1000cp).
 * - mate > 0 → white is mating → 100 for white; mate < 0 → 0 for white.
 * - mate 0 (side to move is already checkmated) is ambiguous without a position:
 *   pass `fen` and chess.js decides who is mated. Without a fen, the score's sign
 *   (Object.is(-0)) is used, falling back to 50.
 */
export function winChance(score: Score, color: 'w' | 'b', fen?: string): number {
  let white: number;
  if (score.type === 'cp') {
    white = cpToWhiteWin(score.value);
  } else if (score.value > 0) {
    white = 100;
  } else if (score.value < 0) {
    white = 0;
  } else {
    const t = fen ? terminalState(fen) : null;
    if (t === 'white-mated') white = 0;
    else if (t === 'black-mated') white = 100;
    else if (Object.is(score.value, -0)) white = 0;
    else if (fen) {
      // mate 0 but chess.js disagrees it is mate: whoever is to move is mated by UCI convention
      const stm = fen.split(' ')[1];
      white = stm === 'w' ? 0 : 100;
    } else white = 50;
  }
  return color === 'w' ? white : 100 - white;
}

/** The score of the best line, with terminal positions handled. */
export function bestScore(ev: PositionEval): Score {
  const t = terminalState(ev.fen);
  if (t === 'white-mated') return { type: 'mate', value: -0 };
  if (t === 'black-mated') return { type: 'mate', value: 0 };
  if (t === 'draw') return { type: 'cp', value: 0 };
  return ev.lines[0]?.score ?? { type: 'cp', value: 0 };
}

/** White-POV win% of a position eval (best line), terminal-aware. */
export function whiteWinChance(ev: PositionEval): number {
  return winChance(bestScore(ev), 'w', ev.fen);
}

/** Win% for `color` of an evaluated position. */
export function evalWinChance(ev: PositionEval, color: 'w' | 'b'): number {
  const w = whiteWinChance(ev);
  return color === 'w' ? w : 100 - w;
}

/** Mate distance for `color` (positive = color mates in N), or undefined if not a mate score. */
export function mateFor(score: Score, color: 'w' | 'b'): number | undefined {
  if (score.type !== 'mate') return undefined;
  if (score.value === 0) return undefined;
  const v = color === 'w' ? score.value : -score.value;
  return v;
}
