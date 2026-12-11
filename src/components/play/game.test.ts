import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { parsePgn } from '../../import';
import { buildPgn, detectOutcome, replay, takebackCount, thinkDelay, tryMove } from './game';

describe('play/game', () => {
  it('detects checkmate (fool’s mate)', () => {
    const { chess } = replay(['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    expect(detectOutcome(chess)).toEqual({ result: '0-1', reason: 'checkmate', winner: 'b' });
  });

  it('detects stalemate', () => {
    const chess = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(detectOutcome(chess)?.reason).toBe('stalemate');
  });

  it('detects insufficient material', () => {
    expect(detectOutcome(new Chess('8/8/8/4k3/8/8/2K5/8 w - - 0 1'))?.reason).toBe('insufficient material');
  });

  it('detects threefold repetition', () => {
    const { chess } = replay(['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8']);
    expect(detectOutcome(chess)?.reason).toBe('threefold repetition');
  });

  it('detects the fifty-move rule', () => {
    const chess = new Chess('8/8/8/4k3/8/8/2K5/R7 w - - 99 80');
    chess.move('Ra2');
    expect(detectOutcome(chess)?.reason).toBe('fifty-move rule');
  });

  it('returns null for an ongoing game', () => {
    expect(detectOutcome(replay(['e2e4']).chess)).toBeNull();
  });

  it('validates moves and auto-promotes', () => {
    expect(tryMove('8/P7/8/8/8/8/8/k6K w - - 0 1', 'a7', 'a8')?.uci).toBe('a7a8q');
    expect(tryMove('8/P7/8/8/8/8/8/k6K w - - 0 1', 'a7', 'a8', 'n')?.san).toBe('a8=N');
    expect(tryMove(new Chess().fen(), 'e2', 'e5')).toBeNull();
  });

  it('computes takeback length', () => {
    const W = { color: 'w' as const };
    const B = { color: 'b' as const };
    expect(takebackCount([W, B], 'w')).toBe(2); // undo Maia reply + my move
    expect(takebackCount([W, B, W], 'w')).toBe(1); // Maia has not replied yet
    expect(takebackCount([W], 'b')).toBe(0); // I am black and have not moved
    expect(takebackCount([W, B, W], 'b')).toBe(2);
  });

  it('builds a PGN that round-trips through the importer', () => {
    const { moves } = replay(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'f3g5', 'd7d5', 'e4d5', 'f6d5', 'g5f7']);
    const pgn = buildPgn(
      moves.map((m) => m.san),
      { white: 'You', black: 'Maia', whiteElo: 1100, blackElo: 1800, result: '*', date: new Date(2026, 0, 2) },
    );
    expect(pgn).toContain('[Date "2026.01.02"]');
    expect(pgn).toContain('1. e4 e5 2. Nf3 Nc6');
    const parsed = parsePgn(pgn);
    expect(parsed.moves.map((m) => m.uci)).toEqual(moves.map((m) => m.uci));
    expect(parsed.headers.whiteElo).toBe(1100);
    expect(parsed.headers.blackElo).toBe(1800);
  });

  it('thinks longer when unsure', () => {
    const r = () => 0.5;
    expect(thinkDelay(0.2, 20, r)).toBeGreaterThan(thinkDelay(0.9, 20, r));
    expect(thinkDelay(0.9, 2, r)).toBeLessThan(2000);
  });
});
