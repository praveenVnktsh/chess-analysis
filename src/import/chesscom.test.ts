import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildPgnFromCallback,
  fetchGameByUrl,
  setWwwProxyAvailable,
  fetchRecentGames,
  parseGameUrl,
  type CallbackResponse,
} from './chesscom';
import { decodeTcn } from './tcn';
import { parsePgn } from './pgn';
import fixture from './__fixtures__/hikaru-live';

const cb = fixture.callback as CallbackResponse;
const archiveGame = fixture.archiveGame;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Install a fetch mock routing by URL; unknown URLs return 404. */
function mockFetch(routes: Record<string, unknown>) {
  const calls: string[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url in routes) {
      const v = routes[url];
      if (v instanceof Response) return v;
      return jsonResponse(v);
    }
    return jsonResponse({ message: 'not found' }, 404);
  });
  vi.stubGlobal('fetch', fn);
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('parseGameUrl', () => {
  it.each([
    ['https://www.chess.com/game/live/189190879706', '189190879706', 'live', true],
    ['https://www.chess.com/game/daily/1077775058', '1077775058', 'daily', true],
    ['https://www.chess.com/game/live/189190879706?username=hikaru', '189190879706', 'live', true],
    ['https://www.chess.com/analysis/game/live/189190879706/review?tab=review', '189190879706', 'live', true],
    ['https://www.chess.com/analysis/game/daily/1077775058?tab=analysis', '1077775058', 'daily', true],
    ['https://www.chess.com/live/game/189190879706', '189190879706', 'live', true],
    ['https://www.chess.com/daily/game/1077775058', '1077775058', 'daily', true],
    ['chess.com/game/live/189190879706#move=12', '189190879706', 'live', true],
    ['https://chess.com/game/189190879706', '189190879706', 'live', false],
    ['189190879706', '189190879706', 'live', false],
  ])('%s', (url, id, kind, kindKnown) => {
    expect(parseGameUrl(url)).toEqual({ id, kind, kindKnown });
  });

  it('rejects non chess.com / id-less links', () => {
    expect(() => parseGameUrl('https://lichess.org/abcdef12')).toThrow(/not a chess\.com game link/);
    expect(() => parseGameUrl('https://www.chess.com/member/hikaru')).toThrow(/Could not find a game id/);
    expect(() => parseGameUrl('')).toThrow(/Could not find a game id/);
  });
});

describe('decodeTcn', () => {
  it('decodes normal moves, castling and promotions', () => {
    expect(decodeTcn('mC0K')).toEqual([{ from: 'e2', to: 'e4' }, { from: 'e7', to: 'e5' }]);
    expect(decodeTcn('0~')).toEqual([{ from: 'e7', to: 'e8', promotion: 'q' }]);
    expect(decodeTcn('m^')).toEqual([{ from: 'e2', to: 'e1', promotion: 'n' }]);
    expect(decodeTcn('0}')).toEqual([{ from: 'e7', to: 'f8', promotion: 'q' }]);
  });
});

describe('buildPgnFromCallback', () => {
  it('reconstructs the same game (moves + clocks) as the archive PGN', () => {
    const pgn = buildPgnFromCallback(cb, 'https://www.chess.com/game/live/189190879706');
    const fromCb = parsePgn(pgn);
    const fromArchive = parsePgn(archiveGame.pgn);
    expect(fromCb.moves.map((m) => m.san)).toEqual(fromArchive.moves.map((m) => m.san));
    expect(fromCb.moves.map((m) => m.clock)).toEqual(fromArchive.moves.map((m) => m.clock));
    expect(fromCb.headers).toMatchObject({
      white: 'Hikaru', black: 'AaronBazanRomero', whiteElo: 3490, blackElo: 2900, result: '1-0',
      link: 'https://www.chess.com/game/live/189190879706', eco: 'A28',
    });
    expect(fromCb.headers.FEN).toBeUndefined();
  });
});

