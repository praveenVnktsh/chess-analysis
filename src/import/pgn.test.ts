import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { parseClock, parsePgn, splitPgnGames } from './pgn';
import fixture from './__fixtures__/hikaru-live';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const PROMO_CASTLE_PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.11.30"]
[Round "-"]
[White "alice_pawn"]
[Black "BobTheRook"]
[Result "1-0"]
[CurrentPosition "Q4rk1/p1qb1ppp/1n1bpn2/8/3P4/2N1B3/PPPQ1PPP/2KR1BNR w - - 9 11"]
[Timezone "UTC"]
[ECO "B01"]
[ECOUrl "https://www.chess.com/openings/Scandinavian-Defense"]
[UTCDate "2026.11.30"]
[UTCTime "18:02:11"]
[WhiteElo "1234"]
[BlackElo "1198"]
[TimeControl "600+5"]
[Termination "alice_pawn won by resignation"]
[StartTime "18:02:11"]
[EndDate "2026.11.30"]
[EndTime "18:09:40"]
[Link "https://www.chess.com/game/live/123456789012"]

1. e4 {[%clk 0:10:04.2]} 1... d5 {[%clk 0:10:03.9]} 2. exd5 {[%clk 0:10:07.1]} 2... c6 {[%clk 0:10:06]} 3. dxc6 {[%clk 0:10:09.5]} 3... Nf6 {[%clk 0:10:08.3]} 4. cxb7 {[%clk 0:10:12.1]} 4... Nbd7 {[%clk 0:10:01]} 5. bxa8=Q {[%clk 0:10:15.8]} 5... e6 {[%clk 0:09:59.2]} 6. d4 {[%clk 0:10:16.4]} 6... Bd6 {[%clk 0:09:50.7]} 7. Nc3 {[%clk 0:10:18.3]} 7... O-O {[%clk 0:09:49.1]} 8. Be3 {[%clk 0:10:19.9]} 8... Qc7 {[%clk 0:09:40]} 9. Qd2 {[%clk 0:10:21.6]} 9... Nb6 {[%clk 0:09:31.4]} 10. O-O-O {[%clk 0:10:22.4]} 10... Bd7 {[%clk 0:09:20.2]} 1-0
`;

describe('parseClock', () => {
  it('parses h:mm:ss(.d)', () => {
    expect(parseClock('[%clk 0:04:59.9]')).toBe(299.9);
    expect(parseClock(' [%clk 1:00:00] ')).toBe(3600);
    expect(parseClock('[%clk 0:00:03]')).toBe(3);
    expect(parseClock('[%clk 2:13]')).toBe(133);
    expect(parseClock('just a comment')).toBeUndefined();
  });
});

describe('parsePgn', () => {
  it('parses a real chess.com live game with headers and clocks', () => {
    const game = parsePgn(fixture.archiveGame.pgn);
    expect(game.headers.white).toBe('Hikaru');
    expect(game.headers.black).toBe('AaronBazanRomero');
    expect(game.headers.whiteElo).toBe(3490);
    expect(game.headers.blackElo).toBe(2900);
    expect(game.headers.result).toBe('1-0');
    expect(game.headers.date).toBe('2026.12.10');
    expect(game.headers.event).toBe('Live Chess');
    expect(game.headers.timeControl).toBe('180');
    expect(game.headers.termination).toBe('Hikaru won by resignation');
    expect(game.headers.eco).toBe('A28');
    expect(game.headers.ECOUrl).toContain('English-Opening');
    expect(game.headers.link).toContain('chess.com/game/live/');
    expect(game.startFen).toBe(START);
    expect(game.moves).toHaveLength(59);
    expect(game.moves[0]).toMatchObject({ ply: 1, san: 'c4', uci: 'c2c4', color: 'w', fenBefore: START, clock: 180 });
    expect(game.moves[2].clock).toBe(179.1);
    expect(game.moves[9]).toMatchObject({ san: 'O-O', uci: 'e8g8', color: 'b' });
    expect(game.moves[11].san).toBe('Bxc3+');
    expect(game.moves[58]).toMatchObject({ ply: 59, san: 'Rg1', color: 'w', clock: 118.1 });
    // fen chain is consistent
    for (let i = 1; i < game.moves.length; i++) expect(game.moves[i].fenBefore).toBe(game.moves[i - 1].fenAfter);
    expect(game.moves[58].fenAfter.split(' ')[0]).toBe('4Q3/pp4kn/8/2pBn1q1/2P4p/P1P5/7P/6RK');
  });

  it('handles promotion and both castling sides', () => {
    const game = parsePgn(PROMO_CASTLE_PGN);
    const promo = game.moves.find((m) => m.san.startsWith('bxa8'));
    expect(promo).toMatchObject({ san: 'bxa8=Q', uci: 'b7a8q', color: 'w', clock: 615.8 });
    expect(game.moves.find((m) => m.san === 'O-O')?.uci).toBe('e8g8');
    expect(game.moves.find((m) => m.san === 'O-O-O')?.uci).toBe('e1c1');
    expect(game.moves).toHaveLength(20);
    expect(game.headers.timeControl).toBe('600+5');
    expect(game.headers.CurrentPosition).toBe('Q4rk1/p1qb1ppp/1n1bpn2/8/3P4/2N1B3/PPPQ1PPP/2KR1BNR w - - 9 11');
    expect(game.moves[19].fenAfter).toBe(game.headers.CurrentPosition);
  });

  it('handles underpromotion with check', () => {
    const game = parsePgn(`[SetUp "1"]\n[FEN "8/5P1k/8/8/8/8/8/K7 w - - 0 1"]\n\n1. f8=N+ Kg7 *`);
    expect(game.moves[0]).toMatchObject({ san: 'f8=N+', uci: 'f7f8n' });
    expect(game.headers.result).toBe('*');
  });

  it('starts from a SetUp/FEN position, including black to move', () => {
    const pgn = `[Event "Let's Play!"]
