// Node helper: runs the same Stockfish 16 single-threaded WASM build used in the browser,
// in a child process, and returns PositionEval objects identical in shape to src/engine.
//
// Note: the build's own CLI mode (`node stockfish-nnue-16-single.js`) does not work for the
// single-threaded variant (its stdin handler posts to non-existent pthreads), so the child
// process requires the module and feeds commands through `onCustomMessage` instead.
//
// Reuses src/engine/uci.ts and src/engine/terminal.ts directly (needs Node >= 22.18 / 23.6
// for native TypeScript type stripping).
//
// Usage:
//   import { createNodeEngine } from './scripts/node-engine.mjs';
//   const engine = await createNodeEngine();
//   const ev = await engine.analyze(fen, { depth: 12, multipv: 2 });
//   engine.quit();
//
// CLI: node scripts/node-engine.mjs [fen] [depth] [multipv]

import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SearchCollector } from '../src/engine/uci.ts';
import { terminalEval } from '../src/engine/terminal.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_JS = path.resolve(here, '../node_modules/stockfish/src/stockfish-nnue-16-single.js');

const CHILD_SRC = `
const p = process.argv[1];
const wasm = p.replace(/\\.js$/, '.wasm');
const factory = require(p);
let sf = null; const pending = [];
factory()({ locateFile: (f) => (f.indexOf('.wasm') > -1 ? wasm : p) }).then((e) => {
  sf = e;
  e.addMessageListener((line) => process.stdout.write(line + '\\n'));
  for (const c of pending.splice(0)) e.onCustomMessage(c);
});
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  l = l.trim(); if (!l) return;
  if (l === 'quit') process.exit(0);
  sf ? sf.onCustomMessage(l) : pending.push(l);
}).on('close', () => process.exit(0));
`;

export async function createNodeEngine() {
  const child = spawn(process.execPath, ['-e', CHILD_SRC, ENGINE_JS], { stdio: ['pipe', 'pipe', 'inherit'] });
  let handler = null;
  let exited = false;
  const exitWaiters = [];
  child.on('exit', () => {
    exited = true;
    for (const w of exitWaiters.splice(0)) w(new Error('Stockfish process exited'));
  });
  createInterface({ input: child.stdout }).on('line', (line) => handler?.(line));
  const send = (cmd) => child.stdin.write(cmd + '\n');

  const waitFor = (prefix) =>
    new Promise((resolve, reject) => {
      exitWaiters.push(reject);
      handler = (line) => {
        if (line.startsWith(prefix)) {
          handler = null;
          resolve();
        }
      };
    });

  let ready = waitFor('uciok');
  send('uci');
  await ready;
  send('setoption name Hash value 64');
  send('setoption name MultiPV value 2');
  let currentMultipv = 2;
  send('ucinewgame');
  ready = waitFor('readyok');
  send('isready');
  await ready;

  let tail = Promise.resolve();

  function runSearch(fen, depth, multipv) {
    return new Promise((resolve, reject) => {
      if (exited) return reject(new Error('Stockfish process exited'));
      exitWaiters.push(reject);
      const collector = new SearchCollector(fen);
      handler = (line) => {
        if (collector.push(line)) {
          handler = null;
          resolve(collector.result());
        }
      };
      if (multipv !== currentMultipv) {
        send(`setoption name MultiPV value ${multipv}`);
        currentMultipv = multipv;
      }
      send(`position fen ${fen}`);
      send(`go depth ${depth}`);
    });
  }

  return {
    /** Same contract as StockfishEngine.analyze: white-POV PositionEval, serialized. */
    analyze(fen, { depth = 18, multipv = 2 } = {}) {
      const terminal = terminalEval(fen);
      if (terminal) return Promise.resolve(terminal);
      const p = tail.then(() => runSearch(fen, depth, multipv));
      tail = p.catch(() => {});
      return p;
    },
    stop() {
      send('stop');
    },
    quit() {
      if (!exited) {
        send('quit');
        child.stdin.end();
      }
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const fen = process.argv[2] || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const depth = Number(process.argv[3] || 12);
  const multipv = Number(process.argv[4] || 2);
  const engine = await createNodeEngine();
  const t0 = Date.now();
  const ev = await engine.analyze(fen, { depth, multipv });
  console.log(JSON.stringify(ev, null, 2));
  console.error(`(${Date.now() - t0} ms)`);
  engine.quit();
}
