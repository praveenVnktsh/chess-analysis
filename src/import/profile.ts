// Public chess.com player profile lookup (avatar, country flag, title) for the player plates.
// https://api.chess.com/pub/player/{username} is CORS-enabled, so this runs straight from the browser.
// In the dev server it goes through the /chesscom-api proxy (see vite.config.ts), because
// Cloudflare sometimes rejects localhost browser requests without CORS headers.

import { CHESSCOM_API_BASE } from './chesscom';

function profileApiBase(): string {
  const inBrowser = typeof window !== 'undefined';
  if (inBrowser && import.meta.env?.DEV) {
    const base = (import.meta.env.BASE_URL ?? '/').replace(/\/?$/, '/');
    return `${base}chesscom-api/pub`;
  }
  return CHESSCOM_API_BASE;
}

export interface PlayerProfile {
  avatar?: string;
  /** ISO-3166 alpha-2 code (uppercase), only when it maps to a real flag. */
  countryCode?: string;
  /** Chess title, e.g. "GM", "IM", "WFM". */
  title?: string;
}

const TTL_MS = 24 * 60 * 60 * 1000;
const STORAGE_PREFIX = 'chesscom-profile:';

/** chess.com usernames: 3-25 chars of letters, digits, underscore or dash. */
const USERNAME_RE = /^[A-Za-z0-9_-]{3,25}$/;

/** Names the app itself uses for local / AI players; never looked up on chess.com. */
const LOCAL_NAMES = new Set(['you', 'maia', 'white', 'black', 'stockfish', 'computer', 'engine', 'anonymous', '?']);

/** True when `name` could plausibly be a chess.com account worth looking up. */
export function isLookupableUsername(name: string | undefined | null): name is string {
  if (!name) return false;
  const n = name.trim();
  return USERNAME_RE.test(n) && !LOCAL_NAMES.has(n.toLowerCase());
}

/**
 * Pull the 2-letter country code out of a chess.com country URL
 * ("https://api.chess.com/pub/country/US" -> "US"). Returns undefined for anything else.
 */
export function countryCodeFromUrl(url: string | undefined | null): string | undefined {
  if (!url) return undefined;
  const m = /\/country\/([A-Za-z]{2})\/?$/.exec(url.trim());
  return m ? m[1].toUpperCase() : undefined;
}

/**
 * Convert an ISO-3166 alpha-2 code to a flag emoji (regional indicator pair).
 * chess.com pseudo-codes (XA Canary Islands, XB Basque, XC Catalonia, XE England, XG Galicia,
 * XK Kosovo, XS Scotland, XW Wales, XX International, ...) have no regional-indicator flag,
 * so every X? code yields undefined, as does anything that is not two letters.
 */
export function flagEmoji(code: string | undefined | null): string | undefined {
  if (!code) return undefined;
  const c = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(c) || c.startsWith('X')) return undefined;
  const A = 0x1f1e6;
  return String.fromCodePoint(A + c.charCodeAt(0) - 65, A + c.charCodeAt(1) - 65);
}

/** Map the raw API JSON to a PlayerProfile. */
export function parseProfile(json: unknown): PlayerProfile {
  const j = (json ?? {}) as Record<string, unknown>;
  const out: PlayerProfile = {};
  if (typeof j.avatar === 'string' && /^https:\/\//.test(j.avatar)) out.avatar = j.avatar;
  const cc = countryCodeFromUrl(typeof j.country === 'string' ? j.country : undefined);
  if (cc && flagEmoji(cc)) out.countryCode = cc;
  if (typeof j.title === 'string' && /^[A-Z]{1,4}$/.test(j.title)) out.title = j.title;
  return out;
}

interface CacheEntry {
  at: number;
  profile: PlayerProfile;
}

const memory = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<PlayerProfile>>();

function storage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

function readCache(key: string, now: number): PlayerProfile | undefined {
  const mem = memory.get(key);
  if (mem && now - mem.at < TTL_MS) return mem.profile;
  const ls = storage();
  if (!ls) return undefined;
  try {
    const raw = ls.getItem(STORAGE_PREFIX + key);
    if (!raw) return undefined;
    const entry = JSON.parse(raw) as CacheEntry;
    if (typeof entry?.at !== 'number' || now - entry.at >= TTL_MS) {
      ls.removeItem(STORAGE_PREFIX + key);
      return undefined;
    }
    memory.set(key, entry);
    return entry.profile;
  } catch {
    return undefined;
  }
}

function writeCache(key: string, profile: PlayerProfile, now: number) {
  const entry: CacheEntry = { at: now, profile };
  memory.set(key, entry);
  try {
    storage()?.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Quota or private mode: the in-memory cache still works.
  }
}

/** Synchronous cache peek, so a plate can render the avatar on first paint when known. */
export function getCachedProfile(username: string): PlayerProfile | undefined {
  if (!isLookupableUsername(username)) return undefined;
  return readCache(username.trim().toLowerCase(), Date.now());
}

/**
 * Fetch a chess.com player's public profile. Never throws: unknown users, invalid names and
 * network failures resolve to `{}`. Results (including misses for 404s) are cached in memory
 * and localStorage for 24h; network errors are not cached so a later retry can succeed.
 */
export async function fetchPlayerProfile(username: string): Promise<PlayerProfile> {
  if (!isLookupableUsername(username)) return {};
  const key = username.trim().toLowerCase();
  const cached = readCache(key, Date.now());
  if (cached) return cached;
  const pending = inflight.get(key);
  if (pending) return pending;
  const p = (async () => {
    try {
      const res = await fetch(`${profileApiBase()}/player/${encodeURIComponent(key)}`, {
        headers: { Accept: 'application/json' },
      });
      if (res.status === 404 || res.status === 410) {
        writeCache(key, {}, Date.now());
        return {};
      }
      if (!res.ok) return {};
      const profile = parseProfile(await res.json());
      writeCache(key, profile, Date.now());
      return profile;
    } catch {
      return {};
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

/** Test helper: drop the in-memory cache (localStorage is left alone). */
export function _clearProfileMemoryCache() {
  memory.clear();
  inflight.clear();
}