[Site "Chess.com"]
[White "a"]
[Black "b"]
[Result "0-1"]
[SetUp "1"]
[FEN "6k1/5ppp/8/8/8/8/P4PPP/3r2K1 b - - 0 40"]

40... Rd2 {[%clk 0:00:59]} 41. a3 {[%clk 0:00:58]} 41... Rd1# {[%clk 0:00:57]} 0-1`;
    const game = parsePgn(pgn);
    expect(game.startFen).toBe('6k1/5ppp/8/8/8/8/P4PPP/3r2K1 b - - 0 40');
    expect(game.moves.map((m) => m.san)).toEqual(['Rd2', 'a3', 'Rd1#']);
    expect(game.moves[0]).toMatchObject({ color: 'b', ply: 1, uci: 'd1d2', clock: 59 });
    expect(new Chess(game.moves[2].fenAfter).isCheckmate()).toBe(true);
  });

  it('ignores variations, NAGs, annotations, other comments and CRLF', () => {
    const pgn = '\r\n  [Event "x"]\r\n[White "W"]\r\n[Black "B"]\r\n[Result "1/2-1/2"]\r\n\r\n'
      + '1. e4! $1 {[%clk 0:05:00]} {a note} 1... e5?! (1... c5 2. Nf3 (2. c3) d6) 2. Nf3 $14 ; line comment\r\n'
      + '2... Nc6 3.Bb5 a6!? 4. Ba4 1/2-1/2  \r\n  ';
    const game = parsePgn(pgn);
    expect(game.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4']);
    expect(game.moves[0].clock).toBe(300);
    expect(game.moves[1].clock).toBeUndefined();
    expect(game.headers.result).toBe('1/2-1/2');
  });

  it('takes the first game when several are pasted', () => {
    const two = `${PROMO_CASTLE_PGN}\n\n${fixture.archiveGame.pgn}`;
    expect(splitPgnGames(two)).toHaveLength(2);
    const game = parsePgn(two);
    expect(game.headers.white).toBe('alice_pawn');
    expect(game.moves).toHaveLength(20);
    expect(game.pgn).not.toContain('Hikaru');
  });

  it('accepts bare movetext without headers', () => {
    const game = parsePgn('1. d4 d5 2. c4 e6');
    expect(game.headers).toMatchObject({ white: 'White', black: 'Black', result: '*' });
    expect(game.moves).toHaveLength(4);
  });

  it('throws friendly errors', () => {
    expect(() => parsePgn('   ')).toThrow(/empty/);
    expect(() => parsePgn('1. e4 e5 2. Ke3 Nc6')).toThrow(/Illegal or unreadable move "Ke3" at 2\. Ke3/);
    expect(() => parsePgn('1. e4 e5 2. Nf3 Qh4 3. Qxh4')).toThrow(/at 3\. Qxh4/);
    expect(() => parsePgn('hello world')).toThrow(/Illegal or unreadable move "hello"/);
    expect(() => parsePgn('[Variant "Chess960"]\n[SetUp "1"]\n[FEN "bnrnqkrb/pppppppp/8/8/8/8/PPPPPPPP/BNRNQKRB w GCgc - 0 1"]\n\n1. b3 *'))
      .toThrow(/Chess960 games are not supported/);
    expect(() => parsePgn('[SetUp "1"]\n[FEN "not a fen"]\n\n1. e4 *')).toThrow(/FEN/);
  });
});
