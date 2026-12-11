// Pure Maia-3 encoder/decoder (no ONNX, no DOM): runs in the worker, in vitest
// and in Node (scripts/maia-check.mjs imports this file directly).
//
// Ported from CSSLab/maia-platform-frontend (src/lib/engine/tensor.ts:
// boardToMaia3Tokens / computeMaia3Inputs, src/lib/engine/maia.ts:
// processOutputsMaia3) and cross-checked against CSSLab/maia3
// (maia3/dataset.py tokenize_board / get_legal_moves_mask).
//
// Model: maia3_simplified.onnx
//   inputs : tokens   float32 [B, 64, 12]  one-hot pieces, square = rank*8+file (a1=0),
//                                          channels P N B R Q K p n b r q k
//            elo_self float32 [B]          raw rating of the side to move (model clamps 0..5000)
//            elo_oppo float32 [B]          raw rating of the opponent
//   outputs: logits_move  [B, 4352]  move vocabulary below
//            logits_value [B, 3]     [loss, draw, win] for the side to move
//            repr         [B, 512]   pooled representation (unused here)
// The board is always presented with the side to move as White: if Black is
// to move, the position is mirrored vertically (ranks flipped, colours
// swapped) and the predicted moves are mirrored back.

import { Chess } from 'chess.js'

export const MAIA3_MOVE_COUNT = 4352
export const MAIA3_TOKENS_PER_POSITION = 64 * 12

const PIECE_CHANNELS = 'PNBRQKpnbrqk'
const PROMO_PIECES = 'qrbn'

export interface MaiaMove {
  uci: string
  san: string
  prob: number
}

export interface MaiaPrediction {
  /** Legal moves sorted by probability (desc); probabilities sum to 1. */
  moves: MaiaMove[]
  /** Expected score for the side to move, 0..1 (win + draw/2), from the value head. */
  value?: number
  /** [loss, draw, win] probabilities for the side to move, from the value head. */
  wdl?: [number, number, number]
}

/** A legal move of the real position plus its index in the model's vocabulary. */
export interface LegalMoveEntry {
  uci: string
  san: string
  index: number
}

export function squareIndex(square: string): number {
  const file = square.charCodeAt(0) - 97
  const rank = square.charCodeAt(1) - 49
  if (file < 0 || file > 7 || rank < 0 || rank > 7 || square.length !== 2) {
    throw new Error(`Bad square: ${square}`)
  }
  return rank * 8 + file
}

export function squareName(index: number): string {
  return String.fromCharCode(97 + (index % 8)) + String.fromCharCode(49 + Math.floor(index / 8))
}

/** Vertical flip: e2 -> e7. */
export function mirrorSquare(square: string): string {
  return square[0] + String(9 - Number(square[1]))
}

export function mirrorMove(uci: string): string {
  return mirrorSquare(uci.slice(0, 2)) + mirrorSquare(uci.slice(2, 4)) + uci.slice(4)
}

/**
 * Index of a (white-perspective) UCI move in the 4352-move vocabulary:
 *   0..4095    from*64 + to (all square pairs, promotions excluded)
 *   4096..4351 promotions from rank 7 to rank 8: 4096 + (fromFile*8 + toFile)*4 + [q,r,b,n]
 * Identical to all_moves_maia3.json (verified in encode.test.ts).
 * Returns -1 if the move is not representable.
 */
export function moveToIndex(uci: string): number {
  const from = squareIndex(uci.slice(0, 2))
  const to = squareIndex(uci.slice(2, 4))
  if (uci.length === 4) return from * 64 + to
  const promo = PROMO_PIECES.indexOf(uci[4])
  if (promo < 0 || uci[1] !== '7' || uci[3] !== '8') return -1
  return 4096 + ((from % 8) * 8 + (to % 8)) * 4 + promo
}

export function indexToMove(index: number): string {
  if (index < 0 || index >= MAIA3_MOVE_COUNT) throw new Error(`Bad move index ${index}`)
  if (index < 4096) return squareName(Math.floor(index / 64)) + squareName(index % 64)
  const k = index - 4096
  const pair = Math.floor(k / 4)
  const fromFile = Math.floor(pair / 8)
  const toFile = pair % 8
  return (
    String.fromCharCode(97 + fromFile) + '7' + String.fromCharCode(97 + toFile) + '8' + PROMO_PIECES[k % 4]
  )
}

export function sideToMove(fen: string): 'w' | 'b' {
  const turn = fen.trim().split(/\s+/)[1]
  if (turn !== 'w' && turn !== 'b') throw new Error(`Invalid FEN (side to move): ${fen}`)
  return turn
}

/** Mirror the piece placement field: reverse ranks and swap colours. */
export function mirrorPlacement(placement: string): string {
  return placement
    .split('/')
    .reverse()
    .map((rank) =>
      rank.replace(/[a-zA-Z]/g, (c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())),
    )
    .join('/')
}

/**
 * Encode a position as the model's (64, 12) token block, writing into `out`
 * at `offset` (or into a new array). Mirrors the board if Black is to move.
 */
