import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Chess } from 'chess.js';
import type { PositionEval } from '../types';
import { lookupOpening } from '../openings';
import {
  reviewGame, winChance, CLASSIFICATION_META, classifyMove, moveAccuracy, gameAccuracy,
  accuracyToRating, estimateRating,
} from './index';
import { buildGame, cp, mate, pe } from './testUtils';
import { see, sacrificedMaterial } from './material';

vi.mock('../openings', () => ({ lookupOpening: vi.fn(() => undefined) }));
const mockedLookup = vi.mocked(lookupOpening);

beforeEach(() => {
  mockedLookup.mockReset();
  mockedLookup.mockReturnValue(undefined);
});

const noBook = { stillInBook: false, lookupOpening: () => undefined };

describe('winChance', () => {
  it('is 50 at equality and symmetric between colours', () => {
    expect(winChance(cp(0), 'w')).toBeCloseTo(50);
    for (const v of [-800, -120, 35, 400, 2000]) {
      expect(winChance(cp(v), 'w') + winChance(cp(v), 'b')).toBeCloseTo(100);
      expect(winChance(cp(v), 'w')).toBeCloseTo(winChance(cp(-v), 'b'));
    }
  });
  it('is monotone in centipawns and bounded', () => {
    let prev = -1;
    for (let v = -1500; v <= 1500; v += 50) {
      const w = winChance(cp(v), 'w');
      expect(w).toBeGreaterThanOrEqual(prev);
      expect(w).toBeGreaterThanOrEqual(0);
      expect(w).toBeLessThanOrEqual(100);
      prev = w;
    }
  });
  it('maps mate scores to 100/0', () => {
    expect(winChance(mate(3), 'w')).toBe(100);
    expect(winChance(mate(3), 'b')).toBe(0);
    expect(winChance(mate(-2), 'b')).toBe(100);
  });
  it('resolves mate 0 using the fen', () => {
    const c = new Chess();
    for (const m of ['f3', 'e5', 'g4', 'Qh4#']) c.move(m);
    expect(c.isCheckmate()).toBe(true);
    expect(winChance(mate(0), 'w', c.fen())).toBe(0);
    expect(winChance(mate(0), 'b', c.fen())).toBe(100);
  });
});

