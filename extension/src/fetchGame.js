// Chess Coach – Open Review: fetch a chess.com game's full PGN from the extension.
//
// Extension pages with host_permissions are not bound by CORS, so unlike the static web app
// the extension can read www.chess.com's game callback (players + end time) and then find the
// full PGN (with clocks) in the player's public monthly archive on api.chess.com.
// Plain script: everything hangs off globalThis.ChessCoachFetch. Requires url.js.
(function () {
  'use strict';
  var U = globalThis.ChessCoachUrl;

  function monthsAround(endTime) {
    var d = endTime ? new Date(endTime * 1000) : new Date();
    var idx = d.getUTCFullYear() * 12 + d.getUTCMonth();
    return [0, 1, -1].map(function (k) {
      var i = idx + k;
      return [Math.floor(i / 12), (i % 12) + 1];
    });
  }

  async function getJson(fetchImpl, url) {
    var res = await fetchImpl(url, { headers: { Accept: 'application/json' }, credentials: 'omit' });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
    return res.json();
  }

  /**
   * Resolve a chess.com game URL to { pgn?, players: string[], endTime? }.
   * Never throws: on failure returns whatever was learned (possibly nothing), so the caller
   * can still open the app with ?url= and let it try.
   */
  async function resolveGame(gameUrl, fetchImpl) {
    fetchImpl = fetchImpl || globalThis.fetch.bind(globalThis);
    var out = { players: [] };
    var g = U.parseChessComGame(gameUrl);
    if (!g) return out;

    var kinds = g.kind ? [g.kind] : ['live', 'daily'];
    for (var i = 0; i < kinds.length; i++) {
      try {
        var cb = await getJson(fetchImpl, 'https://www.chess.com/callback/' + kinds[i] + '/game/' + g.id);
        var game = (cb && cb.game) || {};
        var h = game.pgnHeaders || {};
        var names = [h.White, h.Black];
        var p = cb && cb.players;
        if (p) names.push(p.top && p.top.username, p.bottom && p.bottom.username);
        out.players = Array.from(new Set(names.filter(function (n) { return typeof n === 'string' && n; })));
        if (game.endTime) out.endTime = game.endTime;
        break;
      } catch (e) {
        /* try the next kind */
      }
    }

    var suffix = '/' + g.id;
    for (var j = 0; j < out.players.length && !out.pgn; j++) {
      var user = out.players[j].toLowerCase();
      var months = monthsAround(out.endTime);
      for (var k = 0; k < months.length; k++) {
        var mm = String(months[k][1]).padStart(2, '0');
        try {
          var arch = await getJson(fetchImpl, 'https://api.chess.com/pub/player/' + encodeURIComponent(user) + '/games/' + months[k][0] + '/' + mm);
          var found = (arch.games || []).find(function (x) {
            return typeof x.url === 'string' && x.url.replace(/[/?#]+$/, '').endsWith(suffix) && x.pgn;
          });
          if (found) {
            out.pgn = found.pgn;
            break;
          }
        } catch (e) {
          /* next month */
        }
      }
    }
    return out;
  }

  globalThis.ChessCoachFetch = { resolveGame: resolveGame, monthsAround: monthsAround };
})();
