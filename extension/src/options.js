(function () {
  'use strict';
  var U = globalThis.ChessCoachUrl;
  var S = globalThis.ChessCoachSettings;
  var input = document.getElementById('appUrl');
  var status = document.getElementById('status');

  function show(text, kind) {
    status.textContent = text;
    status.className = kind || '';
  }

  S.getAppUrl().then(function (v) { input.value = v; });

  function save(value) {
    var norm = U.normalizeAppUrl(value);
    if (!norm) {
      show('Enter an http:// or https:// address, e.g. https://praveenvnktsh.github.io/chess-analysis or http://localhost:5175', 'err');
      return;
    }
    S.setAppUrl(norm).then(
      function () { input.value = norm; show('Saved.', 'ok'); },
      function (e) { show('Could not save: ' + e.message, 'err'); },
    );
  }

  document.getElementById('form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    save(input.value);
  });
  document.getElementById('reset').addEventListener('click', function () {
    save(U.DEFAULT_APP_URL);
  });
})();
