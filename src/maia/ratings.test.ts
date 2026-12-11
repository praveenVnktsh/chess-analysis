import { describe, expect, it } from 'vitest'
import { chesscomToLichess, ratingScaleOfHeaders, toMaiaElo } from './ratings'

describe('rating conversion', () => {
  it('maps club-level chess.com ratings up to Lichess scale', () => {
    expect(chesscomToLichess(1000)).toBe(1350)
    expect(chesscomToLichess(1400)).toBe(1650)
    expect(chesscomToLichess(1800)).toBe(1950)
  })
  it('converges at the top and is monotonic', () => {
    expect(chesscomToLichess(2400)).toBe(2400)
    expect(chesscomToLichess(2700)).toBe(2700)
    for (let r = 400; r < 2800; r += 50) expect(chesscomToLichess(r + 50)).toBeGreaterThan(chesscomToLichess(r))
  })
  it('passes Lichess ratings through', () => {
    expect(toMaiaElo(1500, 'lichess')).toBe(1500)
    expect(toMaiaElo(1000)).toBe(1350)
  })
  it('detects Lichess games from headers', () => {
    expect(ratingScaleOfHeaders({ Site: 'https://lichess.org/abcd1234' })).toBe('lichess')
    expect(ratingScaleOfHeaders({ link: 'https://www.chess.com/game/live/1' })).toBe('chesscom')
    expect(ratingScaleOfHeaders({})).toBe('chesscom')
  })
})
