#!/usr/bin/env node
// Game Review from the command line: the same reviewGame() the app runs, with the Node
// Stockfish 16 engine.
//
//   npm run review -- game.pgn [--depth 14] [--json out.json]
//
// Columns: ply, move (SAN), classification, eval after the move (white POV),
// and Stockfish's best move in the position before.
//
// Needs Node >= 23.6 (native TypeScript) — it imports src/** directly.

import './ts-hooks.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { createNodeEngine } from './node-engine.mjs';

const { parsePgn, splitPgnGames } = await import('../src/import/index.ts');
const { reviewGame, CLASSIFICATION_META } = await import('../src/analysis/index.ts');

function parseArgs(argv) {
  const opts = { depth: 14, json: null, file: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--depth') opts.depth = Number(argv[++i]);
    else if (a === '--json') opts.json = argv[++i];
    else if (a === '-h' || a === '--help') opts.help = true;
    else opts.file = a;
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help || !opts.file) {
  console.error('usage: npm run review -- <game.pgn> [--depth 14] [--json out.json]');
  process.exit(opts.help ? 0 : 2);
}
if (!Number.isFinite(opts.depth) || opts.depth < 1) throw new Error('--depth must be a positive number');

const text = readFileSync(opts.file, 'utf8');
const pgns = splitPgnGames(text);
if (pgns.length === 0) throw new Error(`No game found in ${opts.file}`);
if (pgns.length > 1) console.error(`(${pgns.length} games in file; reviewing the first)`);
const game = parsePgn(pgns[0]);
const h = game.headers;
console.log(`${h.white} (${h.whiteElo ?? '?'}) vs ${h.black} (${h.blackElo ?? '?'})  ${h.result}  ${h.date ?? ''}`);
console.log(`${game.moves.length} plies, Stockfish depth ${opts.depth}\n`);

// ---- Stockfish review -------------------------------------------------------------------
const engine = await createNodeEngine();
const t0 = Date.now();
let review;
try {
  review = await reviewGame(game, (fen) => engine.analyze(fen, { depth: opts.depth, multipv: 2 }), (done, total) => {
    if (process.stderr.isTTY) process.stderr.write(`\rStockfish ${done}/${total}`);
  });
} finally {
  engine.quit();
}
process.stderr.write(`${process.stderr.isTTY ? '\r' : ''}Stockfish ${game.moves.length + 1} positions (${((Date.now() - t0) / 1000).toFixed(1)} s)\n`);

// ---- Output ------------------------------------------------------------------------------
const fmtScore = (ev) => {
  const s = ev.lines[0]?.score;
  if (!s) return '?';
  if (s.type === 'mate') {
    if (s.value === 0) return h.result === '1/2-1/2' ? '0.00' : '#';
    return s.value > 0 ? `#${s.value}` : `#-${-s.value}`;
  }
  const v = s.value / 100;
  return (v > 0 ? '+' : '') + v.toFixed(2);
};
const pad = (s, n) => String(s).padEnd(n);
const padL = (s, n) => String(s).padStart(n);

console.log(
  `${padL('ply', 3)}  ${pad('move', 10)} ${pad('class', 11)} ${padL('eval', 6)}  SF best`,
);
for (let i = 0; i < review.moves.length; i++) {
  const a = review.moves[i];
  const m = a.move;
  const n = Number(m.fenBefore.split(' ')[5]) || Math.ceil(m.ply / 2);
  const num = m.color === 'w' ? `${n}.` : `${n}...`;
  const sym = CLASSIFICATION_META[a.classification].symbol;
  console.log(
    `${padL(m.ply, 3)}  ${pad(`${num}${m.san}`, 10)} ${pad(`${a.classification}${sym ? ' ' + sym : ''}`, 11)} ${padL(fmtScore(a.evalAfter), 6)}  ${a.bestMoveSan}`,
  );
}

const sumLine = (name, p) => {
  const counts = Object.entries(p.counts)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${k} ${n}`)
    .join(', ');
  return `${pad(name, 20)} accuracy ${p.accuracy.toFixed(1)}  game rating ~${p.estimatedRating}  (${counts})`;
};
console.log('');
if (review.opening) console.log(`Opening: ${review.opening.eco} ${review.opening.name}`);
console.log(sumLine(`White ${h.white}`, review.white));
console.log(sumLine(`Black ${h.black}`, review.black));
if (opts.json) {
  const rows = review.moves.map((a) => ({
    ply: a.move.ply,
    san: a.move.san,
    classification: a.classification,
    evalAfter: a.evalAfter.lines[0]?.score,
    bestMoveSan: a.bestMoveSan,
    accuracy: a.accuracy,
  }));
  writeFileSync(opts.json, JSON.stringify({ headers: h, white: review.white, black: review.black, opening: review.opening, moves: rows }, null, 2));
  console.error(`wrote ${opts.json}`);
}
