import { Chess } from 'chess.js';
import type { PositionEval } from '../types.ts';
import { drawEval, mateEval } from './uci.ts';

/**
 * If the position is terminal (checkmate or a draw detectable from the FEN alone),
 * return its fixed evaluation without running the engine; otherwise undefined.
 * Throws an Error for an invalid FEN.
 *
 * Checkmate convention: lines = [{multipv:1, score:{type:'mate', value:0}, pv:[], depth:0}].
 * The mated side is the side to move in the FEN (consumers detect this via chess.js).
 */
export function terminalEval(fen: string): PositionEval | undefined {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch (e) {
    throw new Error(`Invalid FEN for analysis: ${fen} (${(e as Error).message})`);
  }
  if (chess.isCheckmate()) return mateEval(fen);
  if (chess.isStalemate() || chess.isInsufficientMaterial() || chess.isDraw()) return drawEval(fen);
  return undefined;
}