export function encodeBoard(
  fen: string,
  out: Float32Array = new Float32Array(MAIA3_TOKENS_PER_POSITION),
  offset = 0,
): Float32Array {
  let placement = fen.trim().split(/\s+/)[0]
  if (sideToMove(fen) === 'b') placement = mirrorPlacement(placement)
  const rows = placement.split('/')
  if (rows.length !== 8) throw new Error(`Invalid FEN (placement): ${fen}`)
  out.fill(0, offset, offset + MAIA3_TOKENS_PER_POSITION)
  for (let r = 0; r < 8; r++) {
    const rank = 7 - r
    let file = 0
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') {
        file += Number(ch)
        continue
      }
      const channel = PIECE_CHANNELS.indexOf(ch)
      if (channel < 0) throw new Error(`Invalid FEN piece '${ch}': ${fen}`)
      out[offset + (rank * 8 + file) * 12 + channel] = 1
      file += 1
    }
  }
  return out
}

/**
 * Legal moves of the real position (real orientation UCI + SAN) with the
 * vocabulary index of their (possibly mirrored) model-space counterpart.
 */
export function legalMoves(fen: string): LegalMoveEntry[] {
  const chess = new Chess(fen)
  const black = chess.turn() === 'b'
  const out: LegalMoveEntry[] = []
  for (const m of chess.moves({ verbose: true })) {
    const uci = m.from + m.to + (m.promotion ?? '')
    const index = moveToIndex(black ? mirrorMove(uci) : uci)
    if (index >= 0) out.push({ uci, san: m.san, index })
  }
  return out
}

/** Softmax over the legal moves only; returns moves sorted by probability. */
export function decodePolicy(logits: ArrayLike<number>, legal: LegalMoveEntry[], logitOffset = 0): MaiaMove[] {
  if (legal.length === 0) return []
  let max = -Infinity
  for (const m of legal) max = Math.max(max, logits[logitOffset + m.index])
  const exps = legal.map((m) => Math.exp(logits[logitOffset + m.index] - max))
  const sum = exps.reduce((a, b) => a + b, 0)
  return legal
    .map((m, i) => ({ uci: m.uci, san: m.san, prob: exps[i] / sum }))
    .sort((a, b) => b.prob - a.prob)
}

/** Softmax of [loss, draw, win] logits (side to move). */
export function decodeValue(logits: ArrayLike<number>, offset = 0): [number, number, number] {
  const l = logits[offset]
  const d = logits[offset + 1]
  const w = logits[offset + 2]
  const m = Math.max(l, d, w)
  const el = Math.exp(l - m)
  const ed = Math.exp(d - m)
  const ew = Math.exp(w - m)
  const s = el + ed + ew
  return [el / s, ed / s, ew / s]
}

/** Build a prediction from one position's raw model outputs. */
export function decodePrediction(
  legal: LegalMoveEntry[],
  logitsMove: ArrayLike<number>,
  logitsValue: ArrayLike<number> | undefined,
  item = 0,
): MaiaPrediction {
  const moves = decodePolicy(logitsMove, legal, item * MAIA3_MOVE_COUNT)
  if (!logitsValue) return { moves }
  const wdl = decodeValue(logitsValue, item * 3)
  return { moves, wdl, value: wdl[2] + 0.5 * wdl[1] }
}

export interface PickOptions {
  /** Nucleus sampling: keep the smallest top set whose mass reaches topP (1 = off). */
  topP?: number
  /** Random source in [0, 1); defaults to Math.random. */
  rng?: () => number
}

/**
 * Choose a move. 'best' = argmax. 'sample' = draw from p^(1/T) renormalised
 * (T = 1 reproduces the human move distribution; T -> 0 approaches argmax).
 */
export function pickMaiaMove(
  pred: MaiaPrediction,
  mode: 'sample' | 'best',
  temperature = 1,
  opts: PickOptions = {},
): MaiaMove {
  const moves = pred.moves
  if (moves.length === 0) throw new Error('No legal moves to pick from')
  if (mode === 'best' || temperature <= 0) {
    return moves.reduce((best, m) => (m.prob > best.prob ? m : best), moves[0])
  }
  const sorted = [...moves].sort((a, b) => b.prob - a.prob)
  const logs = sorted.map((m) => Math.log(Math.max(m.prob, 1e-30)) / temperature)
  const mx = Math.max(...logs)
  let weights = logs.map((x) => Math.exp(x - mx))
  const total = weights.reduce((a, b) => a + b, 0)
  weights = weights.map((w) => w / total)
  const topP = opts.topP ?? 1
  let n = weights.length
  if (topP < 1) {
    let cum = 0
    n = 0
    while (n < weights.length && (n === 0 || cum < topP)) cum += weights[n++]
  }
  const kept = weights.slice(0, n)
  const keptSum = kept.reduce((a, b) => a + b, 0)
  let r = (opts.rng ?? Math.random)() * keptSum
  for (let i = 0; i < n; i++) {
    r -= kept[i]
    if (r < 0) return sorted[i]
  }
  return sorted[n - 1]
}
