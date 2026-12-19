// Content script on chess.com: shows a floating "Review in Chess Coach" button on game pages.
// chess.com is a single-page app, so the current URL is re-checked on history events, DOM
// mutations (throttled) and a slow poll; the button is added/removed as the URL changes.
(function () {
  'use strict';
  if (globalThis.__chessCoachContentLoaded) return;
  globalThis.__chessCoachContentLoaded = true;

  var U = globalThis.ChessCoachUrl;
  var HOST_ID = 'chess-coach-review-host';
  var MINI_KEY = 'chessCoachButtonMini';
  var appUrl = U.DEFAULT_APP_URL;
  var host = null;
  var lastHref = null;

  try {
    chrome.storage.sync.get({ appUrl: U.DEFAULT_APP_URL }, function (items) {
      appUrl = U.normalizeAppUrl(items && items.appUrl) || U.DEFAULT_APP_URL;
    });
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area === 'sync' && changes.appUrl) appUrl = U.normalizeAppUrl(changes.appUrl.newValue) || U.DEFAULT_APP_URL;
    });
  } catch { /* extension context gone; defaults are fine */ }

  var ICON_SVG =
    '<svg viewBox="12 8 80 104" width="15" height="18" aria-hidden="true">' +
    '<path fill="currentColor" d="M26 108H86V100C86 96 83 93 80 92C88 77 90 60 83 46C78 35 69 28 58 25L55 13L48 24C42 25 36 29 32 35L17 57C15 61 17 65 21 66L28 67C31 67 34 65 36 63C40 59 45 58 50 58C48 67 40 75 37 83C36 86 34 89 33 91C29 92 26 96 26 100Z"/>' +
    '</svg>';

  var CSS = [
    ':host{all:initial}',
    '.wrap{position:fixed;right:16px;bottom:16px;z-index:2147483646;display:flex;align-items:center;',
    'font:600 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;filter:drop-shadow(0 4px 10px rgba(0,0,0,.35))}',
    'button{all:unset;cursor:pointer;box-sizing:border-box}',
    '.go{display:flex;align-items:center;gap:8px;height:36px;padding:0 14px 0 10px;border-radius:18px 0 0 18px;',
    'background:#24283b;color:#f3f4f8;border:1px solid #3b4261;border-right:none;transition:background .15s}',
    '.go:hover{background:#2f3550}.go:focus-visible,.x:focus-visible{outline:2px solid #f5b942;outline-offset:2px}',
    '.go .ic{display:grid;place-items:center;width:24px;height:24px;border-radius:50%;background:#f5b942;color:#24283b}',
    '.x{display:grid;place-items:center;width:26px;height:36px;border-radius:0 18px 18px 0;background:#24283b;',
    'color:#9aa0b8;border:1px solid #3b4261;border-left:1px solid #353a55;font-size:15px}',
    '.x:hover{color:#f3f4f8;background:#2f3550}',
    '.mini .go{padding:0 6px;border-radius:18px;border-right:1px solid #3b4261}',
    '.mini .label,.mini .x{display:none}',
  ].join('');

  function isMini() {
    try { return localStorage.getItem(MINI_KEY) === '1'; } catch { return false; }
  }
  function setMini(v) {
    try { if (v) localStorage.setItem(MINI_KEY, '1'); else localStorage.removeItem(MINI_KEY); } catch { /* ignore */ }
  }

  function openReview() {
    var gameUrl = location.href;
    var fallback = function () { window.open(U.buildReviewUrl(appUrl, gameUrl), '_blank', 'noopener'); };
    try {
      chrome.runtime.sendMessage({ type: 'chess-coach:open-review', url: gameUrl }, function (res) {
        if (chrome.runtime.lastError || !res || !res.ok) fallback();
      });
    } catch {
      fallback(); // extension was reloaded/updated: this script's context is gone
    }
  }

  function mount() {
    if (host && host.isConnected) return;
    host = document.getElementById(HOST_ID) || document.createElement('div');
    host.id = HOST_ID;
    if (!host.shadowRoot) {
      var root = host.attachShadow({ mode: 'open' });
      root.innerHTML =
        '<style>' + CSS + '</style>' +
        '<div class="wrap" part="wrap">' +
        '<button class="go" type="button" title="Open this game in Chess Coach (Game Review)">' +
        '<span class="ic">' + ICON_SVG + '</span><span class="label">Review in Chess Coach</span></button>' +
        '<button class="x" type="button" title="Make this button smaller" aria-label="Make this button smaller">&#x2212;</button>' +
        '</div>';
      var wrap = root.querySelector('.wrap');
      if (isMini()) wrap.classList.add('mini');
      root.querySelector('.go').addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        openReview();
      });
      root.querySelector('.go').addEventListener('contextmenu', function (ev) {
        // Right-click the mini button to expand it again.
        if (!wrap.classList.contains('mini')) return;
        ev.preventDefault();
        wrap.classList.remove('mini');
        setMini(false);
      });
      root.querySelector('.x').addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        wrap.classList.add('mini');
        setMini(true);
      });
    }
    (document.body || document.documentElement).appendChild(host);
  }

  function unmount() {
    if (host && host.isConnected) host.remove();
  }

  function check() {
    var href = location.href;
    var onGame = !!U.canonicalGameUrl(href);
    // Re-mount if chess.com re-rendered <body> and dropped our node.
    if (href === lastHref && (!onGame || (host && host.isConnected))) return;
    lastHref = href;
    if (onGame) mount();
    else unmount();
  }

  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    setTimeout(function () { pending = false; check(); }, 150);
  }

  window.addEventListener('popstate', schedule);
  window.addEventListener('hashchange', schedule);
  // Content scripts cannot see the page's history.pushState calls (isolated world), so watch
  // the DOM (chess.com re-renders on navigation) and poll as a backstop.
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  setInterval(check, 1000);
  check();

  // Exposed for tests/debugging in the isolated world.
  globalThis.__chessCoachCheck = check;
})();
