// Pure UCI parsing helpers. No DOM / Worker / Node dependencies so it can be
// unit-tested and reused by scripts/node-engine.mjs (Node >= 22.18 / 23.6 strips types natively).
import type { EngineLine, PositionEval, Score } from '../types.ts';

export type Color = 'w' | 'b';

/** Side to move from a FEN string ('w' if the field is missing/unknown). */
export function sideToMove(fen: string): Color {
  return fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
}

/** Convert a side-to-move POV score (as UCI reports it) to WHITE POV. */
export function toWhitePov(score: Score, stm: Color): Score {
  if (stm === 'w') return score;
  // `0 - x` avoids producing -0 for mate 0 / cp 0.
  return { type: score.type, value: 0 - score.value } as Score;
}

/**
 * Parse a single UCI `info` line into an EngineLine (white POV).
 * Returns null for lines that are not a usable scored PV line:
 *  - not starting with "info"
 *  - no "score" or no "pv"
 *  - lowerbound / upperbound (aspiration-window fail) scores
 *  - "info currmove ..." / "info string ..." / "info depth N currmove ..."
 */
export function parseInfoLine(line: string, stm: Color): EngineLine | null {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== 'info') return null;
  if (tokens[1] === 'string') return null;

  let depth: number | undefined;
  let multipv = 1;
  let score: Score | undefined;
  let bound = false;
  let pv: string[] | undefined;

  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    switch (t) {
      case 'depth':
        depth = parseInt(tokens[++i], 10);
        break;
      case 'multipv':
        multipv = parseInt(tokens[++i], 10);
        break;
      case 'score': {
        const kind = tokens[++i];
        const value = parseInt(tokens[++i], 10);
        if ((kind === 'cp' || kind === 'mate') && Number.isFinite(value)) {
          score = { type: kind, value };
        }
        // optional bound marker directly after the value
        const next = tokens[i + 1];
        if (next === 'lowerbound' || next === 'upperbound') {
          bound = true;
          i++;
        }
        break;
      }
      case 'lowerbound':
      case 'upperbound':
        bound = true;
        break;
      case 'pv':
        pv = tokens.slice(i + 1);
        i = tokens.length;
        break;
      default:
        break;
    }
  }

  if (bound || !score || !pv || pv.length === 0 || depth === undefined || !Number.isFinite(depth)) return null;
  if (!Number.isFinite(multipv) || multipv < 1) return null;
  return { multipv, score: toWhitePov(score, stm), pv, depth };
}

/** Parse "bestmove e2e4 [ponder e7e5]" -> "e2e4" (or "(none)"); null if not a bestmove line. */
export function parseBestMove(line: string): string | null {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== 'bestmove') return null;
  return tokens[1] ?? '(none)';
}

/**
 * Accumulates info lines for one search. Keeps the latest line per multipv;
 * since Stockfish only ever deepens, the latest line is the one at the final
 * (deepest completed) depth for that multipv.
 */
export class SearchCollector {
  readonly fen: string;
  private readonly stm: Color;
  private readonly byPv = new Map<number, EngineLine>();

  constructor(fen: string) {
    this.fen = fen;
    this.stm = sideToMove(fen);
  }

  /** Feed one raw engine output line. Returns true when the line was "bestmove". */
  push(line: string): boolean {
    if (parseBestMove(line) !== null) return true;
    const parsed = parseInfoLine(line, this.stm);
    if (parsed) {
      const prev = this.byPv.get(parsed.multipv);
      if (!prev || parsed.depth >= prev.depth) this.byPv.set(parsed.multipv, parsed);
    }
    return false;
  }

  result(): PositionEval {
    return buildPositionEval(this.fen, [...this.byPv.values()]);
  }
}

/** Sort lines by multipv and build a PositionEval. depth = depth of the best line. */
export function buildPositionEval(fen: string, lines: EngineLine[]): PositionEval {
  const sorted = [...lines].sort((a, b) => a.multipv - b.multipv);
  return { fen, depth: sorted[0]?.depth ?? 0, lines: sorted };
}

/** Score for a checkmated position (consumers detect mate-in-0 via chess.js). */
export function mateEval(fen: string): PositionEval {
  return { fen, depth: 0, lines: [{ multipv: 1, score: { type: 'mate', value: 0 }, pv: [], depth: 0 }] };
}

/** Score for a drawn terminal position (stalemate, insufficient material, 50-move). */
export function drawEval(fen: string): PositionEval {
  return { fen, depth: 0, lines: [{ multipv: 1, score: { type: 'cp', value: 0 }, pv: [], depth: 0 }] };
}
