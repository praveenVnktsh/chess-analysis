// Run with: node --test extension
// (Named *_test.mjs so the app's vitest run does not pick it up.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/url.js';

const { parseChessComGame, canonicalGameUrl, normalizeAppUrl, buildReviewUrl, DEFAULT_APP_URL } = globalThis.ChessCoachUrl;

test('canonicalizes every chess.com game page layout', () => {
  const cases = [
    ['https://www.chess.com/game/live/189190879706', 'https://www.chess.com/game/live/189190879706'],
    ['https://www.chess.com/game/daily/1077775058', 'https://www.chess.com/game/daily/1077775058'],
    ['https://www.chess.com/game/live/189190879706?username=hikaru&move=3', 'https://www.chess.com/game/live/189190879706'],
    ['https://www.chess.com/game/live/189190879706#move=12', 'https://www.chess.com/game/live/189190879706'],
    ['https://www.chess.com/analysis/game/live/189190879706/review?tab=review', 'https://www.chess.com/game/live/189190879706'],
    ['https://www.chess.com/analysis/game/daily/1077775058?tab=analysis', 'https://www.chess.com/game/daily/1077775058'],
    ['https://www.chess.com/analysis/game/live/189190879706', 'https://www.chess.com/game/live/189190879706'],
    ['https://www.chess.com/live/game/189190879706', 'https://www.chess.com/game/live/189190879706'],
    ['https://www.chess.com/daily/game/1077775058', 'https://www.chess.com/game/daily/1077775058'],
    ['https://chess.com/game/live/189190879706', 'https://www.chess.com/game/live/189190879706'],
    ['http://www.chess.com/Game/Live/189190879706/', 'https://www.chess.com/game/live/189190879706'],
    ['https://www.chess.com/live#g=189190879706', 'https://www.chess.com/game/live/189190879706'],
    // Kind unknown: keep the ambiguous form, the app tries live then daily.
    ['https://www.chess.com/game/189190879706', 'https://www.chess.com/game/189190879706'],
  ];
  for (const [input, want] of cases) {
    assert.equal(canonicalGameUrl(input), want, input);
    assert.equal(canonicalGameUrl(new URL(input)), want, `URL object: ${input}`);
  }
});

test('parse reports id and kind', () => {
  assert.deepEqual(parseChessComGame('https://www.chess.com/game/daily/1077775058'), { id: '1077775058', kind: 'daily' });
  assert.deepEqual(parseChessComGame('https://www.chess.com/game/42424242'), { id: '42424242', kind: null });
});

test('rejects non-game pages and other hosts', () => {
  const bad = [
    '',
    null,
    'not a url',
    'https://www.chess.com/',
    'https://www.chess.com/home',
    'https://www.chess.com/play/online',
    'https://www.chess.com/member/hikaru',
    'https://www.chess.com/games/archive/hikaru',
    'https://www.chess.com/analysis',
    'https://www.chess.com/analysis/game/pgn/abc123',
    'https://www.chess.com/analysis/game/189190879706', // no kind under /analysis is not a chess.com layout
    'https://www.chess.com/game/live/', // no id
    'https://www.chess.com/game/live/abc',
    'https://www.chess.com/live',
    'https://www.chess.com/news/view/game-123456',
    'https://www.chess.com.evil.example/game/live/189190879706',
    'https://evilchess.com/game/live/189190879706',
    'https://lichess.org/abcdefgh',
    'javascript:alert(1)',
    'ftp://www.chess.com/game/live/189190879706',
  ];
  for (const input of bad) assert.equal(canonicalGameUrl(input), null, String(input));
});

test('normalizes the configured app URL', () => {
  assert.equal(normalizeAppUrl('http://localhost:5175'), 'http://localhost:5175');
  assert.equal(normalizeAppUrl(' http://localhost:5175/ '), 'http://localhost:5175');
  assert.equal(normalizeAppUrl('localhost:5175'), 'http://localhost:5175');
  assert.equal(normalizeAppUrl('https://coach.example.com/app/?x=1#h'), 'https://coach.example.com/app');
  assert.equal(normalizeAppUrl(''), null);
  assert.equal(normalizeAppUrl('javascript:alert(1)'), null);
  assert.equal(normalizeAppUrl('file:///etc/passwd'), null);
});

test('builds the review deep link', () => {
  assert.equal(
    buildReviewUrl('http://localhost:5175', 'https://www.chess.com/analysis/game/live/189190879706/review?tab=review'),
    'http://localhost:5175/?url=https%3A%2F%2Fwww.chess.com%2Fgame%2Flive%2F189190879706',
  );
  assert.equal(
    buildReviewUrl('https://coach.example.com/app/', 'https://www.chess.com/game/daily/1077775058'),
    'https://coach.example.com/app/?url=https%3A%2F%2Fwww.chess.com%2Fgame%2Fdaily%2F1077775058',
  );
  // Not a game page, or no game: app home.
  assert.equal(buildReviewUrl('http://localhost:5175', 'https://www.chess.com/home'), 'http://localhost:5175/');
  assert.equal(buildReviewUrl('http://localhost:5175', null), 'http://localhost:5175/');
  // Broken setting falls back to the default.
  assert.equal(buildReviewUrl('', null), `${DEFAULT_APP_URL}/`);
  // The app reads the param back with URLSearchParams.
  const link = new URL(buildReviewUrl(undefined, 'https://www.chess.com/game/live/189190879706?username=a&b=c'));
  assert.equal(link.searchParams.get('url'), 'https://www.chess.com/game/live/189190879706');
});
