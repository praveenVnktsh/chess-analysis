import type { ReactNode } from 'react';
import type { Classification, MoveAnalysis, Opening, PositionEval } from '../types';
import { ClassificationIcon } from './ClassificationIcon';
import { CLASSIFICATION_PHRASE, classificationColor } from './classificationMeta';
import { formatScore } from './chessUtils';
import { CoachAvatar } from './coach/CoachAvatar';
import { IconBack, IconChevronRight, IconRetry, IconStar } from './coach/icons';
import './panel.css';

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
  /**
   * Where the action buttons go.
   *  - 'auto' (default): Best / Retry / Next (and explore buttons) under the coach row; at the start
   *    position no button, because the panel footer shows the big "Start Review" button.
   *  - 'inline': like auto, plus the big green "Start Review" under the bubble at the start position.
   *  - 'none': no buttons; the caller renders <CoachActions {...sameProps}/> wherever it wants.
   */
  actionsPlacement?: 'auto' | 'inline' | 'none';
}

type Sc = PositionEval['lines'][number]['score'] | undefined;

function EvalChip({ score, loading }: { score: Sc; loading?: boolean }) {
  return <span className={`gr-eval-chip ${scoreClass(score)}`}>{loading && !score ? '…' : formatScore(score)}</span>;
}

/** Coach row (avatar + white speech bubble): what the current move was, why, and what was better. */
export function CoachPanel(props: CoachPanelProps) {
  const { analysis, exploring } = props;
  const placement = props.actionsPlacement ?? 'auto';
  const actions =
    placement === 'none' || (placement === 'auto' && !analysis && !exploring) ? null : <CoachActions {...props} />;

  if (exploring) {
    return (
      <div className="gr-coach explore">
        <CoachRow>
          <ExploreBubble exploring={exploring} />
        </CoachRow>
        {actions}
      </div>
    );
  }

  if (!analysis) {
    return (
      <div className="gr-coach">
        <CoachRow>
          <div className="gr-bubble-title">Let's review this game!</div>
          <div className="gr-bubble-text">
            {props.opening ? (
              <>
                This game opened with the <b>{props.opening.name}</b>.{' '}
              </>
            ) : null}
            Step through the moves with the arrow keys or click any move. Drag pieces to explore your own ideas.
          </div>
        </CoachRow>
        {actions}
      </div>
    );
  }

  const c = analysis.classification;
  const color = classificationColor(c);
  const isBestish =
    c === 'best' || c === 'brilliant' || c === 'great' || c === 'book' || c === 'forced' || analysis.bestMoveUci === analysis.move.uci;
  const bubbleText = stripHeadline(analysis.explanation, analysis.move.san, CLASSIFICATION_PHRASE[c]);
  return (
    <div className="gr-coach">
      <CoachRow>
        <div className="gr-bubble-head" style={{ color }}>
          <ClassificationIcon classification={c} size={26} />
          <span className="gr-headline">
            {analysis.move.san} {CLASSIFICATION_PHRASE[c]}
          </span>
          <EvalChip score={analysis.evalAfter.lines[0]?.score} />
        </div>
        {bubbleText ? <div className="gr-bubble-text">{bubbleText}</div> : null}
        {c === 'book' && analysis.opening ? <div className="gr-bubble-opening">{analysis.opening.name}</div> : null}
        {!isBestish && analysis.bestMoveSan ? (
          <div className="gr-bubble-best">
            <ClassificationIcon classification="best" size={20} />
            <span>
              <b>{analysis.bestMoveSan}</b> was best
            </span>
            <EvalChip score={analysis.evalBefore.lines[0]?.score} />
          </div>
        ) : null}
        {/* ---- SLOT: Strong human move (Maia) — see StrongHumanMove.tsx ---- */}
        {props.humanSlot ? <div className="gr-bubble-human">{props.humanSlot}</div> : null}
        {props.isLastPly && props.gameResult && props.gameResult !== '*' ? (
          <div className="gr-bubble-result">Game over · {props.gameResult}</div>
        ) : null}
      </CoachRow>
      {props.showBest && props.bestLine.length > 0 ? (
        <div className="gr-best-line">
          <span className="gr-bl-label">Best line</span>
          {props.bestLine.map((s, i) => (
            <button type="button" key={i} className="gr-pv-mv" onClick={() => props.onPlayBestLine(i)}>
              {s}
            </button>
          ))}
        </div>
      ) : null}
      {actions}
    </div>
  );
}

