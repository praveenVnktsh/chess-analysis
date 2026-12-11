import type { ReactNode } from 'react';
import type { Classification, MoveAnalysis, Opening, PositionEval } from '../types';
import { ClassificationIcon } from './ClassificationIcon';
import { classificationColor } from './classificationMeta';
import { formatScore } from './chessUtils';

const PHRASE: Record<Classification, string> = {
  brilliant: 'is brilliant',
  great: 'is a great move',
  best: 'is best',
  excellent: 'is excellent',
  good: 'is good',
  book: 'is a book move',
  inaccuracy: 'is an inaccuracy',
  mistake: 'is a mistake',
  miss: 'is a miss',
  blunder: 'is a blunder',
  forced: 'is forced',
};

const RETRYABLE = new Set<Classification>(['inaccuracy', 'mistake', 'miss', 'blunder']);

export interface CoachPanelProps {
  /** Move just played at the current ply (undefined at the start position). */
  analysis?: MoveAnalysis;
  /** Opening of the current position, if any. */
  opening?: Opening;
  gameResult: string;
  isLastPly: boolean;
  /** SAN of the engine's best line from the position before the current move. */
  bestLine: string[];
  showBest: boolean;
  onToggleBest: () => void;
  onPlayBestLine: (uptoIndex: number) => void;
  onRetry: () => void;
  onNext: () => void;
  /** Exploration state (user moves off the game line). */
  exploring: null | {
    sans: string[];
    evaluation: PositionEval | null;
    loading: boolean;
    bestLine: string[];
    retry?: { target: string; status: 'waiting' | 'correct' | 'wrong'; tried?: string };
  };
  onBackToGame: () => void;
  /** SLOT: "Strong human move" (Maia) section for the current move, rendered under the coach text. */
  humanSlot?: ReactNode;
}

/** Coach box: what the current move was, why, and what was better. */
export function CoachPanel(props: CoachPanelProps) {
  const { analysis, exploring } = props;

  if (exploring) return <ExploreCoach {...props} exploring={exploring} />;

  if (!analysis) {
    return (
      <div className="coach">
        <div className="coach-head">
          <div className="coach-avatar" aria-hidden>♘</div>
          <div className="coach-bubble">
            <div className="coach-title">Let's review this game!</div>
            <div className="coach-text">
              {props.opening ? `Opening: ${props.opening.name}. ` : ''}
              Step through the moves with the arrow keys or click any move. Drag pieces to explore your own ideas.
            </div>
          </div>
        </div>
        <div className="coach-actions">
          <button type="button" className="btn primary" onClick={props.onNext}>Start Review ▸</button>
        </div>
      </div>
    );
  }

  const c = analysis.classification;
  const color = classificationColor(c);
  const score = analysis.evalAfter.lines[0]?.score;
  const isBestish = c === 'best' || c === 'brilliant' || c === 'great' || c === 'book' || c === 'forced' || analysis.bestMoveUci === analysis.move.uci;
  return (
    <div className="coach">
      <div className="coach-head">
        <div className="coach-avatar" aria-hidden>♘</div>
        <div className="coach-bubble">
          <div className="coach-title" style={{ color }}>
            <ClassificationIcon classification={c} size={22} />
            <span>
              <b>{analysis.move.san}</b> {PHRASE[c]}
            </span>
            <span className={`eval-chip ${scoreClass(score)}`}>{formatScore(score)}</span>
          </div>
          <div className="coach-text">{analysis.explanation}</div>
          {c === 'book' && analysis.opening ? <div className="coach-opening">{analysis.opening.name}</div> : null}
          {!isBestish && analysis.bestMoveSan ? (
            <div className="coach-best">
              <ClassificationIcon classification="best" size={18} />
              <span>
                <b>{analysis.bestMoveSan}</b> was best
              </span>
              <span className={`eval-chip ${scoreClass(analysis.evalBefore.lines[0]?.score)}`}>
                {formatScore(analysis.evalBefore.lines[0]?.score)}
              </span>
            </div>
          ) : null}
          {/* ---- SLOT: Strong human move (Maia) — see StrongHumanMove.tsx ---- */}
          {props.humanSlot ? <div className="coach-human">{props.humanSlot}</div> : null}
          {props.isLastPly && props.gameResult && props.gameResult !== '*' ? (
            <div className="coach-result">Game over · {props.gameResult}</div>
          ) : null}
        </div>
      </div>
      {props.showBest && props.bestLine.length > 0 ? (
        <div className="best-line">
          <span className="bl-label">Best line</span>
          {props.bestLine.map((s, i) => (
            <button type="button" key={i} className="pv-mv" onClick={() => props.onPlayBestLine(i)}>
              {s}
            </button>
          ))}
        </div>
      ) : null}
      <div className="coach-actions">
        {props.bestLine.length > 0 ? (
          <button type="button" className={`btn${props.showBest ? ' on' : ''}`} onClick={props.onToggleBest}>
            ★ {props.showBest ? 'Hide best' : 'Show best'}
          </button>
        ) : null}
        {RETRYABLE.has(c) ? (
          <button type="button" className="btn" onClick={props.onRetry}>↻ Retry</button>
        ) : null}
        {!props.isLastPly ? (
          <button type="button" className="btn primary" onClick={props.onNext}>Next ▸</button>
        ) : null}
      </div>
    </div>
  );
}

