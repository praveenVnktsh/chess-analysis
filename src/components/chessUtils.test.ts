import { describe, expect, it } from 'vitest';
import { formatBarScore, formatClock, formatScore, materialFromFen, squareOrigin, uciLineToSan, checkmateWinner } from './chessUtils';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('chessUtils', () => {
  it('formats scores', () => {
    expect(formatScore({ type: 'cp', value: 130 })).toBe('+1.3');
    expect(formatScore({ type: 'cp', value: -45 })).toBe('-0.5');
    expect(formatScore({ type: 'cp', value: 2 })).toBe('0.0');
    expect(formatScore({ type: 'mate', value: 3 })).toBe('M3');
    expect(formatScore({ type: 'mate', value: -2 })).toBe('-M2');
    expect(formatBarScore({ type: 'cp', value: -1234 })).toBe('12');
  });

  it('converts UCI lines to SAN', () => {
    expect(uciLineToSan(START, ['e2e4', 'e7e5', 'g1f3', 'zzzz', 'b8c6'])).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('formats clocks', () => {
    expect(formatClock(605)).toBe('10:05');
    expect(formatClock(3725)).toBe('1:02:05');
    expect(formatClock(9.36)).toBe('0:09.4');
    expect(formatClock(undefined)).toBe('');
  });

  it('computes material', () => {
    const m = materialFromFen('rnb1kbnr/pppp1ppp/8/4p3/8/8/PPPPPPPP/RNBQKBN1 w Qkq - 0 1');
    expect(m.captured.w).toEqual(['q']);
    expect(m.captured.b).toEqual(['r']);
    expect(m.diff).toBe(4);
  });

  it('maps squares to pixels', () => {
    expect(squareOrigin('a8', 'white', 10)).toEqual({ x: 0, y: 0 });
    expect(squareOrigin('h1', 'white', 10)).toEqual({ x: 70, y: 70 });
    expect(squareOrigin('a8', 'black', 10)).toEqual({ x: 70, y: 70 });
  });

  it('detects checkmate', () => {
    expect(checkmateWinner('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')).toBe('b');
    expect(checkmateWinner(START)).toBeNull();
  });
});
