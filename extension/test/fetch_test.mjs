// Run with: node --test extension
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/url.js';
import '../src/fetchGame.js';

const { resolveGame } = globalThis.ChessCoachFetch;
const { buildReviewUrl } = globalThis.ChessCoachUrl;

function fakeFetch(routes) {
  const calls = [];
  const f = async (url) => {
    calls.push(url);
    if (!(url in routes)) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => routes[url] };
  };
  f.calls = calls;
  return f;
}

const ID = '189190879706';
const PGN = '[White "Hikaru"]\n[Black "Opp"]\n\n1. e4 e5 1-0';

test('resolves the full PGN via the callback and the player archive', async () => {
  const f = fakeFetch({
    [`https://www.chess.com/callback/live/game/${ID}`]: { game: { endTime: 1796865655, pgnHeaders: { White: 'Hikaru', Black: 'Opp' } } },
    'https://api.chess.com/pub/player/hikaru/games/2026/12': { games: [{ url: 'https://www.chess.com/game/live/1', pgn: 'x' }, { url: `https://www.chess.com/game/live/${ID}`, pgn: PGN }] },
  });
  const r = await resolveGame(`https://www.chess.com/analysis/game/live/${ID}/review`, f);
  assert.equal(r.pgn, PGN);
  assert.deepEqual(r.players, ['Hikaru', 'Opp']);
  assert.equal(r.endTime, 1796865655);
});

test('returns players without a PGN when the archive has no match, and never throws', async () => {
  const f = fakeFetch({
    [`https://www.chess.com/callback/live/game/${ID}`]: { game: { endTime: 1796865655, pgnHeaders: { White: 'A', Black: 'B' } } },
  });
  const r = await resolveGame(`https://www.chess.com/game/live/${ID}`, f);
  assert.equal(r.pgn, undefined);
  assert.deepEqual(r.players, ['A', 'B']);
  const none = await resolveGame('https://www.chess.com/home', f);
  assert.deepEqual(none, { players: [] });
});

test('deep link carries the PGN, or player hints when there is no PGN', () => {
  const withPgn = new URL(buildReviewUrl('https://x.github.io/app', `https://www.chess.com/game/live/${ID}`, { pgn: PGN, players: ['A'] }));
  assert.equal(withPgn.searchParams.get('pgn'), PGN);
  assert.equal(withPgn.searchParams.get('players'), null);
  const hints = new URL(buildReviewUrl('https://x.github.io/app', `https://www.chess.com/game/live/${ID}`, { players: ['A', 'B'], endTime: 5 }));
  assert.equal(hints.searchParams.get('players'), 'A,B');
  assert.equal(hints.searchParams.get('end'), '5');
});
