import { lookupOpening } from '../openings';
import type {
  Classification, GameReview, MoveAnalysis, Opening, ParsedGame, PlayerSummary, PositionEval,
} from '../types';
import { estimateRating, gameAccuracy } from './accuracy';
import { classifyMove } from './classify';
import { emptyCounts } from './meta';
import { terminalState, whiteWinChance } from './winChance';

export { winChance, whiteWinChance, evalWinChance, mateFor, cpToWhiteWin } from './winChance';
export { CLASSIFICATION_META, CLASSIFICATION_ORDER } from './meta';
export { moveAccuracy, gameAccuracy, accuracyToRating, estimateRating } from './accuracy';
export { classifyMove, uciToSan, RULES } from './classify';

/** Synthesized eval for terminal positions (no engine call needed). */
export function terminalEval(fen: string): PositionEval | undefined {
  const t = terminalState(fen);
  if (!t) return undefined;
  const score = t === 'draw' ? ({ type: 'cp', value: 0 } as const) : ({ type: 'mate', value: 0 } as const);
  return { fen, depth: 0, lines: [{ multipv: 1, score, pv: [], depth: 0 }] };
}

/**
 * Review a full game: evaluates the start position and each position after a move
 * (each position exactly once), then classifies moves and summarises both players.
 */
export interface ReviewOptions {
  /** How many positions to evaluate at once (match the engine pool size). Default 1. */
  concurrency?: number;
}

export async function reviewGame(
  game: ParsedGame,
  evaluate: (fen: string) => Promise<PositionEval>,
  onProgress?: (done: number, total: number) => void,
  options: ReviewOptions = {},
): Promise<GameReview> {
  const fens = [game.startFen, ...game.moves.map((m) => m.fenAfter)];
  const total = fens.length;
  onProgress?.(0, total);
  const evals: PositionEval[] = new Array(total);
  let next = 0;
  let done = 0;
  const workerCount = Math.max(1, Math.min(total, Math.floor(options.concurrency ?? 1)));
  const work = async () => {
    while (next < total) {
      const i = next++;
      const fen = fens[i];
      const ev = terminalEval(fen) ?? (await evaluate(fen));
      evals[i] = ev.fen ? ev : { ...ev, fen };
      onProgress?.(++done, total);
    }
  };
  await Promise.all(Array.from({ length: workerCount }, work));

  const moves: MoveAnalysis[] = [];
  let stillInBook = true;
  let opening: Opening | undefined;
  let prevEpLoss: number | undefined;
  for (let i = 0; i < game.moves.length; i++) {
    const move = game.moves[i];
    const r = classifyMove(move, evals[i], evals[i + 1], {
      prev: moves[i - 1],
      prevEpLoss,
      stillInBook,
      lookupOpening,
    });
    if (r.classification === 'book') opening = r.opening ?? opening;
    else stillInBook = false;
    prevEpLoss = r.epLoss;
    moves.push({
      move,
      classification: r.classification,
      evalBefore: evals[i],
      evalAfter: evals[i + 1],
      bestMoveUci: r.bestMoveUci,
      bestMoveSan: r.bestMoveSan,
      winChanceBefore: r.winChanceBefore,
      winChanceAfter: r.winChanceAfter,
      accuracy: r.accuracy,
      opening: r.opening,
      explanation: r.explanation,
    });
  }

  const firstMover = game.moves[0]?.color ?? (game.startFen.split(' ')[1] === 'b' ? 'b' : 'w');
  const acc = gameAccuracy(evals.map(whiteWinChance), firstMover);

  const summarize = (color: 'w' | 'b'): PlayerSummary => {
    const counts: Record<Classification, number> = emptyCounts();
    let analyzed = 0;
    for (const m of moves) {
      if (m.move.color !== color) continue;
      counts[m.classification]++;
      if (m.classification !== 'book' && m.classification !== 'forced') analyzed++;
    }
    const accuracy = color === 'w' ? acc.w : acc.b;
    const elo = color === 'w' ? game.headers.whiteElo : game.headers.blackElo;
    return { accuracy, estimatedRating: estimateRating(accuracy, analyzed, elo), counts };
  };

  return {
    game,
    moves,
    initialEval: evals[0],
    white: summarize('w'),
    black: summarize('b'),
    opening,
  };
}
