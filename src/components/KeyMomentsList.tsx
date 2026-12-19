import type { KeyMoment } from '../analysis/keyMoments';
import { ClassificationIcon } from './ClassificationIcon';
import { classificationColor } from './classificationMeta';
import './panel.css';

interface Props {
  moments: KeyMoment[];
  /** Ply of the moment being reviewed (highlighted). */
  activePly?: number;
  onSelect: (m: KeyMoment) => void;
  /** "Only my moves" filter; the toggle is shown only when `onlyMine` is defined. */
  onlyMine?: boolean;
  onToggleOnlyMine?: () => void;
  /** Whose games these are (for the filter label). */
  myName?: string;
  compact?: boolean;
}

/** Swing (win% points) that fills the bar completely. */
const FULL_SWING = 50;

/** "Key Moments" section: one card per turning point with icon, move, short title and swing bar. */
export function KeyMomentsList({ moments, activePly, onSelect, onlyMine, onToggleOnlyMine, myName, compact }: Props) {
  return (
    <section className={`gr-km${compact ? ' compact' : ''}`} aria-label="Key moments">
      <div className="gr-km-head">
        <h3 className="gr-km-title">Key Moments</h3>
        <span className="gr-km-count">{moments.length}</span>
        {onlyMine !== undefined && onToggleOnlyMine ? (
          <label className="gr-km-filter" title={myName ? `Only moves by ${myName}` : undefined}>
            <input type="checkbox" checked={onlyMine} onChange={onToggleOnlyMine} />
            <span className="gr-km-switch" aria-hidden />
            Only my moves
          </label>
        ) : null}
      </div>
      {moments.length === 0 ? (
        <div className="gr-km-empty">No turning points{onlyMine ? ' in your moves' : ''} — a clean game!</div>
      ) : (
        <ol className="gr-km-list">
          {moments.map((m) => {
            const color = classificationColor(m.classification);
            const pct = Math.max(4, Math.min(100, (m.swing / FULL_SWING) * 100));
            return (
              <li key={m.ply}>
                <button
                  type="button"
                  className={`gr-km-card${activePly === m.ply ? ' active' : ''} ${m.kind}`}
                  onClick={() => onSelect(m)}
                  title={m.title}
                >
                  <ClassificationIcon classification={m.classification} size={compact ? 20 : 24} />
                  <span className="gr-km-move">
                    {m.moveLabel} {m.san}
                  </span>
                  <span className="gr-km-sum">{m.reason}</span>
                  <span className="gr-km-swing" aria-label={`${m.kind === 'good-find' ? '+' : '−'}${Math.round(m.swing)} win%`}>
                    <span className="gr-km-bar" style={{ width: `${pct}%`, background: color }} />
                  </span>
                  <span className="gr-km-pts" style={{ color }}>
                    {m.kind === 'good-find' ? '+' : '−'}
                    {Math.round(m.swing)}%
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
