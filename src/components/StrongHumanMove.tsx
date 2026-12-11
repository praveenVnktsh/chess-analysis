import { maiaProbOf } from '../maia';
import type { MoveAnalysis } from '../types';
import { useMaiaPrediction } from '../hooks/useMaia';
import { MaiaStatus } from './MaiaStatus';
import { pct } from './maiaUi';

/**
 * "Strong human move" (Maia) section of the review coach box:
 *   - Maia's most likely move at `coachElo` for the position before the move, with its probability.
 *   - How likely the played move was at the mover's rating vs at `coachElo`.
 * Predictions are computed lazily for the current ply only (cached in src/maia).
 */
export interface StrongHumanMoveProps {
  /** The move being reviewed (position before = analysis.move.fenBefore). */
  analysis: MoveAnalysis;
  /** Rating of the player who made the move: PGN header Elo if present, else the user's Elo setting. */
  moverElo: number;
  /** Rating of the opponent of the mover (for Maia's opponent conditioning). */
  opponentElo: number;
  /** Coach rating for "strong human move" suggestions (settings.coachElo). */
  coachElo: number;
}

export function StrongHumanMove({ analysis, moverElo, opponentElo, coachElo }: StrongHumanMoveProps) {
  const fen = analysis.move.fenBefore;
  const coach = useMaiaPrediction(fen, coachElo, opponentElo);
  const self = useMaiaPrediction(fen, moverElo, opponentElo);

  if (coach.error || self.error) {
    return (
      <div className="human-box">
        <div className="muted-dark">Human-like model unavailable: {coach.error ?? self.error}</div>
        <MaiaStatus compact />
      </div>
    );
  }
  if (!coach.pred || !self.pred) {
    return (
      <div className="human-box">
        <div className="human-head">
          <span className="maia-dot" aria-hidden /> Strong human move
        </div>
        <MaiaStatus compact />
        <div className="muted-dark">Thinking like a {coachElo} player…</div>
      </div>
    );
  }

  const top = coach.pred.moves[0];
  const played = analysis.move;
  const pSelf = maiaProbOf(self.pred, played.uci);
  const pCoach = maiaProbOf(coach.pred, played.uci);
  const same = top.uci === played.uci;
  const sameAsEngine = top.uci === analysis.bestMoveUci;

  return (
    <div className="human-box">
      <div className="human-head">
        <span className="maia-dot" aria-hidden /> Strong human move <span className="human-elo">({coachElo})</span>
      </div>
      <div className="human-top">
        <b>{top.san}</b>
        <span className="prob-chip">{pct(top.prob)}</span>
        <span className="muted-dark">
          {same ? '— you played it!' : sameAsEngine ? '— also the engine’s pick' : `of ${coachElo}s would play this`}
        </span>
      </div>
      <div className="human-likely">
        <div className="hl-label" title="Maia ratings are on the Lichess scale it was trained on; chess.com ratings from imported games are used as-is and usually sit lower than the Lichess equivalent.">
          How likely was <b>{played.san}</b>?
        </div>
        <ProbRow label={`At ${moverElo}`} p={pSelf} />
        {moverElo !== coachElo ? <ProbRow label={`At ${coachElo}`} p={pCoach} /> : null}
      </div>
    </div>
  );
}

function ProbRow({ label, p }: { label: string; p: number }) {
  return (
    <div className="hl-row">
      <span className="hl-elo">{label}</span>
      <span className="hl-bar">
        <span className="hl-fill" style={{ width: `${Math.max(1, p * 100)}%` }} />
      </span>
      <span className="hl-pct">{pct(p)}</span>
    </div>
  );
}
