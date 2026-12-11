import type { ParsedGame } from '../types';
import './AnalyzingView.css';

interface Props {
  game: ParsedGame;
  done: number;
  total: number;
  depth: number;
  status: string;
  onCancel: () => void;
}

/** Progress shown in the Game Review panel while Stockfish reviews every position. */
export function AnalyzingView({ game, done, total, depth, status, onCancel }: Props) {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const h = game.headers;
  return (
    <div className="analyzing">
      <div className="an-card">
        <div className="an-spinner" aria-hidden>
          <svg width="64" height="64" viewBox="0 0 32 32">
            <circle cx="16" cy="16" r="16" fill="#81b64c" />
            <path d="M16 6.5l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L16 20.9 10.3 24l1.2-6.4-4.7-4.4 6.4-.8z" fill="#fff" />
          </svg>
        </div>
        <h2>Reviewing game…</h2>
        <div className="an-players">
          <span>
            <span className="dot dot-w" /> {h.white}
            {h.whiteElo ? ` (${h.whiteElo})` : ''}
          </span>
          <span className="vs">vs</span>
          <span>
            <span className="dot dot-b" /> {h.black}
            {h.blackElo ? ` (${h.blackElo})` : ''}
          </span>
        </div>
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="an-status">
          {status || (total > 0 ? `Analyzing position ${Math.min(done, total)} of ${total}` : 'Starting engine…')} · depth {depth} · {pct}%
        </div>
        <button type="button" className="btn an-cancel" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
