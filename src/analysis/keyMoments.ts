import { Chess } from 'chess.js';
import type { Classification, GameReview, MoveAnalysis } from '../types';
import { winChance } from './winChance';

/** What kind of turning point a key moment is. */
export type KeyMomentKind = 'mistake' | 'missed-win' | 'good-find';

export interface KeyMoment {
  /** 1-based ply of the move (the board shows the position after it; it was played from ply-1). */
  ply: number;
  color: 'w' | 'b';
  san: string;
  /** "36." or "36..." */
  moveLabel: string;
  classification: Classification;
  /**
   * Win% points (0..100) that the move changed for its mover. For mistakes / missed wins this is the
   * drop (winChanceBefore - winChanceAfter, ≥ 0). For good finds it is how much better the move was
   * than the engine's second choice (≥ 0), i.e. what a weaker move would have cost.
   */
  swing: number;
  kind: KeyMomentKind;
  /** Short headline, e.g. "36. a3 — blunder: lost a winning position". */
  title: string;
  /** The part of the title after the em dash, e.g. "blunder: lost a winning position". */
  summary: string;
  /** The summary without the classification, e.g. "lost a winning position". */
  reason: string;
  bestMoveSan: string;
  bestMoveUci: string;
  /** Engine principal variation from the position before the move, in SAN (≤ 10 plies). */
  bestLineSan: string[];
  bestLineUci: string[];
  /** What was actually played from this move on (≤ 10 plies), in SAN. */
  playedLineSan: string[];
  /** e.g. "36. a3 Qxb2 37. Rb1" — the start of the game continuation. */
  playedLineHint?: string;
  winChanceBefore: number;
  winChanceAfter: number;
}

export interface KeyMomentOptions {
  /** Maximum number of moments (default 8). Blunders are always kept, even beyond the limit. */
  max?: number;
  /** Only moments for moves by this colour. */
  color?: 'w' | 'b';
}

const NEGATIVE = new Set<Classification>(['inaccuracy', 'mistake', 'miss', 'blunder']);
const POSITIVE = new Set<Classification>(['great', 'brilliant']);
const SKIP = new Set<Classification>(['book', 'forced']);
/** A move with a drop of at least this many win% points is a turning point whatever its label. */
export const SWING_THRESHOLD = 10;
const LINE_PLIES = 10;

/** Convert UCI moves to SAN from `fen`, stopping at the first illegal move. */
export function uciLineToSanList(fen: string, ucis: string[], max = LINE_PLIES): string[] {
  const out: string[] = [];
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return out;
  }
  for (const u of ucis.slice(0, max)) {
    try {
      out.push(chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined }).san);
    } catch {
      break;
    }
  }
  return out;
}

/** "36." for White, "36..." for Black. */
export function moveLabelFor(m: MoveAnalysis): string {
  const n = Number(m.move.fenBefore.split(' ')[5]) || Math.ceil(m.move.ply / 2);
  return `${n}${m.move.color === 'w' ? '.' : '...'}`;
}

/** Format a SAN list with move numbers starting at `fen`'s side / move number: "36. a3 Qxb2 37. Rb1". */
export function numberedLine(fen: string, sans: string[]): string {
  const parts = fen.split(' ');
  let n = Number(parts[5]) || 1;
  let turn = parts[1] === 'b' ? 'b' : 'w';
  const out: string[] = [];
  sans.forEach((s, i) => {
    if (turn === 'w') out.push(`${n}. ${s}`);
    else out.push(i === 0 ? `${n}... ${s}` : s);
    if (turn === 'b') n++;
    turn = turn === 'w' ? 'b' : 'w';
  });
  return out.join(' ');
}

const band = (w: number) => (w >= 70 ? 'winning' : w <= 30 ? 'losing' : 'equal');

