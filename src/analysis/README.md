# src/analysis: the Game Review model

This module turns engine evaluations into move classifications, accuracy figures and a game rating. It tries to match chess.com's Game Review. Where chess.com doesn't publish its method, it uses the closest public approximation.

## Pipeline (`reviewGame`)
1. Each position is evaluated exactly once: the start position, then every `fenAfter`. The eval of position *i+1* is both `evalAfter` for move *i* and `evalBefore` for move *i+1*.
2. Terminal positions (checkmate, stalemate, insufficient material) are never sent to the engine. For these, `terminalEval` builds a synthetic eval (`mate 0`, or `cp 0` for a draw).
3. `onProgress(done, total)` is called once at the start with `(0, total)` and again after every position, where `total = moves + 1`.
4. Moves are classified in order (`classify.ts`). The two players are then summarised (`accuracy.ts`).

## Win probability / expected points
- `winChance(score, color, fen?)` uses the lichess curve: `win% = 50 + 50·(2/(1+e^(−0.00368208·cp)) − 1)`. Centipawns are first clamped to ±1000.
  Source: lichess `WinPercent.scala`.
- Mate scores map to 100 or 0. For `mate 0`, chess.js reads the FEN to decide which side is checkmated.
- Expected points = win%/100. A move's EP loss is `max(0, win%_before(best line) − win%_after)/100`, measured from the mover's point of view.
- chess.com's model also depends on rating: the same centipawn eval counts as "more winning" for stronger players. That rating data is not public, so this module uses one curve for everyone.

## Classification (priority order)
| Class | Rule |
|---|---|
| Book | `lookupOpening(fenAfter)` finds the position, and every earlier move was also Book. |
| Forced | Only one legal move. |
| Brilliant | The move is best (or within 0.02 EP) and not a promotion. It must also give up material, measured as `maxSEE(after) − capturedValue − maxSEE(null-move before) ≥ 2` pawns, so a minor piece for a pawn counts but a pawn sacrifice does not. The mover's win% after the move must be at least 45. The second-best line must be below 90% (otherwise the position was "won anyway"). The SEE is computed from legal moves, so pins and checks are respected. |
| Great | Engine top move, EP loss ≤ 0.02, and multipv line 2 is at least 0.15 EP worse. The best and second-best lines must also fall in different outcome bands (losing ≤ 30, equal, winning ≥ 70 win%). Plain recaptures are excluded. |
| Best | Engine top move, or a multipv line with exactly the same score. Delivering checkmate is always at least Best. |
| Excellent / Good / Inaccuracy / Mistake / Blunder | EP loss ≤ 0.02 / ≤ 0.05 / ≤ 0.10 / ≤ 0.20 / > 0.20. These are chess.com's published thresholds. |
| Miss | The move would be an Inaccuracy or worse, and either (a) it misses a forced mate while the mover stays at ≥ 50%, or (b) the opponent's previous move lost ≥ 0.10 EP, the mover could have gained ≥ 10 win% and is ≥ 50% before the move, and the move returns the mover to about where they were before the opponent's error (within 5%). In other words, the player failed to capitalise but did not blunder further. |

All the tunables are in `RULES` in `classify.ts`. Brilliant and Great are kept deliberately conservative.

## Explanations
These are coach-style sentences built with SAN:
- "e4 is the best move."
- "Qg4 is a blunder. This loses the queen. exd5 was best."
- "d3 misses a mate in 1. Qxf7# was best."
- "It allows mate in N."
- "Bxh7 is brilliant! …"
- "… is a great move! It is the only move that holds the balance."

The material-loss reason works by playing the PV after the move for 6 plies (extended while captures continue). The result is compared with the material change along the best line.

## Accuracy (CAPS2 approximation)
chess.com's CAPS2 formula is unpublished. We use the lichess implementation (`AccuracyPercent.scala`):
- Per move: `103.1668·e^(−0.04354·Δwin%) − 3.1669 + 1`, clamped to 0..100. It is 100 when the move loses nothing.
- Per game: each move is weighted by the standard deviation of white-POV win% over a sliding window (window = moves/10, clamped to 2..8; weight clamped to 0.5..12). The final figure is the average of the weighted mean and the harmonic mean.

## Estimated game rating
chess.com doesn't publish how it computes "Game Rating". We use:
- A monotone piecewise-linear curve from accuracy to rating, e.g. 55 → 700, 65 → 1000, 78 → 1600, 88 → 2200, 95 → 2750. The anchors approximate the relationships players have reported between accuracy and game rating.
- When the player's Elo is in the headers, the estimate is blended: `w·perf + (1−w)·elo` with `w = 0.7·n/(n+8)`, where n is the number of non-book, non-forced moves.
- The result is rounded to 5 and clamped to 100..3200.

## Sources
- chess.com Help: "How are moves classified? What is a blunder or brilliant?" https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-move (Expected Points thresholds; Brilliant = good piece sacrifice; Great = critical/only move; Miss = failed to capitalise on the opponent's mistake)
- chess.com Help: "How are accuracies determined?" https://support.chess.com/en/articles/8572705-how-are-accuracies-determined
- lichess source: `modules/analyse/src/main/AccuracyPercent.scala`, `WinPercent.scala` (https://github.com/lichess-org/lila)
- Discussion of what makes a move Brilliant: https://www.chess.com/forum/view/game-analysis/erik-confirms-what-makes-a-move-brilliant