function ExploreCoach(props: CoachPanelProps & { exploring: NonNullable<CoachPanelProps['exploring']> }) {
  const { exploring } = props;
  const score = exploring.evaluation?.lines[0]?.score;
  const retry = exploring.retry;
  let title: string;
  let text: string;
  let titleCls: Classification | null = null;
  if (retry) {
    if (retry.status === 'correct') {
      title = 'Correct!';
      text = `${retry.target} is the best move here. Keep exploring or go back to the game.`;
      titleCls = 'best';
    } else if (retry.status === 'wrong') {
      title = `${retry.tried ?? 'That'} isn't the best move`;
      text = 'Try again — look for a stronger idea. You can also show the solution.';
      titleCls = 'mistake';
    } else {
      title = 'Find a better move';
      text = 'Drag a piece to try a different move in this position.';
    }
  } else {
    title = 'Exploring';
    text = exploring.sans.length ? `Your line: ${exploring.sans.join(' ')}` : 'Drag pieces to explore.';
  }
  return (
    <div className="coach explore">
      <div className="coach-head">
        <div className="coach-avatar" aria-hidden>♘</div>
        <div className="coach-bubble">
          <div className="coach-title">
            {titleCls ? <ClassificationIcon classification={titleCls} size={22} /> : null}
            <span>{title}</span>
            {!retry || retry.status === 'correct' ? (
              <span className={`eval-chip ${scoreClass(score)}`}>{exploring.loading && !score ? '…' : formatScore(score)}</span>
            ) : null}
          </div>
          <div className="coach-text">{text}</div>
          {!retry && exploring.bestLine.length > 0 ? (
            <div className="coach-best">
              <span className="bl-label">Engine{exploring.loading ? ' (thinking…)' : ''}:</span>
              <span className="mono">{exploring.bestLine.slice(0, 8).join(' ')}</span>
            </div>
          ) : null}
        </div>
      </div>
      <div className="coach-actions">
        {retry && retry.status !== 'correct' ? (
          <button type="button" className="btn" onClick={() => props.onPlayBestLine(0)}>★ Show solution</button>
        ) : null}
        <button type="button" className="btn primary" onClick={props.onBackToGame}>↩ Back to game</button>
      </div>
    </div>
  );
}

function scoreClass(score: PositionEval['lines'][number]['score'] | undefined): string {
  if (!score) return 'even';
  const v = score.type === 'mate' ? score.value : score.value;
  if (score.type === 'mate' && v === 0) return 'even';
  return v > 0 ? 'white-adv' : v < 0 ? 'black-adv' : 'even';
}
