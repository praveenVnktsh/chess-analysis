import { describe, it, expect } from 'vitest';
import { Chess } from 'chess.js';
import { lookupOpening, toEpd } from './index';

function fenAfter(moves: string[]): string {
  const c = new Chess();
  for (const m of moves) c.move(m);
  return c.fen();
}

describe('lookupOpening', () => {
  it('1.e4 -> King\'s Pawn Game', () => {
    expect(lookupOpening(fenAfter(['e4']))).toEqual({ eco: 'B00', name: "King's Pawn Game" });
  });

  it('Sicilian Defense', () => {
    const o = lookupOpening(fenAfter(['e4', 'c5']));
    expect(o?.eco).toBe('B20');
    expect(o?.name).toBe('Sicilian Defense');
  });

  it('Ruy Lopez', () => {
    const o = lookupOpening(fenAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']));
    expect(o?.eco).toBe('C60');
    expect(o?.name).toMatch(/^Ruy Lopez/);
  });

  it('transpositions resolve to the same opening', () => {
    const a = lookupOpening(fenAfter(['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4']));
    const b = lookupOpening(fenAfter(['c4', 'e6', 'Nc3', 'Nf6', 'd4', 'Bb4']));
    expect(a).toBeDefined();
    expect(a?.name).toMatch(/Nimzo-Indian/);
    expect(b).toEqual(a);
  });

  it('ignores halfmove/fullmove counters', () => {
    const fen = fenAfter(['e4']).split(' ').slice(0, 4).join(' ') + ' 7 42';
    expect(lookupOpening(fen)?.name).toBe("King's Pawn Game");
  });

  it('random middlegame FEN -> undefined', () => {
    expect(lookupOpening('r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N1PN2/PP3PPP/R2QKB1R w KQ - 4 9')).toBeUndefined();
    expect(lookupOpening('8/8/8/4k3/8/8/4K3/8 w - - 0 60')).toBeUndefined();
  });

  it('invalid input -> undefined', () => {
    expect(lookupOpening('')).toBeUndefined();
    expect(lookupOpening('garbage')).toBeUndefined();
  });

  it('FEN with non-capturable ep square still matches (ep normalized)', () => {
    // Older tools/chess.com emit the ep square after every double push.
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    expect(toEpd(fen)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -');
    expect(lookupOpening(fen)?.name).toBe("King's Pawn Game");
  });

  it('keeps ep square when a legal ep capture exists', () => {
    // 1.e4 d5 2.e5 f5 : exf6 e.p. is legal
    const fen = fenAfter(['e4', 'd5', 'e5', 'f5']);
    expect(toEpd(fen)?.endsWith(' f6')).toBe(true);
    const o = lookupOpening(fen);
    if (o) expect(o.eco).toMatch(/^B01/);
    // Same position with '-' instead must be a different key
    expect(toEpd(fen.replace(' f6 ', ' - '))?.endsWith(' -')).toBe(true);
  });
});
