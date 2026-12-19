import { useCallback, useEffect, useState } from 'react';

/** App-wide user preferences, persisted to localStorage. */
export interface Settings {
  /** Show the Stockfish evaluation bar next to the board. */
  showEvalBar: boolean;
  /**
   * Your chess.com username ('' = not set). Used to put your side at the bottom of the board
   * and to tell which key moments are yours.
   */
  username: string;
}

export const DEFAULT_SETTINGS: Settings = {
  showEvalBar: true,
  username: '',
};
const KEY = 'chess-coach:settings';
/** The username lives under the key the Load panel already uses, so both stay in sync. */
export const USERNAME_KEY = 'game-review:username';
const EVENT = 'chess-coach:settings-changed';

function read(): Settings {
  let showEvalBar = DEFAULT_SETTINGS.showEvalBar;
  try {
    const raw = localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
    if (typeof v.showEvalBar === 'boolean') showEvalBar = v.showEvalBar;
  } catch {
    // corrupt settings: keep the defaults
  }
  const username = (localStorage.getItem(USERNAME_KEY) ?? '').trim();
  return { showEvalBar, username };
}

/** True when `name` is the configured username (case-insensitive). */
export function isMe(settings: Settings, name: string | undefined): boolean {
  return !!settings.username && !!name && name.trim().toLowerCase() === settings.username.toLowerCase();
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
    localStorage.setItem(KEY, JSON.stringify({ showEvalBar: next.showEvalBar }));
    const u = next.username.trim();
    if (u) localStorage.setItem(USERNAME_KEY, u);
    else localStorage.removeItem(USERNAME_KEY);
    setSettings({ ...next, username: u });
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return [settings, update];
}
