import { useEffect, useState } from 'react';

type Profile = { avatar?: string; countryCode?: string; title?: string };
type ProfileModule = { fetchPlayerProfile?: (username: string) => Promise<Profile> };

// Loaded lazily and only if the module exists (glob resolves to {} otherwise), so this file never
// hard-depends on src/import/profile.ts.
const loaders = import.meta.glob<ProfileModule>('../../import/profile.ts');
const cache = new Map<string, Promise<string | undefined>>();

function loadAvatar(username: string): Promise<string | undefined> {
  const key = username.toLowerCase();
  let p = cache.get(key);
  if (!p) {
    const load = Object.values(loaders)[0];
    p = load
      ? load()
          .then((m): Promise<Profile> | Profile => (m.fetchPlayerProfile ? m.fetchPlayerProfile(username) : {}))
          .then((pr) => pr?.avatar)
          .catch(() => undefined)
      : Promise.resolve(undefined);
    cache.set(key, p);
  }
  return p;
}

/** Avatar URL for a player: the explicit override if given, else the chess.com profile avatar (if any). */
export function usePlayerAvatar(username: string | undefined, override?: string): string | undefined {
  const [fetched, setFetched] = useState<{ name: string; url?: string } | null>(null);
  const name = (username ?? '').trim();
  const valid = !override && /^[A-Za-z0-9_-]{3,25}$/.test(name);
  useEffect(() => {
    if (!valid) return;
    let alive = true;
    void loadAvatar(name).then((url) => {
      if (alive) setFetched({ name, url });
    });
    return () => {
      alive = false;
    };
  }, [name, valid]);
  if (override) return override;
  return fetched && fetched.name === name ? fetched.url : undefined;
}
