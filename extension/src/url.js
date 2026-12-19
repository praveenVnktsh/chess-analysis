// Chess Coach – Open Review: chess.com game URL helpers.
//
// Plain script (no import/export) so the same file works as a classic content script,
// a side-effect import in the module service worker, a <script> on the options page,
// and an `import` in node:test. Everything hangs off globalThis.ChessCoachUrl.
(function () {
  'use strict';

  var DEFAULT_APP_URL = 'https://praveenvnktsh.github.io/chess-analysis';
  var CHESS_HOST = /^(www\.)?chess\.com$/i;

  /**
   * Parse a chess.com game page URL (string or URL) into { id, kind } where kind is
   * 'live' | 'daily' | null (null = id known but not whether it is live or daily).
   * Returns null for anything that is not a chess.com game page.
   *
   * Recognised paths (any query/hash, trailing segments like /review allowed):
   *   /game/live/<id>  /game/daily/<id>  /game/<id>
   *   /analysis/game/live/<id>  /analysis/game/daily/<id>
   *   /live/game/<id>  /daily/game/<id>
   *   /live#g=<id> (legacy live viewer)
   */
  function parseChessComGame(input) {
    var u;
    try {
      u = input instanceof URL ? input : new URL(String(input || '').trim());
    } catch {
      return null;
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!CHESS_HOST.test(u.hostname)) return null;

    var segs = u.pathname.split('/').filter(Boolean).map(function (s) { return s.toLowerCase(); });
    var isId = function (s) { return typeof s === 'string' && /^\d{3,}$/.test(s); };
    var isKind = function (s) { return s === 'live' || s === 'daily'; };
    var i = segs[0] === 'analysis' ? 1 : 0;

    // /game/<kind>/<id> or /game/<id>  (optionally under /analysis)
    if (segs[i] === 'game') {
      if (isKind(segs[i + 1]) && isId(segs[i + 2])) return { id: segs[i + 2], kind: segs[i + 1] };
      if (i === 0 && isId(segs[i + 1])) return { id: segs[i + 1], kind: null };
      return null;
    }
    // /live/game/<id> or /daily/game/<id>  (older layout)
    if (i === 0 && isKind(segs[0]) && segs[1] === 'game' && isId(segs[2])) {
      return { id: segs[2], kind: segs[0] };
    }
    // /live#g=<id>  (legacy live viewer)
    if (i === 0 && segs[0] === 'live' && segs.length === 1) {
      var m = /(?:^#|[#&?])g=(\d{3,})/.exec(u.hash);
      if (m) return { id: m[1], kind: 'live' };
    }
    return null;
  }

  /**
   * Canonical chess.com game URL the Chess Coach app's ?url= deep link accepts:
   *   https://www.chess.com/game/live/<id> | /game/daily/<id>
   * When the kind is unknown (/game/<id>) it stays https://www.chess.com/game/<id>, which the
   * app resolves itself (tries live, then falls back to daily) — forcing "live" would break
   * daily games. Returns null for non-game URLs.
   */
  function canonicalGameUrl(input) {
    var g = parseChessComGame(input);
    if (!g) return null;
    return 'https://www.chess.com/game/' + (g.kind ? g.kind + '/' : '') + g.id;
  }

  /** Normalise a user-entered app base URL; returns null when it is not a usable http(s) URL. */
  function normalizeAppUrl(input) {
    var text = String(input == null ? '' : input).trim();
    if (!text) return null;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = 'http://' + text;
    var u;
    try {
      u = new URL(text);
    } catch {
      return null;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.search = '';
    u.hash = '';
    var s = u.toString();
    return s.endsWith('/') ? s.slice(0, -1) : s;
  }

  /**
   * App URL that opens a review of the given chess.com game (or the app home if gameUrl is null).
   * extra (optional): { pgn, players: string[], endTime } fetched by the extension. A PGN makes the
   * app skip chess.com lookups entirely; players/endTime help it search the public archives.
   */
  function buildReviewUrl(appUrl, gameUrl, extra) {
    var base = normalizeAppUrl(appUrl) || DEFAULT_APP_URL;
    var u = new URL(base + '/');
    var canon = gameUrl ? canonicalGameUrl(gameUrl) : null;
    if (canon) {
      u.searchParams.set('url', canon);
      if (extra && extra.pgn) u.searchParams.set('pgn', extra.pgn);
      else {
        if (extra && extra.players && extra.players.length) u.searchParams.set('players', extra.players.join(','));
        if (extra && extra.endTime) u.searchParams.set('end', String(extra.endTime));
      }
    }
    return u.toString();
  }

  globalThis.ChessCoachUrl = {
    DEFAULT_APP_URL: DEFAULT_APP_URL,
    parseChessComGame: parseChessComGame,
    canonicalGameUrl: canonicalGameUrl,
    normalizeAppUrl: normalizeAppUrl,
    buildReviewUrl: buildReviewUrl,
  };
})();
