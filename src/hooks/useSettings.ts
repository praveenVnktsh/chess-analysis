import { useCallback, useEffect, useState } from 'react';

/** App-wide user preferences, persisted to localStorage. Shared by Play and Review modes. */
export interface Settings {
  /** The user's own rating (used to condition human-like models on "your level"). */
  userElo: number;
  /** Rating of the human-like coach / "strong human move" suggestions. */
  coachElo: number;
  /** Show the Stockfish evaluation bar next to the board. */
  showEvalBar: boolean;
  /** Play mode: rating of the Maia opponent. */
  opponentElo: number;
  /** Play mode: how Maia picks its move ('sample' = human-like, 'best' = its most likely move). */
  maiaPick: 'sample' | 'best';
  /** Play mode: sampling temperature (1 = human move distribution, lower = more predictable). */
  maiaTemperature: number;
}

export const DEFAULT_SETTINGS: Settings = {
  userElo: 1100,
  coachElo: 1800,
  showEvalBar: true,
  opponentElo: 1800,
  maiaPick: 'sample',
  maiaTemperature: 1,
};
const KEY = 'chess-coach:settings';
const EVENT = 'chess-coach:settings-changed';

function read(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const v = JSON.parse(raw) as Partial<Settings>;
    return {
      userElo: Number.isFinite(v.userElo) ? Number(v.userElo) : DEFAULT_SETTINGS.userElo,
      coachElo: Number.isFinite(v.coachElo) ? Number(v.coachElo) : DEFAULT_SETTINGS.coachElo,
      showEvalBar: typeof v.showEvalBar === 'boolean' ? v.showEvalBar : DEFAULT_SETTINGS.showEvalBar,
      opponentElo: Number.isFinite(v.opponentElo) ? Number(v.opponentElo) : DEFAULT_SETTINGS.opponentElo,
      maiaPick: v.maiaPick === 'best' || v.maiaPick === 'sample' ? v.maiaPick : DEFAULT_SETTINGS.maiaPick,
      maiaTemperature:
        Number.isFinite(v.maiaTemperature) && Number(v.maiaTemperature) > 0 ? Number(v.maiaTemperature) : DEFAULT_SETTINGS.maiaTemperature,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Read/update persisted settings; every component using this hook stays in sync. */
export function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const [settings, setSettings] = useState<Settings>(read);

  useEffect(() => {
    const sync = () => setSettings(read());
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    const next = { ...read(), ...patch };
    localStorage.setItem(KEY, JSON.stringify(next));
    setSettings(next);
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return [settings, update];
}
