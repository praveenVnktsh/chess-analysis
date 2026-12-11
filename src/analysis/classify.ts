import { Chess, type Move, type PieceSymbol } from 'chess.js';
import type { Classification, MoveAnalysis, Opening, ParsedMove, PositionEval } from '../types';
import { moveAccuracy } from './accuracy';
import { CLASSIFICATION_META, EP_THRESHOLDS } from './meta';
import { PIECE_NAME, PIECE_VALUE, lineMaterial, maxHanging, sacrificedMaterial } from './material';
import { bestScore, evalWinChance, mateFor, terminalState, winChance } from './winChance';

/** Tunables (documented in README.md). */
export const RULES = {
  /** Brilliant: minimum net material offered (pawn units). 2 = at least a minor piece for a pawn. */
  brilliantMinSacrifice: 2,
  /** Brilliant: mover's win% after the move must stay at least this. */
  brilliantMinWinAfter: 45,
  /** Brilliant: if the 2nd-best move already gives >= this win%, the position was "won anyway". */
  brilliantMaxAltWin: 90,
  /** Great: expected-points gap between best and second-best move. */
  greatMinGap: 0.15,
  /** Miss: opponent's previous move must have dropped at least this many expected points. */
  missOpponentErrorEp: 0.1,
  /** Miss: tolerance (win%) for "didn't end up worse than before the opponent's error". */
  missTolerance: 5,
} as const;

export interface PrevContext {
  /** Previous move's analysis (the opponent's move), if any. */
  prev?: MoveAnalysis;
  /** Expected points lost by the previous (opponent) move. */
  prevEpLoss?: number;
  /** True while every earlier move was classified as book. */
  stillInBook: boolean;
  lookupOpening: (fen: string) => Opening | undefined;
}

export function uciToMove(fen: string, uci: string): Move | undefined {
  if (!uci || uci.length < 4) return undefined;
  try {
    const c = new Chess(fen);
    return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined });
  } catch {
    return undefined;
  }
}

export function uciToSan(fen: string, uci: string): string {
  return uciToMove(fen, uci)?.san ?? uci;
}

