import { useMemo, useRef, useState } from 'react';
import { whiteWinChance } from '../analysis';
import type { Classification, GameReview } from '../types';
import { classificationColor, classificationLabel } from './classificationMeta';
import { formatScore, numFor } from './chessUtils';
import './panel.css';

interface Props {
  review: GameReview;
  ply: number;
  onSelect: (ply: number) => void;
  /** Plies of key moments: drawn as bigger dots; clicking one calls `onSelectMoment`. */
  moments?: number[];
  onSelectMoment?: (ply: number) => void;
}

const MARKED: Classification[] = ['brilliant', 'great', 'miss', 'mistake', 'blunder'];
const W = 600;
const H = 90;

/** Area chart of White's winning chances over the game. Click to jump to a ply. */
export function EvalGraph({ review, ply, onSelect, moments, onSelectMoment }: Props) {
  const momentSet = useMemo(() => new Set(moments ?? []), [moments]);
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const total = review.moves.length;

  const points = useMemo(() => {
    const evals = [review.initialEval, ...review.moves.map((m) => m.evalAfter)];
    return evals.map((ev, i) => {
      // whiteWinChance is terminal-aware (a delivered checkmate counts as 100/0, not 50).
      const wc = ev ? whiteWinChance(ev) : 50;
      return { x: total === 0 ? 0 : (i / total) * W, y: H - (wc / 100) * H, score: ev?.lines[0]?.score };
    });
  }, [review, total]);

  const areaPath = useMemo(() => {
    if (points.length === 0) return '';
    let d = `M0,${H} `;
    for (const p of points) d += `L${p.x.toFixed(2)},${p.y.toFixed(2)} `;
    d += `L${W},${points[points.length - 1].y.toFixed(2)} L${W},${H} Z`;
    return d;
  }, [points]);

  const plyFromEvent = (clientX: number): number => {
    const svg = svgRef.current;
    if (!svg || total === 0) return 0;
    const r = svg.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    return Math.round(frac * total);
  };

  const cur = points[Math.min(ply, points.length - 1)];
  const hov = hover !== null ? points[hover] : null;
  const hovMove = hover !== null && hover > 0 ? review.moves[hover - 1] : null;

  return (
    <div className="gr-graph">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        onClick={(e) => onSelect(plyFromEvent(e.clientX))}
        onMouseMove={(e) => setHover(plyFromEvent(e.clientX))}
        onMouseLeave={() => setHover(null)}
        role="img"
        aria-label="Evaluation graph"
      >
        <rect x={0} y={0} width={W} height={H} className="gr-eg-bg" />
        <path d={areaPath} className="gr-eg-area" />
        <line x1={0} x2={W} y1={H / 2} y2={H / 2} className="gr-eg-mid" />
        {hov ? <line x1={hov.x} x2={hov.x} y1={0} y2={H} className="gr-eg-hover" /> : null}
        {cur ? <line x1={cur.x} x2={cur.x} y1={0} y2={H} className="gr-eg-cursor" /> : null}
      </svg>
      {/* dots drawn in HTML so they stay round despite the non-uniform SVG scaling */}
      <div className="gr-eg-dots">
        {review.moves.map((m, i) => {
          const isMoment = momentSet.has(i + 1);
          if (!isMoment && !MARKED.includes(m.classification)) return null;
          const p = points[i + 1];
          return (
            <span
              key={i}
              className={`gr-eg-dot${isMoment ? ' gr-eg-dot-km' : ''}`}
              title={`${isMoment ? 'Key moment: ' : ''}${m.move.san} — ${classificationLabel(m.classification)}`}
              style={{ left: `${(p.x / W) * 100}%`, top: `${(p.y / H) * 100}%`, background: classificationColor(m.classification) }}
              onClick={(e) => {
                e.stopPropagation();
                if (isMoment && onSelectMoment) onSelectMoment(i + 1);
                else onSelect(i + 1);
              }}
              data-ply={i + 1}
            />
          );
        })}
        {cur ? <span className="gr-eg-dot gr-eg-dot-current" style={{ left: `${(cur.x / W) * 100}%`, top: `${(cur.y / H) * 100}%` }} /> : null}
      </div>
      {hov && hover !== null ? (
        <div className="gr-eg-tooltip" style={{ left: `${(hov.x / W) * 100}%` }}>
          {hovMove ? `${numFor(hovMove)}${hovMove.move.color === 'w' ? '.' : '...'} ${hovMove.move.san}` : 'Start'}{' '}
          <b>{formatScore(hov.score)}</b>
        </div>
      ) : null}
    </div>
  );
}
