// Pure helpers for Play mode: game state from a move list, end-of-game detection, PGN export.
import { Chess } from 'chess.js';

export type Color = 'w' | 'b';

export interface PlayedMove {
  uci: string;
  san: string;
  color: Color;
  fenBefore: string;
  fenAfter: string;
}

export type EndReason =
  | 'checkmate'
  | 'stalemate'
  | 'threefold repetition'
  | 'fifty-move rule'
  | 'insufficient material'
  | 'resignation';

export interface GameOutcome {
  result: '1-0' | '0-1' | '1/2-1/2';
  reason: EndReason;
  /** Winner, or null for a draw. */
  winner: Color | null;
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function uciToMove(uci: string) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined };
}

/** Replay UCI moves from `startFen`. Throws on an illegal move. Returns the game and the move records. */
export function replay(ucis: string[], startFen = START_FEN): { chess: Chess; moves: PlayedMove[] } {
  const chess = new Chess(startFen);
  const moves: PlayedMove[] = [];
  for (const uci of ucis) {
    const fenBefore = chess.fen();
    const color = chess.turn();
    const m = chess.move(uciToMove(uci));
    moves.push({ uci: m.from + m.to + (m.promotion ?? ''), san: m.san, color, fenBefore, fenAfter: chess.fen() });
  }
  return { chess, moves };
}

/** Try a move given as from/to/promotion in `fen`; returns its UCI and SAN, or null if illegal. */
export function tryMove(fen: string, from: string, to: string, promotion?: string): { uci: string; san: string } | null {
  const chess = new Chess(fen);
  try {
    const m = chess.move({ from, to, promotion: promotion ?? 'q' });
    return { uci: m.from + m.to + (m.promotion ?? ''), san: m.san };
  } catch {
    return null;
  }
}

/** Detect a finished game (by the rules; resignation is handled by the caller). Null if still going. */
export function detectOutcome(chess: Chess): GameOutcome | null {
  if (chess.isCheckmate()) {
    const winner: Color = chess.turn() === 'w' ? 'b' : 'w';
    return { result: winner === 'w' ? '1-0' : '0-1', reason: 'checkmate', winner };
  }
  const draw = (reason: EndReason): GameOutcome => ({ result: '1/2-1/2', reason, winner: null });
  if (chess.isStalemate()) return draw('stalemate');
  if (chess.isInsufficientMaterial()) return draw('insufficient material');
  if (chess.isThreefoldRepetition()) return draw('threefold repetition');
  if (chess.isDrawByFiftyMoves()) return draw('fifty-move rule');
  return null;
}

export function resignOutcome(loser: Color): GameOutcome {
  const winner: Color = loser === 'w' ? 'b' : 'w';
  return { result: winner === 'w' ? '1-0' : '0-1', reason: 'resignation', winner };
}

/** Number of plies to remove so that it is `userColor`'s turn again with their last move undone. */
export function takebackCount(moves: Pick<PlayedMove, 'color'>[], userColor: Color): number {
  let n = 0;
  let i = moves.length - 1;
  // Remove the opponent's replies after the user's last move, then the user's move itself.
  while (i >= 0 && moves[i].color !== userColor) {
    i--;
    n++;
  }
  if (i < 0) return 0; // the user has not moved yet
  return n + 1;
}

export interface PgnInfo {
  white: string;
  black: string;
  whiteElo?: number;
  blackElo?: number;
  result: string;
  termination?: string;
  date?: Date;
  startFen?: string;
}

function pgnDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}

function esc(v: string): string {
  return v.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** Build a PGN for the played moves (SAN), wrapped at ~80 columns. */
export function buildPgn(sans: string[], info: PgnInfo): string {
  const startFen = info.startFen ?? START_FEN;
  const tags: [string, string][] = [
    ['Event', 'Casual game vs Maia'],
    ['Site', 'Chess Coach (local)'],
    ['Date', pgnDate(info.date ?? new Date())],
    ['Round', '-'],
    ['White', info.white],
    ['Black', info.black],
    ['Result', info.result],
  ];
  if (info.whiteElo) tags.push(['WhiteElo', String(Math.round(info.whiteElo))]);
  if (info.blackElo) tags.push(['BlackElo', String(Math.round(info.blackElo))]);
  if (info.termination) tags.push(['Termination', info.termination]);
  const firstTurn = startFen.split(' ')[1] === 'b' ? 'b' : 'w';
  let moveNo = Number(startFen.split(' ')[5]) || 1;
  if (startFen !== START_FEN) {
    tags.push(['SetUp', '1'], ['FEN', startFen]);
  }
  const tokens: string[] = [];
  sans.forEach((san, i) => {
    const white = (i % 2 === 0) === (firstTurn === 'w');
    if (white) tokens.push(`${moveNo}.`);
    else if (i === 0) tokens.push(`${moveNo}...`);
    tokens.push(san);
    if (!white) moveNo++;
  });
  tokens.push(info.result);
  const lines: string[] = [];
  let line = '';
  for (const t of tokens) {
    if (line && line.length + 1 + t.length > 80) {
      lines.push(line);
      line = t;
    } else line = line ? `${line} ${t}` : t;
  }
  if (line) lines.push(line);
  return `${tags.map(([k, v]) => `[${k} "${esc(v)}"]`).join('\n')}\n\n${lines.join('\n')}\n`;
}

/** Human-like thinking delay (ms) for the Maia opponent. Longer when the choice was less obvious. */
export function thinkDelay(topProb: number, plyCount: number, rng: () => number = Math.random): number {
  const opening = plyCount < 8;
  const base = opening ? 350 : 600;
  const doubt = (1 - Math.min(1, Math.max(0, topProb))) * (opening ? 600 : 1400);
  return Math.round(base + doubt + rng() * 500);
}

export function describeOutcome(o: GameOutcome, userColor: Color): { title: string; detail: string } {
  if (!o.winner) return { title: 'Draw', detail: `by ${o.reason}` };
  const youWon = o.winner === userColor;
  const how = o.reason === 'resignation' ? (youWon ? 'Maia resigned' : 'you resigned') : `by ${o.reason}`;
  return { title: youWon ? 'You won!' : 'Maia won', detail: how };
}
