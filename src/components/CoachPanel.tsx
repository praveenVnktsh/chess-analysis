import type { ReactNode } from 'react';
import type { KeyMoment } from '../analysis/keyMoments';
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
  /** Is there something for the green "Next" button to go to? */
  hasNext: boolean;
  /** Label of the green button (default "Next"). */
  nextLabel?: string;
  /** Enter the best-line stepper for the current move (shown when available). */
  onShowBestLine?: () => void;
  onRetry: () => void;
  onNext: () => void;
  /** Reveal the answer of a retry. */
  onShowSolution: () => void;
  /** Exploration state (user moves off the game line, or stepping through a line). */
  exploring: null | {
    sans: string[];
    evaluation: PositionEval | null;
    loading: boolean;
    bestLine: string[];
    retry?: { target: string; status: 'waiting' | 'correct' | 'wrong'; tried?: string };
    /** Set while stepping through the best / played line. */
    line?: { kind: 'best' | 'played'; text: string; score?: PositionEval['lines'][number]['score']; from?: string };
  };
  onBackToGame: () => void;
  /** Set when the current move is a key moment being reviewed. */
  moment?: { km: KeyMoment; index: number; total: number; player?: string };
  /**
   * Where the action buttons go.
   *  - 'auto' (default): buttons under the coach row; none at the start position (the footer has the
   *    big green button there).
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

  if (props.moment && props.moment.km.ply === analysis.move.ply) {
    return (
      <div className="gr-coach">
        <CoachRow>
          <MomentBubble analysis={analysis} moment={props.moment} />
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
        {props.isLastPly && props.gameResult && props.gameResult !== '*' ? (
          <div className="gr-bubble-result">Game over · {props.gameResult}</div>
        ) : null}
      </CoachRow>
      {actions}
    </div>
  );
}

/** Key-moment bubble: headline, what was played vs the best move, eval before / after. */
function MomentBubble({ analysis, moment }: { analysis: MoveAnalysis; moment: NonNullable<CoachPanelProps['moment']> }) {
  const { km } = moment;
  const color = classificationColor(km.classification);
  const good = km.kind === 'good-find';
  const sameAsBest = analysis.bestMoveUci === analysis.move.uci || !km.bestMoveSan;
  return (
    <>
      <div className="gr-km-step">
        Key moment {moment.index + 1} of {moment.total}
        {moment.player ? <span> · {moment.player}</span> : null}
      </div>
      <div className="gr-bubble-head" style={{ color }}>
        <ClassificationIcon classification={km.classification} size={26} />
        <span className="gr-headline">
          {km.moveLabel} {km.san}
        </span>
      </div>
      <div className="gr-bubble-text gr-km-summary">{capitalize(km.summary)}.</div>
      <div className="gr-km-compare">
        <div className="gr-km-cmp-row played" style={{ color: good ? color : undefined }}>
          <span className="gr-km-cmp-label">Played</span>
          <span className="gr-km-cmp-move">
            <ClassificationIcon classification={km.classification} size={18} /> <b>{km.san}</b>
          </span>
          <EvalChip score={analysis.evalAfter.lines[0]?.score} />
        </div>
        {!sameAsBest ? (
          <div className="gr-km-cmp-row best">
            <span className="gr-km-cmp-label">Best</span>
            <span className="gr-km-cmp-move">
              <ClassificationIcon classification="best" size={18} /> <b>{km.bestMoveSan}</b>
            </span>
            <EvalChip score={analysis.evalBefore.lines[0]?.score} />
          </div>
        ) : null}
      </div>
      <div className="gr-km-delta">
        Eval <b>{formatScore(analysis.evalBefore.lines[0]?.score)}</b> → <b>{formatScore(analysis.evalAfter.lines[0]?.score)}</b>
        <span className="gr-km-wc">
          {' '}
          · {km.color === 'w' ? 'White' : 'Black'}&apos;s winning chances {Math.round(km.winChanceBefore)}% → {Math.round(km.winChanceAfter)}%
        </span>
      </div>
    </>
  );
}

function capitalize(t: string): string {
  return t ? t[0].toUpperCase() + t.slice(1) : t;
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
  } else if (exploring.line) {
    title = exploring.line.kind === 'best' ? 'Best line' : 'Played line';
    text = exploring.line.text || (exploring.line.from ? `Starting ${exploring.line.from}.` : 'Start of the line.');
    titleCls = exploring.line.kind === 'best' ? 'best' : null;
  } else {
    title = 'Exploring';
    text = exploring.sans.length ? `Your line: ${exploring.sans.join(' ')}` : 'Drag pieces to explore.';
  }
  return (
    <>
      <div className="gr-bubble-head" style={titleCls ? { color: classificationColor(titleCls) } : undefined}>
        {titleCls ? <ClassificationIcon classification={titleCls} size={26} /> : null}
        <span className="gr-headline">{title}</span>
        {!retry || retry.status === 'correct' ? (
          <EvalChip score={exploring.line?.score ?? score} loading={exploring.loading && !exploring.line?.score} />
        ) : null}
      </div>
      <div className="gr-bubble-text">{text}</div>
      {!retry && !exploring.line && exploring.bestLine.length > 0 ? (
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
 *  - move-by-move: gray "Best line" / "Retry" + big green "Next";
 *  - exploring: "Show solution" (retry) + green "Back to game".
 */
export function CoachActions(props: CoachPanelProps) {
  const { analysis, exploring } = props;
  if (exploring) {
    const retry = exploring.retry;
    return (
      <div className="gr-actions">
        {retry && retry.status !== 'correct' ? (
          <button type="button" className="gr-btn gr-btn-gray" onClick={props.onShowSolution}>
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
          {props.nextLabel ?? 'Start Review'}
        </button>
      </div>
    );
  }
  const retryable = RETRYABLE.has(analysis.classification);
  return (
    <div className="gr-actions">
      {props.onShowBestLine ? (
        <button type="button" className="gr-btn gr-btn-gray" onClick={props.onShowBestLine} title="Step through the best line on the board">
          <IconStar /> Best line
        </button>
      ) : null}
      {retryable ? (
        <button type="button" className="gr-btn gr-btn-gray" onClick={props.onRetry} title="Retry this move">
          <IconRetry /> Retry
        </button>
      ) : null}
      {props.hasNext ? (
        <button type="button" className="gr-btn gr-btn-green gr-btn-next" onClick={props.onNext}>
          {props.nextLabel ?? 'Next'} <IconChevronRight size={22} />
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
