import type { Score } from '../types';
import { formatScore } from './chessUtils';
import './panel.css';

export type LineKind = 'best' | 'played';

export interface BestLinePanelProps {
  /** Position the lines start from. */
  startFen: string;
  /** e.g. "after 35... Kf8" — where the line starts, shown in the header. */
  startLabel?: string;
  bestSans: string[];
  playedSans: string[];
  /** Engine eval (white POV) of the best line, from the review. */
  bestScore?: Score;
  /** Line mode state, or null when the board shows the game. */
  active: null | {
    kind: LineKind;
    /** -1 = start position, i = after the i-th line move. */
    cursor: number;
    /** Eval of the position on the board (live engine for the best line). */
    score?: Score;
    loading?: boolean;
  };
  /** Enter line mode (or switch line) at `cursor`. */
  onShow: (kind: LineKind, cursor: number) => void;
  onStep: (delta: -1 | 1) => void;
  onExit: () => void;
}

/** Move-number tokens for a SAN line starting at `fen`. */
function numbered(fen: string, sans: string[]): { num?: string; san: string }[] {
  const parts = fen.split(' ');
  let n = Number(parts[5]) || 1;
  let turn: 'w' | 'b' = parts[1] === 'b' ? 'b' : 'w';
  return sans.map((san, i) => {
    const num = turn === 'w' ? `${n}.` : i === 0 ? `${n}...` : undefined;
    if (turn === 'b') n++;
    turn = turn === 'w' ? 'b' : 'w';
    return { num, san };
  });
}

/**
 * "Best line" box: the engine's principal variation as SAN chips with move numbers. "Show best line"
 * plays it on the board; ◀ ▶ (and ← →) step through it, chips jump, and "Played line" switches to
 * what actually happened in the game over the same stretch.
 */
export function BestLinePanel(props: BestLinePanelProps) {
  const { active, startFen } = props;
  const kind: LineKind = active?.kind ?? 'best';
  const sans = kind === 'best' ? props.bestSans : props.playedSans;
  if (props.bestSans.length === 0 && props.playedSans.length === 0) return null;
  const tokens = numbered(startFen, sans);
  const cursor = active?.cursor ?? -1;
  const score = active ? (active.score ?? (kind === 'best' ? props.bestScore : undefined)) : props.bestScore;

  return (
    <div className={`gr-line${active ? ' on' : ''}`} data-testid="best-line">
      <div className="gr-line-head">
        <div className="gr-line-tabs" role="tablist" aria-label="Line">
          <button
            type="button"
            role="tab"
            aria-selected={kind === 'best'}
            className={`gr-line-tab${kind === 'best' ? ' sel' : ''}`}
            onClick={() => (active ? props.onShow('best', Math.min(cursor, props.bestSans.length - 1)) : undefined)}
            disabled={!active && kind === 'best'}
          >
            Best line
          </button>
          {props.playedSans.length > 0 ? (
            <button
              type="button"
              role="tab"
              aria-selected={kind === 'played'}
              className={`gr-line-tab${kind === 'played' ? ' sel' : ''}`}
              title="Compare with what was played in the game"
              onClick={() => props.onShow('played', Math.min(cursor, props.playedSans.length - 1))}
            >
              Played line
            </button>
          ) : null}
        </div>
        {props.startLabel ? <span className="gr-line-from">{props.startLabel}</span> : null}
        <span className={`gr-eval-chip ${scoreClass(score)}`} title="Evaluation">
          {active?.loading && !active.score && kind === 'best' ? '…' : formatScore(score)}
        </span>
      </div>
      <div className="gr-line-moves">
        {tokens.map((t, i) => (
          <span key={i} className="gr-line-tok">
            {t.num ? <span className="gr-line-num">{t.num}</span> : null}
            <button
              type="button"
              className={`gr-pv-mv${active && i === cursor ? ' active' : ''}${active && i < cursor ? ' seen' : ''}`}
              onClick={() => props.onShow(kind, i)}
            >
              {t.san}
            </button>
          </span>
        ))}
      </div>
      <div className="gr-line-ctrl">
        {active ? (
          <>
            <button type="button" className="gr-line-btn" onClick={() => props.onStep(-1)} disabled={cursor < 0} aria-label="Previous line move" title="Previous (←)">
              ◀
            </button>
            <span className="gr-line-pos">
              {cursor + 1}/{sans.length}
            </span>
            <button
              type="button"
              className="gr-line-btn"
              onClick={() => props.onStep(1)}
              disabled={cursor >= sans.length - 1}
              aria-label="Next line move"
              title="Next (→)"
            >
              ▶
            </button>
            <button type="button" className="gr-line-exit" onClick={props.onExit}>
              Back to game
            </button>
          </>
        ) : (
          <button type="button" className="gr-line-show" onClick={() => props.onShow('best', -1)} disabled={props.bestSans.length === 0}>
            Show best line
          </button>
        )}
      </div>
    </div>
  );
}

function scoreClass(score: Score | undefined): string {
  if (!score) return 'even';
  if (score.type === 'mate' && score.value === 0) return 'even';
  return score.value > 0 ? 'white-adv' : score.value < 0 ? 'black-adv' : 'even';
}
