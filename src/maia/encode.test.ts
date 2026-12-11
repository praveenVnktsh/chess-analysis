// Official move vocabulary from CSSLab/maia-platform-frontend (copied verbatim).
import vocabJson from '../../public/maia/all_moves_maia3.json'
import { describe, expect, it } from 'vitest'
import {
  MAIA3_MOVE_COUNT,
  decodePolicy,
  decodePrediction,
  decodeValue,
  encodeBoard,
  indexToMove,
  legalMoves,
  mirrorMove,
  mirrorPlacement,
  moveToIndex,
  pickMaiaMove,
  type MaiaPrediction,
} from './encode'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'

const vocab = vocabJson as Record<string, number>

function tokenAt(t: Float32Array, square: string, piece: string): number {
  const sq = (Number(square[1]) - 1) * 8 + (square.charCodeAt(0) - 97)
  return t[sq * 12 + 'PNBRQKpnbrqk'.indexOf(piece)]
}

describe('move vocabulary', () => {
  it('matches all_moves_maia3.json exactly (4352 moves)', () => {
    expect(Object.keys(vocab).length).toBe(MAIA3_MOVE_COUNT)
    for (const [uci, idx] of Object.entries(vocab)) {
      expect(moveToIndex(uci)).toBe(idx)
      expect(indexToMove(idx)).toBe(uci)
    }
  })
  it('rejects non-representable promotions', () => {
    expect(moveToIndex('a2a1q')).toBe(-1)
  })
})

describe('mirroring', () => {
  it('mirrors moves and placement', () => {
    expect(mirrorMove('e7e5')).toBe('e2e4')
    expect(mirrorMove('b2a1q')).toBe('b7a8q')
    expect(mirrorMove('e8g8')).toBe('e1g1')
    expect(mirrorPlacement('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR')).toBe(
      'rnbqkbnr/pppp1ppp/8/4p3/8/8/PPPPPPPP/RNBQKBNR',
    )
  })
})

describe('encodeBoard', () => {
  it('encodes the start position (white to move)', () => {
    const t = encodeBoard(START)
    expect(t.length).toBe(768)
    expect(t.reduce((a, b) => a + b, 0)).toBe(32)
    expect(tokenAt(t, 'e1', 'K')).toBe(1)
    expect(tokenAt(t, 'd8', 'q')).toBe(1)
    expect(tokenAt(t, 'a2', 'P')).toBe(1)
    expect(tokenAt(t, 'h8', 'r')).toBe(1)
  })
  it('mirrors when black is to move (side to move becomes white, pieces uppercase)', () => {
    const t = encodeBoard(AFTER_E4)
    // black e7 pawn -> white pawn on e2 in model space; white e4 pawn -> black pawn on e5
    expect(tokenAt(t, 'e2', 'P')).toBe(1)
    expect(tokenAt(t, 'e5', 'p')).toBe(1)
    expect(tokenAt(t, 'e1', 'K')).toBe(1) // black king e8 -> e1
    expect(tokenAt(t, 'd1', 'Q')).toBe(1)
    // equals encoding the explicitly mirrored white-to-move position
    const mirrored = 'rnbqkbnr/pppp1ppp/8/4p3/8/8/PPPPPPPP/RNBQKBNR w KQkq e6 0 1'
    expect(Array.from(t)).toEqual(Array.from(encodeBoard(mirrored)))
  })
  it('writes at an offset into a batch buffer', () => {
    const buf = new Float32Array(768 * 2).fill(9)
    encodeBoard(START, buf, 768)
    expect(buf[0]).toBe(9)
    expect(Array.from(buf.subarray(768))).toEqual(Array.from(encodeBoard(START)))
  })
})

