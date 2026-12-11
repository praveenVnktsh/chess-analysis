import { ensureMaia, useMaiaLoad } from '../hooks/useMaia';

function mb(bytes: number): string {
  return (bytes / 1e6).toFixed(1);
}

/**
 * Shows the Maia model download progress (first use ~45 MB, then served from the browser cache)
 * and errors with a retry button. Renders nothing once the model is ready or before it is requested.
 */
export function MaiaStatus({ compact = false }: { compact?: boolean }) {
  const s = useMaiaLoad();
  if (s.status === 'ready' || s.status === 'idle') return null;
  if (s.status === 'error') {
    return (
      <div className="maia-status error-box">
        <span>Could not load the human-like model: {s.error}</span>
        <button type="button" className="btn small" onClick={() => void ensureMaia().catch(() => undefined)}>
          Retry
        </button>
      </div>
    );
  }
  const pct = s.total > 0 ? Math.min(100, (s.loaded / s.total) * 100) : 0;
  return (
    <div className={`maia-status${compact ? ' compact' : ''}`} role="status">
      <div className="maia-status-text">
        {s.total > 0 && s.loaded < s.total
          ? `Downloading human-like model (Maia)… ${mb(s.loaded)} / ${mb(s.total)} MB`
          : 'Preparing human-like model (Maia)…'}
      </div>
      <div className="progress">
        <div className="progress-fill" style={{ width: `${s.total > 0 ? pct : 100}%` }} />
      </div>
      {!compact ? <div className="hint">One-time download; it is cached by your browser afterwards.</div> : null}
    </div>
  );
}
