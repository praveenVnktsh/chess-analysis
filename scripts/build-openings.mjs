#!/usr/bin/env node
// Build src/openings/openings.json from the lichess-org/chess-openings dataset (CC0).
// Usage: node scripts/build-openings.mjs <dir-containing-a..e.tsv>
// Output format: { "<EPD>": ["<ECO>", "<Name>"], ... } where EPD = first 4 FEN fields,
// en-passant normalized to '-' unless a legal en-passant capture exists.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const srcDir = process.argv[2];
if (!srcDir) {
  console.error('usage: node scripts/build-openings.mjs <dir with a.tsv..e.tsv>');
  process.exit(1);
}
const outFile = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'openings', 'openings.json');

function epdOf(chess) {
  const [placement, side, castling, ep] = chess.fen().split(' ');
  let epNorm = '-';
  if (ep !== '-' && chess.moves({ verbose: true }).some((m) => m.to === ep && m.flags.includes('e'))) epNorm = ep;
  return `${placement} ${side} ${castling} ${epNorm}`;
}

const out = {};
let rows = 0, dups = 0;
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const lines = readFileSync(join(srcDir, `${f}.tsv`), 'utf8').split('\n');
  for (const line of lines.slice(1)) {
    if (!line.trim()) continue;
    const [eco, name, pgn] = line.split('\t');
    const chess = new Chess();
    const sans = pgn.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/);
    for (const san of sans) chess.move(san); // throws on bad data
    const epd = epdOf(chess);
    rows++;
    if (out[epd]) { dups++; continue; } // keep first occurrence
    out[epd] = [eco, name];
  }
}
// One entry per line keeps diffs readable while staying compact.
const body = Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n');
writeFileSync(outFile, `{\n${body}\n}\n`);
console.log(`rows=${rows} positions=${Object.keys(out).length} duplicates=${dups} -> ${outFile}`);
