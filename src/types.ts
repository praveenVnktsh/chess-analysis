// Shared contracts. All modules build against these. Do not change without updating every consumer.

/** Engine score, always from WHITE's point of view. */
export type Score = { type: 'cp'; value: number } | { type: 'mate'; value: number }; // mate>0: white mates in N

export interface EngineLine {
  multipv: number;          // 1-based rank
  score: Score;             // white POV
  pv: string[];             // UCI moves, e.g. ["e2e4","e7e5"]
  depth: number;
}

export interface PositionEval {
  fen: string;
  depth: number;
  lines: EngineLine[];      // sorted by multipv, lines[0] = best
}

export type Classification =
  | 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'book'
  | 'inaccuracy' | 'mistake' | 'miss' | 'blunder' | 'forced';

export interface ParsedMove {
  ply: number;              // 1-based half-move index
  san: string;
  uci: string;              // e.g. "e7e8q"
  color: 'w' | 'b';
  fenBefore: string;
  fenAfter: string;
  clock?: number;           // seconds remaining after move, from [%clk]
}

export interface GameHeaders {
  white: string; black: string;
  whiteElo?: number; blackElo?: number;
  result: string;           // "1-0" | "0-1" | "1/2-1/2" | "*"
  date?: string; event?: string; timeControl?: string; termination?: string;
  link?: string; eco?: string; [k: string]: string | number | undefined;
}

export interface ParsedGame {
  headers: GameHeaders;
  startFen: string;
  moves: ParsedMove[];
  pgn: string;
}

export interface Opening { eco: string; name: string; }

export interface MoveAnalysis {
  move: ParsedMove;
  classification: Classification;
  evalBefore: PositionEval;     // eval of fenBefore
  evalAfter: PositionEval;      // eval of fenAfter
  bestMoveUci: string;          // engine best in fenBefore
  bestMoveSan: string;
  winChanceBefore: number;      // 0..100 for the side who moved
  winChanceAfter: number;       // 0..100 for the side who moved
  accuracy: number;             // 0..100 per-move accuracy
  opening?: Opening;            // set when position is in book
  explanation: string;          // human-readable coach text
}

export interface PlayerSummary {
  accuracy: number;             // 0..100
  estimatedRating: number;      // game rating estimate
  counts: Record<Classification, number>;
}

export interface GameReview {
  game: ParsedGame;
  moves: MoveAnalysis[];
  initialEval: PositionEval;
  white: PlayerSummary;
  black: PlayerSummary;
  opening?: Opening;            // last book opening reached
}

export interface ChessComGameSummary {
  url: string; pgn: string; timeClass: string; timeControl: string;
  endTime: number; rated: boolean;
  white: { username: string; rating: number; result: string };
  black: { username: string; rating: number; result: string };
}