describe('fetchRecentGames', () => {
  it('lowercases the username, fetches the last N archives and sorts newest first', async () => {
    const base = 'https://api.chess.com/pub/player/hikaru/games';
    const older = { ...archiveGame, url: 'https://www.chess.com/game/live/1', end_time: 100 };
    const variant = { ...archiveGame, url: 'https://www.chess.com/game/live/2', end_time: 300, rules: 'chess960' };
    const calls = mockFetch({
      [`${base}/archives`]: { archives: [`${base}/2026/10`, `${base}/2026/11`, `${base}/2026/12`] },
      [`${base}/2026/11`]: { games: [older] },
      [`${base}/2026/12`]: { games: [variant, archiveGame] },
    });
    const games = await fetchRecentGames('  Hikaru ');
    expect(calls).not.toContain(`${base}/2026/10`);
    expect(games.map((g) => g.url)).toEqual([archiveGame.url, older.url]);
    expect(games[0]).toEqual({
      url: archiveGame.url,
      pgn: archiveGame.pgn,
      timeClass: 'blitz',
      timeControl: '180',
      endTime: archiveGame.end_time,
      rated: true,
      white: { username: 'Hikaru', rating: 3490, result: 'win' },
      black: { username: 'AaronBazanRomero', rating: 2900, result: 'resigned' },
    });
  });

  it('gives friendly errors', async () => {
    mockFetch({});
    await expect(fetchRecentGames('nobody_here_123')).rejects.toThrow(/No chess.com player named "nobody_here_123"/);
    await expect(fetchRecentGames('')).rejects.toThrow(/enter a chess.com username/);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(fetchRecentGames('hikaru')).rejects.toThrow(/Could not reach chess.com/);
  });
});

describe('fetchGameByUrl', () => {
  const id = '189190879706';
  const cbUrl = `/chesscom-www/callback/live/game/${id}`;
  // endTime 1796865655 = 2026-12-10 UTC
  const arch = (u: string, m: string) => `https://api.chess.com/pub/player/${u}/games/2026/${m}`;

  it('finds the full PGN in the player archive', async () => {
    const calls = mockFetch({
      [cbUrl]: cb,
      [arch('hikaru', '12')]: { games: [{ ...archiveGame, url: 'https://www.chess.com/game/live/1' }, archiveGame] },
    });
    const game = await fetchGameByUrl(`https://www.chess.com/analysis/game/live/${id}/review`);
    expect(calls[0]).toBe(cbUrl);
    expect(game.url).toBe(archiveGame.url);
    expect(game.pgn).toBe(archiveGame.pgn);
    expect(game.white.username).toBe('Hikaru');
  });

  it('checks adjacent months and falls back to the daily callback for ambiguous urls', async () => {
    const dailyCb = { ...cb, game: { ...cb.game, endTime: Date.UTC(2026, 11, 31, 23, 59) / 1000 } };
    const daily = { ...archiveGame, url: `https://www.chess.com/game/daily/${id}` };
    const calls = mockFetch({
      [`/chesscom-www/callback/daily/game/${id}`]: dailyCb,
      'https://api.chess.com/pub/player/hikaru/games/2027/01': { games: [daily] },
    });
    const game = await fetchGameByUrl(`https://www.chess.com/game/${id}`);
    expect(calls).toContain(cbUrl);
    expect(game.url).toBe(daily.url);
  });

  it('reconstructs the PGN from the callback when the archive lookup fails', async () => {
    mockFetch({ [cbUrl]: cb });
    const game = await fetchGameByUrl(`https://www.chess.com/game/live/${id}`);
    expect(game.url).toBe(`https://www.chess.com/game/live/${id}`);
    expect(game.timeClass).toBe('blitz');
    expect(game.white).toEqual({ username: 'Hikaru', rating: 3490, result: 'win' });
    expect(game.black).toEqual({ username: 'AaronBazanRomero', rating: 2900, result: 'resigned' });
    expect(parsePgn(game.pgn).moves).toHaveLength(59);
  });

  it('gives a friendly error when the game does not exist', async () => {
    mockFetch({});
    await expect(fetchGameByUrl('https://www.chess.com/game/live/42424242')).rejects.toThrow(/not found.*paste it instead/);
  });
});

describe('fetchGameByUrl without the dev proxy (static build)', () => {
  const id = '189190879706';
  const arch = (u: string, m: string) => `https://api.chess.com/pub/player/${u}/games/2026/${m}`;
  afterEach(() => {
    setWwwProxyAvailable(undefined);
    globalThis.localStorage?.removeItem?.('game-review:username');
  });

  it('searches the hinted players\' archives and never calls www.chess.com', async () => {
    setWwwProxyAvailable(false);
    const calls = mockFetch({
      [arch('hikaru', '12')]: { games: [archiveGame] },
    });
    const game = await fetchGameByUrl(`https://www.chess.com/game/live/${id}`, { players: ['Hikaru'], endTime: 1796865655 });
    expect(game.pgn).toBe(archiveGame.pgn);
    expect(calls.every((c: string) => !c.includes('chesscom-www'))).toBe(true);
  });

  it('explains what to do when there is no username to search', async () => {
    setWwwProxyAvailable(false);
    mockFetch({});
    await expect(fetchGameByUrl(`https://www.chess.com/game/live/${id}`)).rejects.toThrow(/set your chess.com username/);
  });
});