function CoachRow({ children }: { children: ReactNode }) {
  return (
    <div className="gr-coach-row">
      <div className="gr-coach-figure">
        <CoachAvatar size={98} />
      </div>
      <div className="gr-bubble">{children}</div>
    </div>
  );
}

function ExploreBubble({ exploring }: { exploring: NonNullable<CoachPanelProps['exploring']> }) {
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
    <>
      <div className="gr-bubble-head" style={titleCls ? { color: classificationColor(titleCls) } : undefined}>
        {titleCls ? <ClassificationIcon classification={titleCls} size={26} /> : null}
        <span className="gr-headline">{title}</span>
        {!retry || retry.status === 'correct' ? <EvalChip score={score} loading={exploring.loading} /> : null}
      </div>
      <div className="gr-bubble-text">{text}</div>
      {!retry && exploring.bestLine.length > 0 ? (
        <div className="gr-bubble-engine">
          <span className="gr-bl-label">Engine{exploring.loading ? ' (thinking…)' : ''}:</span>
          <span className="gr-mono">{exploring.bestLine.slice(0, 8).join(' ')}</span>
        </div>
      ) : null}
    </>
  );
}

/**
 * chess.com-style footer buttons with a 3D bottom shadow:
 *  - start position: big green "Start Review";
 *  - move-by-move: gray "Best" / "Retry" + big green "Next";
 *  - exploring: "Show solution" (retry) + green "Back to game".
 */
export function CoachActions(props: CoachPanelProps) {
  const { analysis, exploring } = props;
  if (exploring) {
    const retry = exploring.retry;
    return (
      <div className="gr-actions">
        {retry && retry.status !== 'correct' ? (
          <button type="button" className="gr-btn gr-btn-gray" onClick={() => props.onPlayBestLine(0)}>
            <IconStar /> Show solution
          </button>
        ) : null}
        <button type="button" className="gr-btn gr-btn-green" onClick={props.onBackToGame}>
          <IconBack /> Back to game
        </button>
      </div>
    );
  }
  if (!analysis) {
    return (
      <div className="gr-actions">
        <button type="button" className="gr-btn gr-btn-green gr-btn-xl" onClick={props.onNext}>
          Start Review
        </button>
      </div>
    );
  }
  const retryable = RETRYABLE.has(analysis.classification);
  return (
    <div className="gr-actions">
      {props.bestLine.length > 0 ? (
        <button
          type="button"
          className={`gr-btn gr-btn-gray${props.showBest ? ' on' : ''}`}
          onClick={props.onToggleBest}
          aria-pressed={props.showBest}
          title={props.showBest ? 'Hide best line' : 'Show best line'}
        >
          <IconStar /> Best
        </button>
      ) : null}
      {retryable ? (
        <button type="button" className="gr-btn gr-btn-gray" onClick={props.onRetry} title="Retry this move">
          <IconRetry /> Retry
        </button>
      ) : null}
      {!props.isLastPly ? (
        <button type="button" className="gr-btn gr-btn-green gr-btn-next" onClick={props.onNext}>
          Next <IconChevronRight size={22} />
        </button>
      ) : null}
    </div>
  );
}

/**
 * Drop a leading "<SAN> is a mistake." / "<SAN> is a book move (Opening)." / "<SAN> is the best move."
 * sentence: the headline above already says it. Informative sentences ("is the only legal move",
 * "is checkmate!") are kept.
 */
const RESTATEMENT =
  /^(?:a |an |the )?(?:book move|excellent move|good move|best move|great move|brilliant|inaccuracy|mistake|blunder|miss|excellent|good|best)\b[^.!]*[.!]\s*/i;
function stripHeadline(text: string, san: string, phrase: string): string {
  const head = `${san} ${phrase}`;
  if (text.toLowerCase().startsWith(head.toLowerCase())) {
    const m = /^[.!]\s*/.exec(text.slice(head.length));
    if (m) return text.slice(head.length + m[0].length);
  }
  const prefix = `${san} is `;
  if (!text.startsWith(prefix)) return text;
  const m = RESTATEMENT.exec(text.slice(prefix.length));
  return m ? text.slice(prefix.length + m[0].length) : text;
}

function scoreClass(score: Sc): string {
  if (!score) return 'even';
  const v = score.value;
  if (score.type === 'mate' && v === 0) return 'even';
  return v > 0 ? 'white-adv' : v < 0 ? 'black-adv' : 'even';
}
