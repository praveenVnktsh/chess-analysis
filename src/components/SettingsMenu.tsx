import { useEffect, useRef, useState } from 'react';
import { useSettings } from '../hooks/useSettings';

/** Top-bar popover for the shared ratings: your rating and the coach's rating (persisted). */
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
      <button type="button" className="sm-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        You {settings.userElo} · Coach {settings.coachElo} ▾
      </button>
      {open ? (
        <div className="sm-pop">
          {row('Your rating', 'userElo', 600, 2500, 'Used to show how likely your moves are at your level')}
          {row('Coach rating', 'coachElo', 1100, 2500, 'Rating of the human-like coach (Maia) suggestions')}
          <p className="hint">Maia ratings are on the Lichess scale, which does not map exactly onto chess.com ratings.</p>
        </div>
      ) : null}
    </div>
  );
}
