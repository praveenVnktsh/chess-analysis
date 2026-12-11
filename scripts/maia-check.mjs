#!/usr/bin/env node
// Sanity-check Maia-3 in Node with onnxruntime-node, using the SAME encoder
// the browser worker uses (src/maia/encode.ts, loaded via Node's built-in
// TypeScript type stripping, Node >= 22.18 / 23.6).
//
//   node scripts/maia-check.mjs            # human-readable report
//   node scripts/maia-check.mjs --json out.json   # also dump top-10 per case
//
// Exits non-zero if any invariant fails.

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as ort from 'onnxruntime-node'
import {
  MAIA3_MOVE_COUNT,
  MAIA3_TOKENS_PER_POSITION,
  decodePrediction,
  encodeBoard,
  legalMoves,
} from '../src/maia/encode.ts'

const MODEL = fileURLToPath(new URL('../public/maia/maia3_simplified.onnx', import.meta.url))

export const POSITIONS = {
  start: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  // 1.e4 (black to move)
  afterE4: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
  // 1.e4 e5 2.Nf3 Qg5?? -- white wins the queen with Nxg5
  whiteWinsQueen: 'rnb1kbnr/pppp1ppp/8/4p1q1/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
  // 1.e4 d5 2.Qg4?? -- black wins the queen with Bxg4
  blackWinsQueen: 'rnbqkbnr/ppp1pppp/8/3p4/4P1Q1/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2',
  // Scholar's mate pattern: Qxf7#
  mateInOne: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
  // black pawn on b2 promotes (black to move)
  blackPromotes: '4k3/8/8/8/8/8/1p6/4K3 b - - 0 1',
}

const KEY_MOVES = {
  whiteWinsQueen: 'f3g5',
  blackWinsQueen: 'c8g4',
  mateInOne: 'h5f7',
  blackPromotes: 'b2b1q',
}

let failures = 0
function check(cond, msg) {
  console.log(`  [${cond ? 'ok' : 'FAIL'}] ${msg}`)
  if (!cond) failures++
}

