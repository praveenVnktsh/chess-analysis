import { useState } from 'react';
import type { GameReview } from '../types';
import { ClassificationIcon } from './ClassificationIcon';
import { SUMMARY_ROWS, classificationColor, classificationLabel } from './classificationMeta';
import { IconUser } from './coach/icons';
import { usePlayerAvatar } from './coach/usePlayerAvatar';
import './panel.css';

interface Props {
  review: GameReview;
  /** Avatar URLs; when omitted they are looked up from chess.com (if the profile module is available). */
  whiteAvatar?: string;
  blackAvatar?: string;
}

/** chess.com-style report table: players, accuracy, per-classification counts, game rating and opening. */
export function ReviewSummary({ review, whiteAvatar, blackAvatar }: Props) {
  const { headers } = review.game;
  const w = review.white;
  const b = review.black;
  const wAv = usePlayerAvatar(headers.white, whiteAvatar);
  const bAv = usePlayerAvatar(headers.black, blackAvatar);
  return (
    <div className="gr-summary">
      <div className="gr-sum-row gr-sum-players">
        <span className="gr-sum-label">Players</span>
        <Avatar url={wAv} name={headers.white || 'White'} white />
        <span />
        <Avatar url={bAv} name={headers.black || 'Black'} />
      </div>
      <div className="gr-sum-row">
        <span className="gr-sum-label">Accuracy</span>
        <div className="gr-score-box white">{fmtAcc(w.accuracy)}</div>
        <span />
        <div className="gr-score-box black">{fmtAcc(b.accuracy)}</div>
      </div>
      <div className="gr-sum-divider" />
      {SUMMARY_ROWS.map((c) => {
        const color = classificationColor(c);
        return (
          <div className="gr-sum-row gr-sum-cls" key={c}>
            <span className="gr-sum-label">{classificationLabel(c)}</span>
            <span className="gr-sum-count" style={{ color }}>{w.counts[c] ?? 0}</span>
            <ClassificationIcon classification={c} size={24} />
            <span className="gr-sum-count" style={{ color }}>{b.counts[c] ?? 0}</span>
          </div>
        );
      })}
      <div className="gr-sum-divider" />
      <div className="gr-sum-row">
        <span className="gr-sum-label">Game Rating</span>
        <div className="gr-score-box white">{fmtRating(w.estimatedRating)}</div>
        <span />
        <div className="gr-score-box black">{fmtRating(b.estimatedRating)}</div>
      </div>
      {review.opening ? (
        <div className="gr-sum-row gr-sum-opening">
          <span className="gr-sum-label">Opening</span>
          <span className="gr-sum-opening-name" title={`${review.opening.eco} ${review.opening.name}`}>
            {review.opening.name}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function Avatar({ url, name, white }: { url?: string; name: string; white?: boolean }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <div className="gr-sum-player" title={name}>
      <span className="gr-sum-pname">{name}</span>
      <span className={`gr-sum-avatar${white ? ' white' : ''}`}>
        {url && broken !== url ? (
          <img src={url} alt="" width={56} height={56} referrerPolicy="no-referrer" onError={() => setBroken(url)} />
        ) : (
          <IconUser size={56} />
        )}
      </span>
    </div>
  );
}

function fmtAcc(a: number): string {
  if (!Number.isFinite(a)) return '–';
  return a.toFixed(1);
}

function fmtRating(r: number): string {
  if (!Number.isFinite(r)) return '–';
  return String(Math.round(r));
}
