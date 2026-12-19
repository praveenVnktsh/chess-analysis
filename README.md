# Chess Coach

A local, chess.com-style **Game Review** for your own games. Load a chess.com game (by URL,
by username, or by pasting a PGN) and Stockfish 16 (WASM, runs in your browser) reviews every
move: accuracy, move classifications (brilliant ... blunder), an eval graph, the **key moments**
where the game turned, and Stockfish's **best line**, which you can step through move by move
on the board.

It is a static site: everything (engine, analysis, openings) runs in your browser. The only
network calls are to chess.com's public API to fetch your games. Live at
<https://praveenvnktsh.github.io/chess-analysis/> once deployed (see below).

## Run it

```sh
npm install
npm run dev        # http://localhost:5173 (or the next free port)
```

Open a game directly with a deep link:

- `http://localhost:5173/?url=https://www.chess.com/game/live/123456789`
- `http://localhost:5173/?pgn=<url-encoded PGN>`

Set your chess.com username in **Settings** (gear, bottom of the sidebar) so your games open
with your side at the bottom and your own key moments are highlighted.

Opening a game **link** on the static site works by searching chess.com's public archives of the
players (`&players=a,b` in the deep link) and your saved username, because www.chess.com's game
endpoint can't be called from a web page. The dev server proxies that endpoint, so any link works
locally. The Chrome extension fetches the full PGN itself, so it works everywhere.

## Deploy (GitHub Pages)

`.github/workflows/deploy.yml` tests, builds (with `BASE_PATH=/<repo>/`) and publishes `dist/` on
every push to `main`. In the repo's **Settings → Pages**, set **Source** to **GitHub Actions**.

## Command-line review

The same review, printed as a table (needs Node >= 23.6, which runs the TypeScript sources
directly):

```sh
npm run review -- fixtures/sample.pgn --depth 14 [--json out.json]
```

## Chrome extension

`extension/` holds a small Chrome extension that opens the chess.com game you are looking at
straight in this app.

1. By default it opens the GitHub Pages site; to use a local dev server instead, set the app
   address (e.g. `http://localhost:5175`) in the extension's options.
2. In Chrome go to `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**
   and choose the `extension/` folder.
3. On any chess.com game page, click the extension's toolbar button to open the game in Chess
   Coach (or use the floating "Review in Chess Coach" button, or right-click a game link). The
   extension fetches the game's PGN from chess.com and hands it to the app.

## Tests

```sh
npm test               # vitest: analysis, engine, import, openings
npm run test:extension # node:test: extension URL + PGN fetching
npx tsc -p tsconfig.app.json --noEmit
```

## Licenses

- Pieces: lichess "cburnett" set by Colin M.L. Burnett, CC BY-SA 3.0 (`public/pieces/LICENSE.txt`).
- Opening names: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), CC0.
- Engine: [Stockfish](https://stockfishchess.org/) 16 (WASM build from the `stockfish` npm
  package), GPL-3.0.
