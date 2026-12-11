#!/usr/bin/env node
// Game Review from the command line: the same reviewGame() the app runs, with the Node
// Stockfish 16 engine, plus Maia-3's human-like top move for every position.
//
//   npm run review -- game.pgn [--depth 14] [--elo 1800] [--json out.json]
//
// Columns: ply, move (SAN), classification, eval after the move (white POV),
// Stockfish best move in the position before, Maia's top move at --elo with its
// probability, and how likely the played move was at the mover's rating / at --elo.
// The mover's rating comes from the PGN WhiteElo/BlackElo header (else --elo).
//
// Needs Node >= 23.6 (native TypeScript) — it imports src/** directly.

import './ts-hooks.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as ort from 'onnxruntime-node';
import { createNodeEngine } from './node-engine.mjs';

const { parsePgn, splitPgnGames } = await import('../src/import/index.ts');
const { reviewGame, CLASSIFICATION_META } = await import('../src/analysis/index.ts');
const { MAIA3_MOVE_COUNT, MAIA3_TOKENS_PER_POSITION, decodePrediction, encodeBoard, legalMoves } = await import(
  '../src/maia/encode.ts'
);

function parseArgs(argv) {
  const opts = { depth: 14, elo: 1800, json: null, file: null, maia: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--depth') opts.depth = Number(argv[++i]);
    else if (a === '--elo') opts.elo = Number(argv[++i]);
    else if (a === '--json') opts.json = argv[++i];
    else if (a === '--no-maia') opts.maia = false;
    else if (a === '-h' || a === '--help') opts.help = true;
    else opts.file = a;
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help || !opts.file) {
  console.error('usage: npm run review -- <game.pgn> [--depth 14] [--elo 1800] [--json out.json] [--no-maia]');
  process.exit(opts.help ? 0 : 2);
}
if (!Number.isFinite(opts.depth) || opts.depth < 1) throw new Error('--depth must be a positive number');
if (!Number.isFinite(opts.elo) || opts.elo < 0) throw new Error('--elo must be a number');

const text = readFileSync(opts.file, 'utf8');
const pgns = splitPgnGames(text);
if (pgns.length === 0) throw new Error(`No game found in ${opts.file}`);
if (pgns.length > 1) console.error(`(${pgns.length} games in file; reviewing the first)`);
const game = parsePgn(pgns[0]);
const h = game.headers;
console.log(`${h.white} (${h.whiteElo ?? '?'}) vs ${h.black} (${h.blackElo ?? '?'})  ${h.result}  ${h.date ?? ''}`);
console.log(`${game.moves.length} plies, Stockfish depth ${opts.depth}, Maia coach rating ${opts.elo}\n`);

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

// ---- Maia --------------------------------------------------------------------------------
// For each position before a move: top move at the coach rating, and the played move's
// probability at the mover's own rating and at the coach rating (both vs the real opponent's
// rating, i.e. the same conditioning as the app's Review panel).
let maiaRows = game.moves.map(() => null);
if (opts.maia) {
  const t1 = Date.now();
  const model = fileURLToPath(new URL('../public/maia/maia3_simplified.onnx', import.meta.url));
  const session = await ort.InferenceSession.create(readFileSync(model), { graphOptimizationLevel: 'basic' });
  const predictBatch = async (items) => {
    const out = [];
    for (let s = 0; s < items.length; s += 32) {
      const chunk = items.slice(s, s + 32);
      const n = chunk.length;
      const tokens = new Float32Array(n * MAIA3_TOKENS_PER_POSITION);
      chunk.forEach((it, i) => encodeBoard(it.fen, tokens, i * MAIA3_TOKENS_PER_POSITION));
      const res = await session.run({
        tokens: new ort.Tensor('float32', tokens, [n, 64, 12]),
        elo_self: new ort.Tensor('float32', Float32Array.from(chunk.map((i) => i.eloSelf)), [n]),
        elo_oppo: new ort.Tensor('float32', Float32Array.from(chunk.map((i) => i.eloOppo)), [n]),
      });
      if (res.logits_move.dims[1] !== MAIA3_MOVE_COUNT) throw new Error('unexpected Maia policy size');
      chunk.forEach((it, i) =>
        out.push(decodePrediction(legalMoves(it.fen), res.logits_move.data, res.logits_value.data, i)),
      );
    }
    return out;
  };
  const eloOf = (c) => (c === 'w' ? h.whiteElo : h.blackElo) ?? opts.elo;
  try {
    const opp = (c) => eloOf(c === 'w' ? 'b' : 'w');
    // Same conditioning as the app's "Strong human move": a coach-rated player facing the real opponent.
    const coach = await predictBatch(game.moves.map((m) => ({ fen: m.fenBefore, eloSelf: opts.elo, eloOppo: opp(m.color) })));
    const own = await predictBatch(
      game.moves.map((m) => ({ fen: m.fenBefore, eloSelf: eloOf(m.color), eloOppo: opp(m.color) })),
    );
    const probOf = (pred, uci) => pred.moves.find((x) => x.uci === uci)?.prob ?? 0;
    maiaRows = game.moves.map((m, i) => ({
      top: coach[i].moves[0],
      playedAtCoach: probOf(coach[i], m.uci),
      playedAtOwn: probOf(own[i], m.uci),
      ownElo: eloOf(m.color),
    }));
  } finally {
    await session.release();
  }
  console.error(`Maia ${game.moves.length * 2} predictions (${((Date.now() - t1) / 1000).toFixed(1)} s)\n`);
}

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
const pct = (p) => `${(p * 100).toFixed(0)}%`;
const pad = (s, n) => String(s).padEnd(n);
const padL = (s, n) => String(s).padStart(n);

console.log(
  `${padL('ply', 3)}  ${pad('move', 10)} ${pad('class', 11)} ${padL('eval', 6)}  ${pad('SF best', 8)} ${pad(`Maia(${opts.elo})`, 14)} played: own / ${opts.elo}`,
);
for (let i = 0; i < review.moves.length; i++) {
  const a = review.moves[i];
  const m = a.move;
  const n = Number(m.fenBefore.split(' ')[5]) || Math.ceil(m.ply / 2);
  const num = m.color === 'w' ? `${n}.` : `${n}...`;
  const sym = CLASSIFICATION_META[a.classification].symbol;
  const mr = maiaRows[i];
  const maia = mr ? `${mr.top.san} ${pct(mr.top.prob)}` : '';
  const likely = mr ? `${pct(mr.playedAtOwn)}@${mr.ownElo} / ${pct(mr.playedAtCoach)}` : '';
  console.log(
    `${padL(m.ply, 3)}  ${pad(`${num}${m.san}`, 10)} ${pad(`${a.classification}${sym ? ' ' + sym : ''}`, 11)} ${padL(fmtScore(a.evalAfter), 6)}  ${pad(a.bestMoveSan, 8)} ${pad(maia, 14)} ${likely}`,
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
if (opts.maia) {
  const agree = (color) => {
    const idx = game.moves.map((m, i) => (m.color === color ? i : -1)).filter((i) => i >= 0);
    const same = idx.filter((i) => maiaRows[i].top.uci === game.moves[i].uci).length;
    return `${same}/${idx.length}`;
  };
  console.log(`Played Maia(${opts.elo})'s top move: white ${agree('w')}, black ${agree('b')}`);
}

if (opts.json) {
  const rows = review.moves.map((a, i) => ({
    ply: a.move.ply,
    san: a.move.san,
    classification: a.classification,
    evalAfter: a.evalAfter.lines[0]?.score,
    bestMoveSan: a.bestMoveSan,
    accuracy: a.accuracy,
    maia: maiaRows[i] && {
      topSan: maiaRows[i].top.san,
      topProb: maiaRows[i].top.prob,
      playedProbOwn: maiaRows[i].playedAtOwn,
      playedProbCoach: maiaRows[i].playedAtCoach,
    },
  }));
  writeFileSync(opts.json, JSON.stringify({ headers: h, white: review.white, black: review.black, opening: review.opening, moves: rows }, null, 2));
  console.error(`wrote ${opts.json}`);
}
