// Live smoke test against chess.com. Skipped unless LIVE=1 (unit tests never hit the network).
// Run: start `npx vite --port 5199`, then `LIVE=1 LIVE_ORIGIN=http://localhost:5199 npx vitest run src/import/live.test.ts`
import { describe, expect, it } from 'vitest';
import { buildPgnFromCallback, fetchGameByUrl, fetchRecentGames, parsePgn } from './index';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const live = env.LIVE === '1';
const origin = env.LIVE_ORIGIN ?? 'http://localhost:5173';

describe.skipIf(!live)('chess.com live smoke', () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
    realFetch(typeof input === 'string' && input.startsWith('/') ? origin + input : input, init)) as typeof fetch;

  it('fetches recent games and parses them', { timeout: 60000 }, async () => {
    const games = await fetchRecentGames('Hikaru', 1);
    expect(games.length).toBeGreaterThan(0);
    expect(games[0].endTime).toBeGreaterThanOrEqual(games[games.length - 1].endTime);
    for (const g of games.slice(0, 20)) {
      const parsed = parsePgn(g.pgn);
      expect(parsed.moves.length).toBeGreaterThan(0);
    }
    const g = games[0];
    const byUrl = await fetchGameByUrl(g.url);
    expect(byUrl.url).toBe(g.url);
    expect(byUrl.pgn).toBe(g.pgn);
  });

  it('loads a game by analysis-style url', { timeout: 60000 }, async () => {
    const games = await fetchRecentGames('erik', 2);
    const daily = games.find((g) => g.timeClass === 'daily');
    if (!daily) return;
    const id = daily.url.split('/').pop();
    const got = await fetchGameByUrl(`https://www.chess.com/analysis/game/daily/${id}/review?tab=review`);
    expect(got.pgn).toBe(daily.pgn);
    expect(parsePgn(got.pgn).moves.length).toBeGreaterThan(0);
  });

  it('callback TCN reconstruction matches archive PGNs (incl. promotions)', { timeout: 120000 }, async () => {
    const games = await fetchRecentGames('hikaru', 1);
    const withPromo = games.filter((g) => /=[QRBN]/.test(g.pgn)).slice(0, 4);
    const sample = [...withPromo, ...games.slice(0, 4)];
    for (const g of sample) {
      const id = g.url.split('/').pop();
      const kind = g.url.includes('/daily/') ? 'daily' : 'live';
      const cb = await (await fetch(`/chesscom-www/callback/${kind}/game/${id}`)).json();
      const rebuilt = parsePgn(buildPgnFromCallback(cb, g.url));
      const orig = parsePgn(g.pgn);
      expect(rebuilt.moves.map((m) => m.uci)).toEqual(orig.moves.map((m) => m.uci));
      expect(rebuilt.moves.map((m) => m.clock)).toEqual(orig.moves.map((m) => m.clock));
    }
    expect(withPromo.length).toBeGreaterThan(0);
  });
});
