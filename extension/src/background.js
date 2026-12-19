// Service worker: toolbar button, context menu, and "open review" requests from the content script.
import './url.js';
import './settings.js';
import './fetchGame.js';

const U = globalThis.ChessCoachUrl;
const S = globalThis.ChessCoachSettings;
const F = globalThis.ChessCoachFetch;

function withTimeout(p, ms, fallback) {
  return Promise.race([p, new Promise((r) => setTimeout(() => r(fallback), ms))]);
}

const MENU_LINK = 'chess-coach-review-link';
const MENU_PAGE = 'chess-coach-review-page';

// Game-link patterns for the context menu (match patterns cannot express "numeric id",
// so they are broad; openReview() falls back to the app home for anything that does not parse).
const CHESS_HOSTS = ['https://www.chess.com', 'https://chess.com'];
const GAME_PATHS = ['/game/*', '/analysis/game/live/*', '/analysis/game/daily/*', '/live/game/*', '/daily/game/*'];
const GAME_PATTERNS = CHESS_HOSTS.flatMap((h) => GAME_PATHS.map((p) => h + p));
const CHESS_PAGES = CHESS_HOSTS.map((h) => h + '/*');

/** Open the app for a chess.com game URL (or the app home when the URL is not a game). */
async function openReview(gameUrl, openerTab) {
  const appUrl = await S.getAppUrl();
  // Fetch the full PGN here (extensions aren't bound by CORS) so the app needs no server.
  const extra = U.parseChessComGame(gameUrl) ? await withTimeout(F.resolveGame(gameUrl), 8000, null) : null;
  const url = U.buildReviewUrl(appUrl, gameUrl, extra);
  const props = { url };
  if (openerTab && typeof openerTab.id === 'number' && openerTab.id >= 0) {
    props.openerTabId = openerTab.id;
    if (typeof openerTab.index === 'number') props.index = openerTab.index + 1;
    if (typeof openerTab.windowId === 'number') props.windowId = openerTab.windowId;
  }
  try {
    await chrome.tabs.create(props);
  } catch {
    await chrome.tabs.create({ url }); // e.g. opener tab already closed
  }
  return url;
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_LINK,
      title: 'Review this game in Chess Coach',
      contexts: ['link'],
      documentUrlPatterns: CHESS_PAGES,
      targetUrlPatterns: GAME_PATTERNS,
    });
    chrome.contextMenus.create({
      id: MENU_PAGE,
      title: 'Review this game in Chess Coach',
      contexts: ['page'],
      documentUrlPatterns: GAME_PATTERNS,
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_LINK) openReview(info.linkUrl, tab);
  else if (info.menuItemId === MENU_PAGE) openReview(info.pageUrl || (tab && tab.url), tab);
});

// Toolbar icon: the current tab's game if it is one, otherwise the app home.
// activeTab grants access to tab.url on click.
chrome.action.onClicked.addListener((tab) => {
  openReview(tab && tab.url ? tab.url : null, tab);
});

// Floating button in the content script.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'chess-coach:open-review') return false;
  const gameUrl = typeof msg.url === 'string' ? msg.url : sender.tab && sender.tab.url;
  openReview(gameUrl, sender.tab).then(
    (url) => sendResponse({ ok: true, url }),
    (e) => sendResponse({ ok: false, error: String(e && e.message ? e.message : e) }),
  );
  return true; // async response
});
