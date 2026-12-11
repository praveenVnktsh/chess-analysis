import { describe, expect, it } from 'vitest';
import { LruCache } from './lru.ts';
import { terminalEval } from './terminal.ts';
import { SearchCollector, parseBestMove, parseInfoLine, sideToMove, toWhitePov } from './uci.ts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';

describe('sideToMove / toWhitePov', () => {
  it('reads side to move', () => {
    expect(sideToMove(START)).toBe('w');
    expect(sideToMove(AFTER_E4)).toBe('b');
  });
  it('flips for black and avoids -0', () => {
    expect(toWhitePov({ type: 'cp', value: 35 }, 'b')).toEqual({ type: 'cp', value: -35 });
    expect(toWhitePov({ type: 'mate', value: -3 }, 'b')).toEqual({ type: 'mate', value: 3 });
    expect(Object.is(toWhitePov({ type: 'cp', value: 0 }, 'b').value, 0)).toBe(true);
    expect(toWhitePov({ type: 'cp', value: 35 }, 'w')).toEqual({ type: 'cp', value: 35 });
  });
});

describe('parseInfoLine', () => {
  it('parses a cp line, white to move', () => {
    const l = parseInfoLine(
      'info depth 12 seldepth 15 multipv 1 score cp 31 nodes 100 nps 10 time 5 pv e2e4 e7e5 g1f3',
      'w',
    );
    expect(l).toEqual({ multipv: 1, depth: 12, score: { type: 'cp', value: 31 }, pv: ['e2e4', 'e7e5', 'g1f3'] });
  });
  it('flips cp for black to move', () => {
    const l = parseInfoLine('info depth 10 multipv 2 score cp 40 nodes 1 pv e7e5 g1f3', 'b');
    expect(l?.score).toEqual({ type: 'cp', value: -40 });
    expect(l?.multipv).toBe(2);
  });
  it('parses mate scores and flips them for black', () => {
    expect(parseInfoLine('info depth 20 multipv 1 score mate 3 pv d8h4', 'w')?.score).toEqual({ type: 'mate', value: 3 });
    // black to move, black mates in 2 -> white POV mate -2
    expect(parseInfoLine('info depth 20 multipv 1 score mate 2 pv d8h4 g2g3', 'b')?.score).toEqual({ type: 'mate', value: -2 });
    // black to move, black gets mated in 4 -> white POV mate +4
    expect(parseInfoLine('info depth 20 multipv 1 score mate -4 pv a7a6', 'b')?.score).toEqual({ type: 'mate', value: 4 });
  });
  it('handles wdl and missing multipv (defaults to 1)', () => {
    const l = parseInfoLine('info depth 5 score cp -12 wdl 100 800 100 nodes 5 pv d2d4', 'w');
    expect(l).toEqual({ multipv: 1, depth: 5, score: { type: 'cp', value: -12 }, pv: ['d2d4'] });
  });
  it('ignores lowerbound / upperbound lines', () => {
    expect(parseInfoLine('info depth 14 multipv 1 score cp 50 lowerbound nodes 1 pv e2e4', 'w')).toBeNull();
    expect(parseInfoLine('info depth 14 multipv 1 score cp 50 upperbound nodes 1 pv e2e4', 'w')).toBeNull();
  });
  it('ignores non-pv lines', () => {
    expect(parseInfoLine('info depth 3 currmove e2e4 currmovenumber 1', 'w')).toBeNull();
    expect(parseInfoLine('info string NNUE evaluation using nn.nnue enabled', 'w')).toBeNull();
    expect(parseInfoLine('readyok', 'w')).toBeNull();
    expect(parseInfoLine('info depth 0 score mate 0', 'w')).toBeNull();
  });
});

describe('parseBestMove', () => {
  it('parses bestmove lines', () => {
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toBe('e2e4');
    expect(parseBestMove('bestmove (none)')).toBe('(none)');
    expect(parseBestMove('info depth 1')).toBeNull();
  });
});

describe('SearchCollector', () => {
  it('keeps the latest line per multipv, sorted by multipv, white POV', () => {
    const c = new SearchCollector(AFTER_E4);
    const out = [
      'info depth 1 seldepth 1 multipv 1 score cp -10 nodes 20 pv c7c5',
      'info depth 1 seldepth 1 multipv 2 score cp -20 nodes 20 pv e7e5',
      'info depth 2 seldepth 2 multipv 2 score cp -25 nodes 40 pv d7d5',
      'info depth 2 seldepth 2 multipv 1 score cp -30 nodes 40 pv e7e5 g1f3',
      'info depth 3 seldepth 3 multipv 1 score cp 99 upperbound nodes 60 pv a7a6',
    ];
    for (const l of out) expect(c.push(l)).toBe(false);
    expect(c.push('bestmove e7e5 ponder g1f3')).toBe(true);
    const r = c.result();
    expect(r.fen).toBe(AFTER_E4);
    expect(r.depth).toBe(2);
    expect(r.lines.map((l) => l.multipv)).toEqual([1, 2]);
    expect(r.lines[0]).toEqual({ multipv: 1, depth: 2, score: { type: 'cp', value: 30 }, pv: ['e7e5', 'g1f3'] });
    expect(r.lines[1].score).toEqual({ type: 'cp', value: 25 });
  });
});

describe('terminalEval', () => {
  it('returns mate 0 for checkmate (fool\'s mate, white mated)', () => {
    const fen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    expect(terminalEval(fen)).toEqual({
      fen,
      depth: 0,
      lines: [{ multipv: 1, score: { type: 'mate', value: 0 }, pv: [], depth: 0 }],
    });
  });
  it('returns cp 0 for stalemate', () => {
    const fen = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    expect(terminalEval(fen)?.lines[0].score).toEqual({ type: 'cp', value: 0 });
  });
  it('returns undefined for normal positions and throws for bad fen', () => {
    expect(terminalEval(START)).toBeUndefined();
    expect(() => terminalEval('not a fen')).toThrow(/Invalid FEN/);
  });
});

describe('LruCache', () => {
  it('evicts least recently used', () => {
    const c = new LruCache<string, number>(2);
    c.set('a', 1);
    c.set('b', 2);
    expect(c.get('a')).toBe(1);
    c.set('c', 3);
    expect(c.get('b')).toBeUndefined();
    expect(c.get('a')).toBe(1);
    expect(c.get('c')).toBe(3);
  });
});