function sameUci(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function outcomeBand(w: number): number {
  // 0 = losing, 1 = roughly equal / unclear, 2 = winning
  if (w >= 70) return 2;
  if (w <= 30) return 0;
  return 1;
}

function pieceWithArticle(p: PieceSymbol): string {
  if (p === 'q') return 'the queen';
  return `a ${PIECE_NAME[p]}`;
}

function aOrAn(label: string): string {
  return /^[aeiou]/i.test(label) ? `an ${label}` : `a ${label}`;
}

export interface ClassifyResult {
  classification: Classification;
  bestMoveUci: string;
  bestMoveSan: string;
  winChanceBefore: number;
  winChanceAfter: number;
  epLoss: number;
  accuracy: number;
  opening?: Opening;
  explanation: string;
}

/** Classify a single move given evals before/after and the preceding context. */
export function classifyMove(
  move: ParsedMove,
  evalBefore: PositionEval,
  evalAfter: PositionEval,
  ctx: PrevContext,
): ClassifyResult {
  const mover = move.color;
  const opp: 'w' | 'b' = mover === 'w' ? 'b' : 'w';
  const best = evalBefore.lines[0];
  const bestMoveUci = best?.pv[0] ?? '';
  const bestMoveSan = bestMoveUci ? uciToSan(move.fenBefore, bestMoveUci) : '';

  const wBefore = evalWinChance(evalBefore, mover);
  const wAfter = evalWinChance(evalAfter, mover);
  const epLoss = Math.max(0, (wBefore - wAfter) / 100);
  const accuracy = moveAccuracy(wBefore, wAfter);

  const played = uciToMove(move.fenBefore, move.uci);
  const san = move.san;
  const isTop = !!bestMoveUci && sameUci(bestMoveUci, move.uci);
  // a non-top move that the engine scored identically in multipv counts as best too
  const tiedTop =
    !isTop &&
    !!best &&
    evalBefore.lines.some(
      (l) => l.multipv > 1 && l.pv[0] && sameUci(l.pv[0], move.uci) &&
        l.score.type === best.score.type && l.score.value === best.score.value,
    );
  const isBest = isTop || tiedTop;
  const deliversMate = terminalState(move.fenAfter) === (opp === 'w' ? 'white-mated' : 'black-mated');

  const beforeScore = bestScore(evalBefore);
  const afterScore = bestScore(evalAfter);
  const mateBeforeMover = mateFor(beforeScore, mover); // >0 mover had a forced mate
  const mateAfterMover = mateFor(afterScore, mover);
  const mateBeforeOpp = mateFor(beforeScore, opp);
  const mateAfterOpp = mateFor(afterScore, opp);

  const base = (cls: Classification, explanation: string, opening?: Opening): ClassifyResult => ({
    classification: cls, bestMoveUci, bestMoveSan, winChanceBefore: wBefore, winChanceAfter: wAfter,
    epLoss, accuracy, opening, explanation,
  });

  // ---- Book ----
  if (ctx.stillInBook) {
    const opening = ctx.lookupOpening(move.fenAfter);
    if (opening) return base('book', `${san} is a book move (${opening.name}).`, opening);
  }

  // ---- Forced ----
  let legalCount = 0;
  try {
    legalCount = new Chess(move.fenBefore).moves().length;
  } catch {
    legalCount = 0;
  }
  if (legalCount === 1) return base('forced', `${san} is the only legal move.`);

  const second = evalBefore.lines[1];
  const wSecond = second ? winChance(second.score, mover) : undefined;
  const wBestLine = best ? winChance(best.score, mover, evalBefore.fen) : wBefore;

  // ---- Brilliant ----
  if ((isBest || epLoss <= EP_THRESHOLDS.excellent) && played && !played.promotion && !deliversMate) {
    const capturedValue = played.captured ? PIECE_VALUE[played.captured] : 0;
    const sac = sacrificedMaterial(move.fenBefore, move.fenAfter, capturedValue);
    const notWonAnyway =
      wSecond !== undefined ? wSecond < RULES.brilliantMaxAltWin : wBefore <= RULES.brilliantMaxAltWin || mateBeforeMover !== undefined;
    if (sac >= RULES.brilliantMinSacrifice && wAfter >= RULES.brilliantMinWinAfter && notWonAnyway) {
      const hang = maxHanging(move.fenAfter);
      const what = hang.piece ? `the ${PIECE_NAME[hang.piece]}` : 'material';
      return base('brilliant', `${san} is brilliant! Sacrificing ${what} is the strongest continuation.`);
    }
  }

  // ---- Great (only move) ----
  if (isTop && second && wSecond !== undefined && epLoss <= EP_THRESHOLDS.excellent) {
    const gap = (wBestLine - wSecond) / 100;
    const obviousRecapture =
      !!played?.captured && !!ctx.prev && ctx.prev.move.uci.slice(2, 4) === move.uci.slice(2, 4) &&
      !!uciToMove(ctx.prev.move.fenBefore, ctx.prev.move.uci)?.captured;
    if (gap >= RULES.greatMinGap && outcomeBand(wBestLine) !== outcomeBand(wSecond) && !obviousRecapture) {
      const band = outcomeBand(wBestLine);
      const what =
        band === 2 ? 'keeps a winning advantage' : band === 1 ? 'holds the balance' : 'keeps you in the game';
      return base('great', `${san} is a great move! It is the only move that ${what}.`);
    }
  }

  if (deliversMate) return base('best', `${san} is checkmate!`);

  if (isBest) {
    const tail = mateAfterMover !== undefined && mateAfterMover > 0 ? ` Mate in ${mateAfterMover} follows.` : '';
    return base('best', `${san} is the best move.${tail}`);
  }

  // ---- Expected-points buckets ----
  let cls: Classification;
  if (epLoss <= EP_THRESHOLDS.excellent) cls = 'excellent';
  else if (epLoss <= EP_THRESHOLDS.good) cls = 'good';
  else if (epLoss <= EP_THRESHOLDS.inaccuracy) cls = 'inaccuracy';
  else if (epLoss <= EP_THRESHOLDS.mistake) cls = 'mistake';
  else cls = 'blunder';

  const bestNote = bestMoveSan ? ` ${bestMoveSan} was best.` : '';

  // ---- Miss ----
  const missedMate =
    mateBeforeMover !== undefined && mateBeforeMover > 0 && !(mateAfterMover !== undefined && mateAfterMover > 0);
  if (cls === 'inaccuracy' || cls === 'mistake' || cls === 'blunder') {
    if (missedMate && wAfter >= 50) {
      return base('miss', `${san} misses a mate in ${mateBeforeMover}.${bestNote}`);
    }
    const prev = ctx.prev;
    if (
      (cls === 'mistake' || cls === 'blunder') &&
      prev && prev.move.color === opp &&
      (ctx.prevEpLoss ?? 0) >= RULES.missOpponentErrorEp
    ) {
      const moverWinBeforeOppError = 100 - prev.winChanceBefore;
      const gained = wBefore - moverWinBeforeOppError;
      if (gained >= 10 && wAfter >= moverWinBeforeOppError - RULES.missTolerance && wBefore >= 50) {
        const bestLine = best ? lineMaterial(move.fenBefore, best.pv, mover) : undefined;
        const chance =
          bestLine?.biggestWon && bestLine.delta >= 2
            ? `misses the chance to win ${pieceWithArticle(bestLine.biggestWon)}`
            : 'misses a chance to punish the opponent';
        return base('miss', `${san} ${chance}.${bestNote}`);
      }
    }
  }

  if (cls === 'excellent') return base(cls, `${san} is an excellent move.`);
  if (cls === 'good') return base(cls, `${san} is a good move.${bestNote}`);

  // inaccuracy / mistake / blunder: find a reason
  const label = CLASSIFICATION_META[cls].label.toLowerCase();
  let reason = '';
  if (mateAfterOpp !== undefined && mateAfterOpp > 0 && !(mateBeforeOpp !== undefined && mateBeforeOpp > 0)) {
    reason = mateAfterOpp === 1 ? ' It allows checkmate in one.' : ` It allows mate in ${mateAfterOpp}.`;
  } else if (missedMate) {
    reason = ` It misses a mate in ${mateBeforeMover}.`;
  } else {
    const afterLine = evalAfter.lines[0];
    if (afterLine && best && played) {
      const immediate = played.captured ? PIECE_VALUE[played.captured] : 0;
      const playedLine = lineMaterial(move.fenAfter, afterLine.pv, mover);
      const bestLine = lineMaterial(move.fenBefore, best.pv, mover, 7);
      const loss = bestLine.delta - (immediate + playedLine.delta);
      if (loss >= 2) {
        const lost = playedLine.biggestLost;
        reason = lost && PIECE_VALUE[lost] >= 3 && PIECE_VALUE[lost] >= loss - 1
          ? ` This loses ${pieceWithArticle(lost)}.`
          : ' This loses material.';
      }
    }
    if (!reason) {
      if (wBefore >= 70 && wAfter < 70) reason = ' This throws away the advantage.';
      else if (wBefore > 30 && wAfter <= 30) reason = ' This gives the opponent a winning position.';
    }
  }
  return base(cls, `${san} is ${aOrAn(label)}.${reason}${bestNote}`);
}
