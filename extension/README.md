# Chess Coach – Open Review (Chrome extension)

Opens the chess.com game you are looking at in your local Chess Coach game review.

- **Floating button** — on chess.com game pages a small "Review in Chess Coach" button appears in the
  bottom-right corner. Click it to open the review in a new tab. The "−" shrinks it to an icon
  (right-click the icon to expand it again). It follows chess.com's in-page navigation, so it shows
  up and disappears as you move between games and other pages.
- **Toolbar icon** — click the extension icon on a chess.com game tab to review that game; on any
  other page it opens the app's home page.
- **Right-click menu** — right-click a link to a game on chess.com (e.g. in your game archive) →
  "Review this game in Chess Coach". Also available when right-clicking on a game page itself.

Recognised game pages: `/game/live/<id>`, `/game/daily/<id>`, `/game/<id>`,
`/analysis/game/live/<id>`, `/analysis/game/daily/<id>` (incl. `/review`), `/live/game/<id>`,
`/daily/game/<id>` and the old `/live#g=<id>`. They are sent to the app as
`<app URL>/?url=https://www.chess.com/game/live/<id>` (or `/game/daily/<id>`; `/game/<id>` stays as
is and the app works out whether it is live or daily).

## Install

1. Use the deployed app (default), or start it locally with `npm run dev` and set its address in the options.
   The app must be running for the review tab to load.
2. Open `chrome://extensions`, turn on **Developer mode** (top right).
3. Click **Load unpacked** and select this `extension/` folder.
4. Optional: pin the extension to the toolbar.

If the app runs somewhere else, open the extension's **Details → Extension options** and set the
app URL (default `https://praveenvnktsh.github.io/chess-analysis`; use `http://localhost:5175` for a local dev server). It is stored in `chrome.storage.sync`.

After editing files here, press the reload button on the extension's card in `chrome://extensions`
and reload any open chess.com tabs.

## Development

- Tests (URL canonicalisation), from the repository root: `node --test extension`
- Icons: `icons/icon.svg` is the source; regenerate the PNGs with `node extension/scripts/make-icons.mjs`
  (needs `rsvg-convert`, `brew install librsvg`).

Files: `manifest.json` (MV3), `src/url.js` (URL parsing, shared by all parts),
`src/content.js` (floating button), `src/background.js` (toolbar, context menu, opens tabs),
`src/settings.js` + `options.html` + `src/options.js` (app URL setting).
