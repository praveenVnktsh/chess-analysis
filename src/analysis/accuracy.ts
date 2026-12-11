/**
 * Accuracy model. chess.com's CAPS2 formula is unpublished; we use lichess's
 * open-source implementation (lila: modules/analyse/src/main/AccuracyPercent.scala),
 * which produces numbers in the same range and with the same qualitative behaviour.
 */

/** Per-move accuracy from the mover's win% before (best play) and after the move. */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  if (winAfter >= winBefore) return 100;
  const diff = winBefore - winAfter;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * diff) - 3.166924740191411;
  // lichess adds +1 as an "uncertainty bonus" for imperfect analysis
  return clamp(raw + 1, 0, 100);
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

function stdDev(xs: number[]): number {
  if (xs.length === 0) return 0;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const variance = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length;
  return Math.sqrt(variance);
}

function harmonicMean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.length / xs.reduce((a, v) => a + 1 / Math.max(1, v), 0);
}

function weightedMean(pairs: Array<[number, number]>): number {
  let num = 0;
  let den = 0;
  for (const [v, w] of pairs) {
    num += v * w;
    den += w;
  }
  return den === 0 ? 0 : num / den;
}

/**
 * Game accuracy per colour, lichess style: the mean of a volatility-weighted mean
 * and the harmonic mean of per-move accuracies.
 * @param whiteWins white-POV win% series: [initial, after move 1, after move 2, ...]
 * @param firstMover colour of the first move in the series
 */
export function gameAccuracy(whiteWins: number[], firstMover: 'w' | 'b'): { w: number; b: number } {
  const nMoves = whiteWins.length - 1;
  if (nMoves <= 0) return { w: 100, b: 100 };
  const windowSize = clamp(Math.floor(nMoves / 10), 2, 8);
  const windows: number[][] = [];
  const firstWindow = whiteWins.slice(0, windowSize);
  for (let i = 0; i < Math.min(windowSize, whiteWins.length) - 2; i++) windows.push(firstWindow);
  if (whiteWins.length >= windowSize) {
    for (let i = 0; i + windowSize <= whiteWins.length; i++) windows.push(whiteWins.slice(i, i + windowSize));
  } else {
    windows.push(whiteWins.slice());
  }
  const weights = windows.map((w) => clamp(stdDev(w), 0.5, 12));

  const per: Record<'w' | 'b', Array<[number, number]>> = { w: [], b: [] };
  for (let i = 0; i < nMoves; i++) {
    const color: 'w' | 'b' = (i % 2 === 0) === (firstMover === 'w') ? 'w' : 'b';
    const before = color === 'w' ? whiteWins[i] : 100 - whiteWins[i];
    const after = color === 'w' ? whiteWins[i + 1] : 100 - whiteWins[i + 1];
    const acc = moveAccuracy(before, after);
    const weight = weights[Math.min(i, weights.length - 1)] ?? 1;
    per[color].push([acc, weight]);
  }
  const combine = (xs: Array<[number, number]>) => {
    if (xs.length === 0) return 100;
    return clamp((weightedMean(xs) + harmonicMean(xs.map((x) => x[0]))) / 2, 0, 100);
  };
  return { w: combine(per.w), b: combine(per.b) };
}

/**
 * Monotone accuracy → rating curve (piecewise linear). Anchors are an approximation
 * of the accuracy/rating relationship reported by players for chess.com's
 * "Game Rating" (unpublished); see README.
 */
const RATING_CURVE: Array<[number, number]> = [
  [0, 100],
  [30, 250],
  [45, 450],
  [55, 700],
  [65, 1000],
  [72, 1300],
  [78, 1600],
  [83, 1900],
  [88, 2200],
  [92, 2500],
  [95, 2750],
  [98, 3000],
  [100, 3200],
];

export function accuracyToRating(acc: number): number {
  const a = clamp(acc, 0, 100);
  for (let i = 1; i < RATING_CURVE.length; i++) {
    const [x1, y1] = RATING_CURVE[i];
    const [x0, y0] = RATING_CURVE[i - 1];
    if (a <= x1) return y0 + ((a - x0) / (x1 - x0)) * (y1 - y0);
  }
  return RATING_CURVE[RATING_CURVE.length - 1][1];
}

/**
 * Game rating estimate. Performance rating from accuracy, shrunk toward the
 * player's Elo (if known) when the sample of non-book moves is small, and
 * partially anchored to it (chess.com's game rating is known to correlate with
 * the player's rating, not only with accuracy).
 */
export function estimateRating(accuracy: number, analyzedMoves: number, elo?: number): number {
  const perf = accuracyToRating(accuracy);
  if (elo === undefined || !Number.isFinite(elo) || elo <= 0) {
    return Math.round(clamp(perf, 100, 3200) / 5) * 5;
  }
  // weight of the observed performance: grows with move count, capped at 0.7
  const w = 0.7 * (analyzedMoves / (analyzedMoves + 8));
  const est = w * perf + (1 - w) * elo;
  return Math.round(clamp(est, 100, 3200) / 5) * 5;
}
