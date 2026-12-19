# Chess Coach

A local, chess.com-style **Game Review** for your own games. Load a chess.com game (by URL,
by username, or by pasting a PGN) and Stockfish 16 (WASM, runs in your browser) reviews every
move: accuracy, move classifications (brilliant ... blunder), an eval graph, the **key moments**
where the game turned, and Stockfish's **best line**, which you can step through move by move
on the board.

Everything runs on your machine. The only network calls are to chess.com's public API to fetch
your games (proxied through the Vite dev server).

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

## Command-line review

The same review, printed as a table (needs Node >= 23.6, which runs the TypeScript sources
directly):

```sh
npm run review -- fixtures/sample.pgn --depth 14 [--json out.json]
```

## Chrome extension

`extension/` holds a small Chrome extension that opens the chess.com game you are looking at
straight in this app.

1. Start the app (`npm run dev`).
2. In Chrome go to `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**
   and choose the `extension/` folder.
3. On any chess.com game page, click the extension's toolbar button to open the game in Chess
   Coach. If the app runs on a different address, change it in the extension's options.

## Tests

```sh
npm test               # vitest: analysis, engine, import, openings
npx tsc -p tsconfig.app.json --noEmit
```

## Licenses

- Pieces: lichess "cburnett" set by Colin M.L. Burnett, CC BY-SA 3.0 (`public/pieces/LICENSE.txt`).
- Opening names: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), CC0.
- Engine: [Stockfish](https://stockfishchess.org/) 16 (WASM build from the `stockfish` npm
  package), GPL-3.0.
