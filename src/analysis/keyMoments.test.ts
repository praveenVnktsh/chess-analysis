import { describe, expect, it } from 'vitest';
import type { Classification, GameReview, MoveAnalysis, PositionEval } from '../types';
import { keyMoments, numberedLine } from './keyMoments';
import { winChance } from './winChance';
import { buildGame, cp, pe } from './testUtils';
import { emptyCounts } from './meta';

// Same position as fixtures/sample.pgn before 36. a3 (White to move, ply 71) and before 36...d5 (ply 72).
const SANS = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Nxd5'];

type Spec = { cls: Classification; before: number; after: number; pv?: string[]; second?: number };

/** A review whose evals are white-POV centipawns: `before` is the eval of fenBefore, `after` of fenAfter. */
function makeReview(specs: Spec[]): GameReview {
  const game = buildGame(SANS.slice(0, specs.length));
  const moves: MoveAnalysis[] = game.moves.map((move, i) => {
    const s = specs[i];
    const lines: Array<[ReturnType<typeof cp>, string[]]> = [[cp(s.before), s.pv ?? [move.uci]]];
    if (s.second !== undefined) lines.push([cp(s.second), ['a2a3']]);
    const evalBefore: PositionEval = pe(move.fenBefore, ...lines);
    const evalAfter: PositionEval = pe(move.fenAfter, [cp(s.after), []]);
    return {
      move,
      classification: s.cls,
      evalBefore,
      evalAfter,
      bestMoveUci: (s.pv ?? [move.uci])[0],
      bestMoveSan: '',
      winChanceBefore: winChance(cp(s.before), move.color),
      winChanceAfter: winChance(cp(s.after), move.color),
      accuracy: 50,
      explanation: '',
    };
  });
  const summary = { accuracy: 50, estimatedRating: 1000, counts: emptyCounts() };
  return { game, moves, initialEval: pe(game.startFen, [cp(20), []]), white: summary, black: summary };
}

describe('keyMoments', () => {
  it('finds mistakes, blunders and swings in game order with mover-POV swings', () => {
    const r = makeReview([
      { cls: 'book', before: 20, after: 20 },
      { cls: 'book', before: 20, after: 20 },
      { cls: 'best', before: 20, after: 20 },
      { cls: 'good', before: 20, after: 30 },
      { cls: 'best', before: 30, after: 30 },
      // Black blunder: white eval goes from +0.3 to +4.0 → big drop for Black.
      { cls: 'blunder', before: 30, after: 400, pv: ['f8c5', 'd2d3', 'g8f6'] },
      // White mistake: gives most of it back.
      { cls: 'mistake', before: 400, after: 60 },
    ]);
    const km = keyMoments(r);
    expect(km.map((k) => k.ply)).toEqual([6, 7]);
    const [b, w] = km;
    expect(b.color).toBe('b');
    expect(b.kind).toBe('mistake');
    expect(b.swing).toBeGreaterThan(25);
    expect(b.winChanceBefore).toBeGreaterThan(b.winChanceAfter);
    expect(b.title).toBe('3... Nf6 — blunder: went from equal to losing');
    expect(b.bestLineSan).toEqual(['Bc5', 'd3', 'Nf6']);
    expect(b.bestMoveSan).toBe('Bc5');
    expect(b.playedLineSan.slice(0, 2)).toEqual(['Nf6', 'Ng5']);
    expect(b.playedLineHint).toBe('3... Nf6 4. Ng5');
    expect(w.title).toBe('4. Ng5 — mistake: lost a winning position');
    expect(w.swing).toBeGreaterThan(20);
  });

  it('treats an eval improving for White as a gain for White, not Black (no false moment)', () => {
    const r = makeReview([
      { cls: 'best', before: 20, after: 20 },
      { cls: 'good', before: 20, after: -200 }, // Black improves: good for black
    ]);
    expect(keyMoments(r)).toEqual([]);
  });

  it('includes untagged moves that drop ≥ 10 points, and great/brilliant finds as good-find', () => {
    const r = makeReview([
      { cls: 'good', before: 20, after: -120 }, // white drops ~16 pts
      { cls: 'great', before: -120, after: -120, second: 300 },
    ]);
    const km = keyMoments(r);
    expect(km.map((k) => k.kind)).toEqual(['mistake', 'good-find']);
    expect(km[0].summary.startsWith('turning point')).toBe(true);
    expect(km[1].swing).toBeGreaterThan(20);
  });

  it('labels misses as missed-win', () => {
    const r = makeReview([{ cls: 'miss', before: 500, after: 50 }]);
    const [k] = keyMoments(r);
    expect(k.kind).toBe('missed-win');
    expect(k.summary).toBe('miss: missed a winning continuation');
  });

  it('filters by colour', () => {
    const r = makeReview([
      { cls: 'mistake', before: 20, after: -150 },
      { cls: 'blunder', before: -150, after: 500 },
    ]);
    expect(keyMoments(r, { color: 'w' }).map((k) => k.ply)).toEqual([1]);
    expect(keyMoments(r, { color: 'b' }).map((k) => k.ply)).toEqual([2]);
  });

  it('caps at max by swing but always keeps blunders', () => {
    const r = makeReview([
      { cls: 'inaccuracy', before: 0, after: -60 },
      { cls: 'blunder', before: -60, after: 120 },
      { cls: 'mistake', before: 120, after: -200 },
      { cls: 'inaccuracy', before: -200, after: -150 },
      { cls: 'blunder', before: -150, after: 900 },
    ]);
    const km = keyMoments(r, { max: 3 });
    expect(km.map((k) => k.ply)).toEqual([2, 3, 5]);
    expect(keyMoments(r, { max: 1 }).map((k) => k.ply)).toEqual([2, 5]);
  });
});

describe('numberedLine', () => {
  it('numbers from a black-to-move position', () => {
    const fen = '4k3/8/8/8/8/8/8/4K3 b - - 0 36';
    expect(numberedLine(fen, ['Kd8', 'Kd2', 'Kc8'])).toBe('36... Kd8 37. Kd2 Kc8');
  });
});
