// Shared settings access (service worker + options page). Requires url.js to be loaded first.
(function () {
  'use strict';
  var U = globalThis.ChessCoachUrl;

  /** Resolve the configured app base URL (falls back to the default). */
  function getAppUrl() {
    return new Promise(function (resolve) {
      try {
        chrome.storage.sync.get({ appUrl: U.DEFAULT_APP_URL }, function (items) {
          resolve(U.normalizeAppUrl(items && items.appUrl) || U.DEFAULT_APP_URL);
        });
      } catch {
        resolve(U.DEFAULT_APP_URL);
      }
    });
  }

  function setAppUrl(value) {
    return new Promise(function (resolve, reject) {
      chrome.storage.sync.set({ appUrl: value }, function () {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve();
      });
    });
  }

  globalThis.ChessCoachSettings = { getAppUrl: getAppUrl, setAppUrl: setAppUrl };
})();
