// Test helpers (only imported by *.test.ts).
import { Chess } from 'chess.js';
import type { EngineLine, ParsedGame, PositionEval, Score } from '../types';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function buildGame(sans: string[], startFen = START_FEN, headers: Partial<ParsedGame['headers']> = {}): ParsedGame {
  const c = new Chess(startFen);
  const moves = sans.map((san, i) => {
    const fenBefore = c.fen();
    const m = c.move(san);
    return {
      ply: i + 1,
      san: m.san,
      uci: m.from + m.to + (m.promotion ?? ''),
      color: m.color,
      fenBefore,
      fenAfter: c.fen(),
    };
  });
  return {
    headers: { white: 'W', black: 'B', result: '*', ...headers },
    startFen,
    moves,
    pgn: '',
  };
}

export const cp = (value: number): Score => ({ type: 'cp', value });
export const mate = (value: number): Score => ({ type: 'mate', value });

export function pe(fen: string, ...lines: Array<[Score, string[]]>): PositionEval {
  const ls: EngineLine[] = lines.map(([score, pv], i) => ({ multipv: i + 1, score, pv, depth: 18 }));
  return { fen, depth: 18, lines: ls };
}
