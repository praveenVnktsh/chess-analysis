import type { Classification, GameReview } from '../types';
import { ClassificationIcon } from './ClassificationIcon';
import { classificationColor, classificationLabel } from './classificationMeta';

interface Props {
  review: GameReview;
}

const ROWS: Classification[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];

/** Accuracy, per-classification counts, game-rating estimate and opening for both players. */
export function ReviewSummary({ review }: Props) {
  const { headers } = review.game;
  const w = review.white;
  const b = review.black;
  return (
    <div className="summary">
      <div className="summary-players">
        <span />
        <div className="sp-name" title={headers.white}>{headers.white || 'White'}</div>
        <div className="sp-name" title={headers.black}>{headers.black || 'Black'}</div>
      </div>
      <div className="summary-accuracy">
        <span className="sa-label">Accuracy</span>
        <div className="acc-box acc-white">{fmtAcc(w.accuracy)}</div>
        <div className="acc-box acc-black">{fmtAcc(b.accuracy)}</div>
      </div>
      <div className="summary-table">
        {ROWS.map((c) => {
          const wc = w.counts[c] ?? 0;
          const bc = b.counts[c] ?? 0;
          const color = classificationColor(c);
          return (
            <div className={`st-row${wc + bc === 0 ? ' zero' : ''}`} key={c}>
              <span className="st-label">{classificationLabel(c)}</span>
              <span className="st-count" style={{ color: wc ? color : undefined }}>{wc}</span>
              <ClassificationIcon classification={c} size={20} />
              <span className="st-count" style={{ color: bc ? color : undefined }}>{bc}</span>
            </div>
          );
        })}
      </div>
      <div className="summary-rating">
        <span className="sa-label">Game Rating</span>
        <div className="rating-box">{Math.round(w.estimatedRating)}</div>
        <div className="rating-box">{Math.round(b.estimatedRating)}</div>
      </div>
      {review.opening ? (
        <div className="summary-opening">
          <span className="eco">{review.opening.eco}</span>
          <span className="op-name">{review.opening.name}</span>
        </div>
      ) : null}
    </div>
  );
}

function fmtAcc(a: number): string {
  if (!Number.isFinite(a)) return '–';
  return a.toFixed(1);
}
