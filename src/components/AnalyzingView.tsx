import type { ParsedGame } from '../types';

interface Props {
  game: ParsedGame;
  done: number;
  total: number;
  depth: number;
  status: string;
  onCancel: () => void;
}

/** Progress screen shown while Stockfish reviews every position. */
export function AnalyzingView({ game, done, total, depth, status, onCancel }: Props) {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const h = game.headers;
  return (
    <div className="analyzing">
      <div className="an-card">
        <div className="an-spinner" aria-hidden>★</div>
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
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