async function main() {
  const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null
  const t0 = performance.now()
  const session = await ort.InferenceSession.create(readFileSync(MODEL), { graphOptimizationLevel: 'basic' })
  console.log(`model loaded in ${(performance.now() - t0).toFixed(0)} ms; inputs=${session.inputNames} outputs=${session.outputNames}`)

  async function predictBatch(items) {
    const tokens = new Float32Array(items.length * MAIA3_TOKENS_PER_POSITION)
    items.forEach((it, i) => encodeBoard(it.fen, tokens, i * MAIA3_TOKENS_PER_POSITION))
    const n = items.length
    const out = await session.run({
      tokens: new ort.Tensor('float32', tokens, [n, 64, 12]),
      elo_self: new ort.Tensor('float32', Float32Array.from(items.map((i) => i.eloSelf)), [n]),
      elo_oppo: new ort.Tensor('float32', Float32Array.from(items.map((i) => i.eloOppo)), [n]),
    })
    if (out.logits_move.dims[1] !== MAIA3_MOVE_COUNT) throw new Error('unexpected policy size')
    return items.map((it, i) => decodePrediction(legalMoves(it.fen), out.logits_move.data, out.logits_value.data, i))
  }
  const predict = async (fen, elo) => (await predictBatch([{ fen, eloSelf: elo, eloOppo: elo }]))[0]
  const fmt = (moves, n = 5) => moves.slice(0, n).map((m) => `${m.san} ${(m.prob * 100).toFixed(1)}%`).join(', ')

  const dump = {}
  const keyMass = []
  for (const [name, fen] of Object.entries(POSITIONS)) {
    console.log(`\n== ${name}  ${fen}`)
    const legalSet = new Set(legalMoves(fen).map((m) => m.uci))
    dump[name] = {}
    for (const elo of [1100, 1500, 1900, 2300]) {
      const t = performance.now()
      const p = await predict(fen, elo)
      const ms = performance.now() - t
      dump[name][elo] = { top: p.moves.slice(0, 10).map((m) => [m.uci, m.prob]), value: p.value }
      const sum = p.moves.reduce((a, m) => a + m.prob, 0)
      console.log(`  elo ${elo}: ${fmt(p.moves)} | value(stm)=${p.value.toFixed(3)} | sum=${sum.toFixed(6)} | ${ms.toFixed(1)} ms`)
      check(Math.abs(sum - 1) < 1e-5, `elo ${elo}: probs sum to 1 over ${p.moves.length} moves`)
      check(p.moves.length === legalSet.size && p.moves.every((m) => legalSet.has(m.uci)), `elo ${elo}: exactly the ${legalSet.size} legal moves`)
    }
    if (KEY_MOVES[name]) {
      const key = KEY_MOVES[name]
      const sweep = []
      for (const elo of [1100, 1300, 1500, 1700, 1900, 2100, 2300, 2500]) {
        const p = await predict(fen, elo)
        sweep.push([elo, p.moves.find((m) => m.uci === key)?.prob ?? 0, p.moves[0].uci])
      }
      console.log(`  P(${key}) by elo: ` + sweep.map(([e, pr]) => `${e}:${(pr * 100).toFixed(1)}%`).join('  '))
      check(sweep.every(([, , top]) => top === key), `${key} is the top move at every elo`)
      keyMass.push([name, sweep[0][1], sweep[4][1]])
    }
  }

  console.log('\n== Elo sensitivity (P of the strong move, 1100 -> 1900)')
  for (const [name, lo, hi] of keyMass) console.log(`  ${name}: ${(lo * 100).toFixed(1)}% -> ${(hi * 100).toFixed(1)}%`)
  const avg = (i) => keyMass.reduce((a, r) => a + r[i], 0) / keyMass.length
  check(avg(2) > avg(1), `mean P(strong move) higher at 1900 (${(avg(2) * 100).toFixed(1)}%) than at 1100 (${(avg(1) * 100).toFixed(1)}%)`)
  const mate = keyMass.find((r) => r[0] === 'mateInOne')
  check(mate[2] - mate[1] > 0.1, 'mate-in-1 found >10pp more often at 1900 than at 1100')

  console.log('\n== batching / determinism')
  const a = await predictBatch([
    { fen: POSITIONS.start, eloSelf: 1100, eloOppo: 1100 },
    { fen: POSITIONS.afterE4, eloSelf: 1900, eloOppo: 1500 },
  ])
  const b0 = await predictBatch([{ fen: POSITIONS.start, eloSelf: 1100, eloOppo: 1100 }])
  const b1 = await predictBatch([{ fen: POSITIONS.afterE4, eloSelf: 1900, eloOppo: 1500 }])
  const maxDiff = (x, y) => Math.max(...x.moves.map((m) => Math.abs(m.prob - y.moves.find((n) => n.uci === m.uci).prob)))
  const d = Math.max(maxDiff(a[0], b0[0]), maxDiff(a[1], b1[0]))
  check(d < 1e-4, `batch of 2 == two singles (max |dp| = ${d.toExponential(2)})`)

  // Start position: the model should prefer different openings by rating.
  const s1100 = await predict(POSITIONS.start, 1100)
  const s1900 = await predict(POSITIONS.start, 1900)
  const top = (p) => p.moves.slice(0, 3).map((m) => m.san)
  console.log(`  start top3 @1100: ${top(s1100)}  @1900: ${top(s1900)}`)
  check(top(s1100).includes('e4') && top(s1900).includes('e4'), 'e4 in start-position top 3 at both ratings')
  const e5 = (await predict(POSITIONS.afterE4, 1500)).moves.slice(0, 4).map((m) => m.san)
  check(['e5', 'c5', 'e6', 'c6', 'd5'].includes(e5[0]), `black reply to 1.e4 is sensible (${e5.join(', ')})`)

  if (jsonOut) {
    writeFileSync(jsonOut, JSON.stringify(dump, null, 1))
    console.log(`\nwrote ${jsonOut}`)
  }
  await session.release()
  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`)
  process.exitCode = failures === 0 ? 0 : 1
}

main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
