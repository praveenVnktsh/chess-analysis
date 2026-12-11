import { useEffect, useRef, useState } from 'react';
import { useSettings } from '../hooks/useSettings';

function GearIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden>
      <path
        fill="currentColor"
        d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L14.9 3h-4l-.4 2.9c-.6.25-1.2.6-1.7 1l-2.5-1-2 3.5L6.4 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.75 1.7 1l.4 2.9h4l.4-2.9c.6-.25 1.2-.6 1.7-1l2.5 1 2-3.5zM12.9 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"
      />
    </svg>
  );
}

/** Sidebar gear popover for the shared settings: your rating, the coach's rating and the eval bar (persisted). */
export function SettingsMenu() {
  const [settings, update] = useSettings();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const row = (label: string, key: 'userElo' | 'coachElo', min: number, max: number, help: string) => (
    <label className="sm-row" title={help}>
      <span className="sm-label">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={50}
        value={settings[key]}
        onChange={(e) => update({ [key]: Number(e.target.value) })}
        aria-label={label}
      />
      <span className="setup-val">{settings[key]}</span>
    </label>
  );

  return (
    <div className="settings-menu" ref={ref}>
      <button
        type="button"
        className={`side-nav-btn sm-btn${open ? ' active' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        title={`Settings — You ${settings.userElo} · Coach ${settings.coachElo}`}
      >
        <GearIcon />
        <span>Settings</span>
      </button>
      {open ? (
        <div className="sm-pop" role="dialog" aria-label="Settings">
          <div className="sm-title">Settings</div>
          {row('Your rating', 'userElo', 600, 2500, 'Used to show how likely your moves are at your level')}
          {row('Coach rating', 'coachElo', 1100, 2500, 'Rating of the human-like coach (Maia) suggestions')}
          <label className="sm-toggle" title="Show the Stockfish evaluation bar">
            <span className="sm-label">Eval bar</span>
            <input
              type="checkbox"
              checked={settings.showEvalBar}
              onChange={(e) => update({ showEvalBar: e.target.checked })}
            />
            <span className="sm-switch" aria-hidden />
          </label>
          <p className="hint">Maia ratings are on the Lichess scale, which does not map exactly onto chess.com ratings.</p>
        </div>
      ) : null}
    </div>
  );
}