function describeMoment(m: MoveAnalysis, drop: number, kind: KeyMomentKind): string {
  const before = band(m.winChanceBefore);
  const after = band(m.winChanceAfter);
  if (kind === 'good-find') {
    return m.classification === 'brilliant' ? 'brilliant: a sacrifice that works' : 'great move: the only strong move';
  }
  let what: string;
  if (kind === 'missed-win') what = before === 'winning' ? 'missed a winning continuation' : 'missed a chance to punish';
  else if (before === 'winning' && after === 'losing') what = 'threw away a winning position';
  else if (before === 'winning' && after === 'equal' && drop >= SWING_THRESHOLD) what = 'lost a winning position';
  else if (before === 'equal' && after === 'losing' && drop >= SWING_THRESHOLD) what = 'went from equal to losing';
  else if (before === 'winning') what = 'let the advantage slip';
  else if (before === 'losing') what = 'made a bad position worse';
  else if (drop >= 20) what = 'gave the opponent a clear edge';
  else if (drop >= SWING_THRESHOLD) what = 'gave away part of the advantage';
  else what = 'a small slip';
  const name = NEGATIVE.has(m.classification) ? m.classification : 'turning point';
  return `${name}: ${what}`;
}

/** Build a key moment for one analysed move. */
export function toKeyMoment(review: GameReview, index: number, kind: KeyMomentKind, swing: number): KeyMoment {
  const m = review.moves[index];
  const pv = m.evalBefore.lines[0]?.pv?.length ? m.evalBefore.lines[0].pv : m.bestMoveUci ? [m.bestMoveUci] : [];
  const bestLineSan = uciLineToSanList(m.move.fenBefore, pv, LINE_PLIES);
  const played = review.moves.slice(index, index + LINE_PLIES).map((x) => x.move.san);
  const moveLabel = moveLabelFor(m);
  const summary = describeMoment(m, swing, kind);
  return {
    ply: m.move.ply,
    color: m.move.color,
    san: m.move.san,
    moveLabel,
    classification: m.classification,
    swing,
    kind,
    title: `${moveLabel} ${m.move.san} — ${summary}`,
    summary,
    reason: summary.slice(summary.indexOf(': ') + 2),
    bestMoveSan: m.bestMoveSan || bestLineSan[0] || '',
    bestMoveUci: m.bestMoveUci || pv[0] || '',
    bestLineSan,
    bestLineUci: pv.slice(0, bestLineSan.length),
    playedLineSan: played,
    playedLineHint: played.length ? numberedLine(m.move.fenBefore, played.slice(0, 4)) : undefined,
    winChanceBefore: m.winChanceBefore,
    winChanceAfter: m.winChanceAfter,
  };
}

/**
 * Turning points of a game, in game order: every mistake / miss / blunder, inaccuracies and any
 * other move that dropped the mover's winning chances by ≥ 10 points, plus great / brilliant finds.
 * When there are more than `max` (default 8), the largest swings are kept — blunders always are.
 */
export function keyMoments(review: GameReview, opts: KeyMomentOptions = {}): KeyMoment[] {
  const max = opts.max ?? 8;
  const found: KeyMoment[] = [];
  review.moves.forEach((m, i) => {
    if (opts.color && m.move.color !== opts.color) return;
    if (SKIP.has(m.classification)) return;
    const drop = Math.max(0, m.winChanceBefore - m.winChanceAfter);
    if (NEGATIVE.has(m.classification) || drop >= SWING_THRESHOLD) {
      const kind: KeyMomentKind = m.classification === 'miss' ? 'missed-win' : 'mistake';
      found.push(toKeyMoment(review, i, kind, drop));
    } else if (POSITIVE.has(m.classification)) {
      const second = m.evalBefore.lines[1];
      const gap = second ? Math.max(0, m.winChanceAfter - winChance(second.score, m.move.color)) : 0;
      found.push(toKeyMoment(review, i, 'good-find', gap));
    }
  });
  if (found.length <= max) return found;
  const blunders = found.filter((k) => k.classification === 'blunder');
  const rest = found.filter((k) => k.classification !== 'blunder').sort((a, b) => b.swing - a.swing || a.ply - b.ply);
  const keep = new Set<KeyMoment>([...blunders, ...rest.slice(0, Math.max(0, max - blunders.length))]);
  return found.filter((k) => keep.has(k));
}