describe('legalMoves', () => {
  it('start position: 20 moves, white indices unmirrored', () => {
    const l = legalMoves(START)
    expect(l.length).toBe(20)
    const e4 = l.find((m) => m.uci === 'e2e4')!
    expect(e4.san).toBe('e4')
    expect(e4.index).toBe(vocab['e2e4'])
  })
  it('black to move: real-orientation UCI, mirrored index', () => {
    const l = legalMoves(AFTER_E4)
    expect(l.length).toBe(20)
    const e5 = l.find((m) => m.uci === 'e7e5')!
    expect(e5.san).toBe('e5')
    expect(e5.index).toBe(vocab['e2e4'])
  })
  it('black castling and promotion map into the vocabulary', () => {
    const castle = legalMoves('r3k2r/8/8/8/8/8/8/4K3 b kq - 0 1')
    expect(castle.find((m) => m.uci === 'e8g8')!.index).toBe(vocab['e1g1'])
    expect(castle.find((m) => m.uci === 'e8c8')!.index).toBe(vocab['e1c1'])
    const promo = legalMoves('4k3/8/8/8/8/8/1p6/4K3 b - - 0 1')
    const q = promo.find((m) => m.uci === 'b2b1q')!
    expect(q.index).toBe(vocab['b7b8q'])
    expect(promo.filter((m) => m.uci.startsWith('b2b1')).length).toBe(4)
  })
})

describe('decoding', () => {
  it('softmaxes over legal moves only and sorts desc', () => {
    const legal = legalMoves(START)
    const logits = new Float32Array(MAIA3_MOVE_COUNT).fill(50) // illegal moves huge: must be ignored
    for (const m of legal) logits[m.index] = 0
    logits[vocab['e2e4']] = 2
    logits[vocab['d2d4']] = 1
    const moves = decodePolicy(logits, legal)
    expect(moves.length).toBe(20)
    expect(moves.reduce((a, m) => a + m.prob, 0)).toBeCloseTo(1, 6)
    expect(moves[0].uci).toBe('e2e4')
    expect(moves[1].uci).toBe('d2d4')
    expect(moves[0].prob / moves[1].prob).toBeCloseTo(Math.E, 4)
  })
  it('value head: [loss, draw, win] -> expected score', () => {
    const wdl = decodeValue([0, 0, Math.log(2)])
    expect(wdl[2]).toBeCloseTo(0.5)
    const pred = decodePrediction(legalMoves(START), new Float32Array(MAIA3_MOVE_COUNT), [0, 0, Math.log(2)])
    expect(pred.value).toBeCloseTo(0.5 + 0.125)
  })
})

describe('pickMaiaMove', () => {
  const pred: MaiaPrediction = {
    moves: [
      { uci: 'e2e4', san: 'e4', prob: 0.6 },
      { uci: 'd2d4', san: 'd4', prob: 0.3 },
      { uci: 'g1f3', san: 'Nf3', prob: 0.1 },
    ],
  }
  it('best = argmax', () => {
    expect(pickMaiaMove(pred, 'best').uci).toBe('e2e4')
  })
  it('sample follows the distribution at T=1', () => {
    expect(pickMaiaMove(pred, 'sample', 1, { rng: () => 0.59 }).uci).toBe('e2e4')
    expect(pickMaiaMove(pred, 'sample', 1, { rng: () => 0.61 }).uci).toBe('d2d4')
    expect(pickMaiaMove(pred, 'sample', 1, { rng: () => 0.95 }).uci).toBe('g1f3')
  })
  it('low temperature sharpens, topP truncates', () => {
    expect(pickMaiaMove(pred, 'sample', 0.1, { rng: () => 0.95 }).uci).toBe('e2e4')
    expect(pickMaiaMove(pred, 'sample', 1, { rng: () => 0.999, topP: 0.85 }).uci).toBe('d2d4')
  })
  it('empirical frequencies match probabilities', () => {
    let s = 12345
    const rng = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
    const counts: Record<string, number> = {}
    for (let i = 0; i < 20000; i++) {
      const m = pickMaiaMove(pred, 'sample', 1, { rng })
      counts[m.uci] = (counts[m.uci] ?? 0) + 1
    }
    expect(counts['e2e4'] / 20000).toBeCloseTo(0.6, 1)
    expect(counts['g1f3'] / 20000).toBeCloseTo(0.1, 1)
  })
})
