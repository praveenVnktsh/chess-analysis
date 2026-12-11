// Rating-scale conversion for Maia conditioning.
//
// Maia-3 was trained on Lichess games, so its eloSelf/eloOppo inputs are
// Lichess ratings. The app's ratings (your rating, coach rating, Maia's playing
// strength, and chess.com PGN headers) are chess.com-scale, which at club level
// sits a few hundred points below Lichess. This approximate linear map follows
// the commonly cited chess.com-rapid -> Lichess-rapid correspondence
// (about 1000 -> 1350, 1400 -> 1650, 1800 -> 1950) and converges at 2400+.

export type RatingScale = 'chesscom' | 'lichess'

const CONVERGE = 2400

/** chess.com-scale rating -> Lichess-scale rating (what Maia expects). */
export function chesscomToLichess(rating: number): number {
  if (rating >= CONVERGE) return rating
  return Math.round(rating + (CONVERGE - rating) * 0.25)
}

/** Rating to feed Maia for a rating expressed in `scale` (default chess.com). */
export function toMaiaElo(rating: number, scale: RatingScale = 'chesscom'): number {
  return scale === 'lichess' ? Math.round(rating) : chesscomToLichess(rating)
}

/** Guess the rating scale of a game's PGN headers (Lichess games link to lichess.org). */
export function ratingScaleOfHeaders(headers: Record<string, unknown>): RatingScale {
  const site = `${headers.Site ?? ''} ${headers.site ?? ''} ${headers.link ?? ''} ${headers.Link ?? ''}`.toLowerCase()
  return site.includes('lichess.org') ? 'lichess' : 'chesscom'
}