describe('CLASSIFICATION_META', () => {
  it('covers every classification', () => {
    const keys = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder', 'forced'];
    for (const k of keys) {
      const m = CLASSIFICATION_META[k as keyof typeof CLASSIFICATION_META];
      expect(m.label.length).toBeGreaterThan(0);
      expect(m.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(CLASSIFICATION_META.blunder.symbol).toBe('??');
    expect(CLASSIFICATION_META.brilliant.symbol).toBe('!!');
  });
});

describe('classifyMove', () => {
  it('flags a queen blunder and explains it (white)', () => {
    const g = buildGame(['e4', 'd5', 'Qg4']);
    const mv = g.moves[2];
    const before = pe(mv.fenBefore, [cp(30), ['e4d5', 'd8d5']], [cp(20), ['b1c3']]);
    const after = pe(mv.fenAfter, [cp(-900), ['c8g4', 'g1f3']]);
    const r = classifyMove(mv, before, after, noBook);
    expect(r.classification).toBe('blunder');
    expect(r.bestMoveSan).toBe('exd5');
    expect(r.explanation).toContain('Qg4 is a blunder');
    expect(r.explanation).toContain('loses the queen');
    expect(r.explanation).toContain('exd5 was best');
    expect(r.accuracy).toBeLessThan(20);
  });

  it('flags the mirrored queen blunder for black (POV symmetry)', () => {
    const g = buildGame(['d4', 'e5', 'Nf3', 'Qg5']);
    const mv = g.moves[3];
    expect(mv.color).toBe('b');
    const before = pe(mv.fenBefore, [cp(-30), ['e5d4', 'd1d4']], [cp(-20), ['e5e4']]);
    const after = pe(mv.fenAfter, [cp(900), ['c1g5', 'g8f6']]);
    const r = classifyMove(mv, before, after, noBook);
    expect(r.classification).toBe('blunder');
    expect(r.explanation).toContain('loses the queen');
    expect(r.bestMoveSan).toBe('exd4');
    expect(r.winChanceBefore).toBeGreaterThan(50);
    expect(r.winChanceAfter).toBeLessThan(10);
  });

  it('labels the engine top move Best and small drops Excellent/Good/Inaccuracy/Mistake', () => {
    const g = buildGame(['e4']);
    const mv = g.moves[0];
    const top = classifyMove(mv, pe(mv.fenBefore, [cp(30), ['e2e4']]), pe(mv.fenAfter, [cp(30), ['e7e5']]), noBook);
    expect(top.classification).toBe('best');
    expect(top.explanation).toBe('e4 is the best move.');
    const drop = (afterCp: number) =>
      classifyMove(mv, pe(mv.fenBefore, [cp(30), ['d2d4']]), pe(mv.fenAfter, [cp(afterCp), ['e7e5']]), noBook).classification;
    expect(drop(25)).toBe('excellent');
    expect(drop(0)).toBe('good');
    expect(drop(-50)).toBe('inaccuracy');
    expect(drop(-120)).toBe('mistake');
    expect(drop(-300)).toBe('blunder');
  });

  it('marks a missed mate as Miss', () => {
    const g = buildGame(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'd3']);
    const mv = g.moves[6];
    const before = pe(mv.fenBefore, [mate(1), ['h5f7']], [cp(300), ['h5e5']]);
    const after = pe(mv.fenAfter, [cp(300), ['f6h5']]);
    const r = classifyMove(mv, before, after, noBook);
    expect(r.classification).toBe('miss');
    expect(r.explanation).toBe('d3 misses a mate in 1. Qxf7# was best.');
  });

  it('marks failing to punish an opponent blunder as Miss (not blunder)', () => {
    const g = buildGame(['e4', 'd5', 'Qg4', 'Nf6']);
    const oppMv = g.moves[2];
    const mv = g.moves[3];
    const oppBefore = pe(oppMv.fenBefore, [cp(30), ['e4d5']]);
    const oppAfter = pe(oppMv.fenAfter, [cp(-900), ['c8g4']]);
    const prev = classifyMove(oppMv, oppBefore, oppAfter, noBook);
    const before = oppAfter;
    const after = pe(mv.fenAfter, [cp(40), ['g4f4']]);
    const r = classifyMove(mv, before, after, {
      ...noBook,
      prev: { ...prev, move: oppMv, evalBefore: oppBefore, evalAfter: oppAfter },
      prevEpLoss: prev.epLoss,
    });
    expect(r.classification).toBe('miss');
    expect(r.explanation).toContain('misses the chance to win the queen');
  });

  it('detects a brilliant piece sacrifice', () => {
    const fen = '6rk/6pp/8/8/8/3B4/5PPP/3Q2K1 w - - 0 1';
    const g = buildGame(['Bxh7'], fen);
    const mv = g.moves[0];
    const before = pe(fen, [cp(250), ['d3h7', 'h8h7', 'd1h5']], [cp(40), ['d1d2']]);
    const after = pe(mv.fenAfter, [cp(250), ['h8h7', 'd1h5']]);
    const r = classifyMove(mv, before, after, noBook);
    expect(r.classification).toBe('brilliant');
    expect(r.explanation).toContain('brilliant');
  });

  it('does not give Brilliant when the position was already won anyway', () => {
    const fen = '6rk/6pp/8/8/8/3B4/5PPP/3Q2K1 w - - 0 1';
    const g = buildGame(['Bxh7'], fen);
    const mv = g.moves[0];
    const before = pe(fen, [cp(900), ['d3h7']], [cp(800), ['d1d2']]);
    const after = pe(mv.fenAfter, [cp(900), ['h8h7']]);
    expect(classifyMove(mv, before, after, noBook).classification).toBe('best');
  });

  it('does not treat a pawn sacrifice as Brilliant', () => {
    const g = buildGame(['e4', 'd5', 'c4']);
    const mv = g.moves[2];
    const before = pe(mv.fenBefore, [cp(30), ['c2c4']], [cp(25), ['e4d5']]);
    const after = pe(mv.fenAfter, [cp(30), ['d5e4']]);
    expect(classifyMove(mv, before, after, noBook).classification).toBe('best');
  });

  it('gives Great for an only-move that holds', () => {
    const g = buildGame(['e4']);
    const mv = g.moves[0];
    const before = pe(mv.fenBefore, [cp(10), ['e2e4']], [cp(-500), ['d2d4']]);
    const after = pe(mv.fenAfter, [cp(10), ['e7e5']]);
    const r = classifyMove(mv, before, after, noBook);
    expect(r.classification).toBe('great');
    expect(r.explanation).toContain('great move');
  });

  it('does not give Great when the alternative is barely worse', () => {
    const g = buildGame(['e4']);
    const mv = g.moves[0];
    const before = pe(mv.fenBefore, [cp(10), ['e2e4']], [cp(-20), ['d2d4']]);
    const after = pe(mv.fenAfter, [cp(10), ['e7e5']]);
    expect(classifyMove(mv, before, after, noBook).classification).toBe('best');
  });

  it('marks the only legal move as Forced', () => {
    const fen = 'k7/8/1K6/8/8/8/8/R7 b - - 0 1';
    expect(new Chess(fen).moves()).toEqual(['Kb8']);
    const g = buildGame(['Kb8'], fen);
    const mv = g.moves[0];
    const r = classifyMove(mv, pe(fen, [mate(-5), ['a8b8']]), pe(mv.fenAfter, [mate(4), ['a1a7']]), noBook);
    expect(r.classification).toBe('forced');
    expect(r.explanation).toBe('Kb8 is the only legal move.');
  });

  it('explains allowing mate', () => {
    const g = buildGame(['f3', 'e5', 'g4']);
    const mv = g.moves[2];
    const r = classifyMove(mv, pe(mv.fenBefore, [cp(-50), ['e2e4']]), pe(mv.fenAfter, [mate(-1), ['d8h4']]), noBook);
    expect(r.classification).toBe('blunder');
    expect(r.explanation).toContain('allows checkmate in one');
    expect(r.explanation).toContain('e4 was best');
  });
});

describe('material helpers', () => {
  it('computes SEE and sacrifices', () => {
    const fen = '6rk/6pp/8/8/8/3B4/5PPP/3Q2K1 w - - 0 1';
    const c = new Chess(fen);
    c.move('Bxh7');
    expect(see(new Chess(c.fen()), 'h7')).toBe(3);
    expect(sacrificedMaterial(fen, c.fen(), 1)).toBe(2);
  });
});

describe('accuracy', () => {
  it('per-move accuracy is 100 for no loss and bounded', () => {
    expect(moveAccuracy(60, 60)).toBe(100);
    expect(moveAccuracy(60, 70)).toBe(100);
    expect(moveAccuracy(100, 0)).toBeGreaterThanOrEqual(0);
    expect(moveAccuracy(100, 0)).toBeLessThan(5);
    expect(moveAccuracy(55, 50)).toBeGreaterThan(moveAccuracy(55, 40));
  });

  it('game accuracy is within bounds and 100 for perfect play', () => {
    const flat = Array(21).fill(55);
    const a = gameAccuracy(flat, 'w');
    expect(a.w).toBeCloseTo(100);
    expect(a.b).toBeCloseTo(100);
    const wild = [50, 50, 20, 80, 10, 90, 5, 95, 0, 100, 0];
    const b = gameAccuracy(wild, 'w');
    for (const v of [b.w, b.b]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(100);
    }
  });

  it('is POV symmetric', () => {
    const s = [50, 52, 30, 33, 35, 60, 58, 20, 22];
    const a = gameAccuracy(s, 'w');
    const flipped = gameAccuracy(s.map((x) => 100 - x), 'b');
    expect(flipped.b).toBeCloseTo(a.w);
    expect(flipped.w).toBeCloseTo(a.b);
  });

  it('rating curve is monotone and blends with Elo', () => {
    let prev = 0;
    for (let a = 0; a <= 100; a += 1) {
      const r = accuracyToRating(a);
      expect(r).toBeGreaterThanOrEqual(prev);
      prev = r;
    }
    expect(estimateRating(90, 30)).toBeGreaterThan(estimateRating(70, 30));
    const blended = estimateRating(95, 30, 1200);
    expect(blended).toBeGreaterThan(1200);
    expect(blended).toBeLessThan(accuracyToRating(95));
    // tiny sample stays near Elo
    expect(Math.abs(estimateRating(95, 1, 1200) - 1200)).toBeLessThan(200);
  });
});

describe('reviewGame', () => {
  it('evaluates each position once, reports progress, handles book and terminal mate', async () => {
    const g = buildGame(['f3', 'e5', 'g4', 'Qh4#'], undefined, { whiteElo: 800, blackElo: 900 });
    mockedLookup.mockImplementation((fen: string) =>
      fen === g.moves[0].fenAfter ? { eco: 'A00', name: "Barnes Opening" } :
      fen === g.moves[2].fenAfter ? { eco: 'A00', name: 'Late book' } : undefined);
    const evals: Record<string, PositionEval> = {
      [g.startFen]: pe(g.startFen, [cp(30), ['e2e4']]),
      [g.moves[0].fenAfter]: pe(g.moves[0].fenAfter, [cp(-40), ['e7e5']]),
      [g.moves[1].fenAfter]: pe(g.moves[1].fenAfter, [cp(-50), ['e2e4']]),
      [g.moves[2].fenAfter]: pe(g.moves[2].fenAfter, [mate(-1), ['d8h4']]),
    };
    const evaluate = vi.fn(async (fen: string) => {
      const e = evals[fen];
      if (!e) throw new Error('unexpected fen ' + fen);
      return e;
    });
    const progress: Array<[number, number]> = [];
    const review = await reviewGame(g, evaluate, (d, t) => progress.push([d, t]));

    expect(evaluate).toHaveBeenCalledTimes(4); // final mate position synthesized
    expect(progress[progress.length - 1]).toEqual([5, 5]);
    expect(review.moves.map((m) => m.classification)).toEqual(['book', 'best', 'blunder', 'best']);
    expect(review.moves[3].explanation).toBe('Qh4# is checkmate!');
    expect(review.moves[2].explanation).toContain('allows checkmate in one');
    expect(review.opening?.name).toBe('Barnes Opening');
    expect(review.white.counts.blunder).toBe(1);
    expect(review.white.counts.book).toBe(1);
    expect(review.black.counts.best).toBe(2);
    expect(review.black.accuracy).toBeGreaterThan(review.white.accuracy);
    expect(review.moves[1].evalAfter).toBe(review.moves[2].evalBefore);
    expect(review.initialEval).toBe(review.moves[0].evalBefore);
  });

  it('handles an empty game', async () => {
    const g = buildGame([]);
    const review = await reviewGame(g, async (fen) => pe(fen, [cp(20), ['e2e4']]));
    expect(review.moves).toEqual([]);
    expect(review.white.accuracy).toBe(100);
  });
});
