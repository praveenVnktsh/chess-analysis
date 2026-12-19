import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  _clearProfileMemoryCache,
  countryCodeFromUrl,
  fetchPlayerProfile,
  flagEmoji,
  getCachedProfile,
  isLookupableUsername,
  parseProfile,
} from './profile';

describe('countryCodeFromUrl', () => {
  it('extracts the trailing 2-letter code', () => {
    expect(countryCodeFromUrl('https://api.chess.com/pub/country/US')).toBe('US');
    expect(countryCodeFromUrl('https://api.chess.com/pub/country/in/')).toBe('IN');
    expect(countryCodeFromUrl('https://api.chess.com/pub/country/XE')).toBe('XE');
  });
  it('rejects anything else', () => {
    expect(countryCodeFromUrl(undefined)).toBeUndefined();
    expect(countryCodeFromUrl('')).toBeUndefined();
    expect(countryCodeFromUrl('https://api.chess.com/pub/country/USA')).toBeUndefined();
    expect(countryCodeFromUrl('https://api.chess.com/pub/player/us')).toBeUndefined();
  });
});

describe('flagEmoji', () => {
  it('builds regional indicator pairs', () => {
    expect(flagEmoji('US')).toBe('\u{1F1FA}\u{1F1F8}');
    expect(flagEmoji('in')).toBe('\u{1F1EE}\u{1F1F3}');
    expect(flagEmoji('NO')).toBe('🇳🇴');
  });
  it('omits chess.com pseudo-codes and junk', () => {
    for (const c of ['XE', 'XS', 'XW', 'XX', 'XK', 'XA']) expect(flagEmoji(c)).toBeUndefined();
    expect(flagEmoji('U')).toBeUndefined();
    expect(flagEmoji('U1')).toBeUndefined();
    expect(flagEmoji(undefined)).toBeUndefined();
  });
});

describe('isLookupableUsername', () => {
  it('accepts chess.com-shaped names and skips local/AI names', () => {
    expect(isLookupableUsername('Hikaru')).toBe(true);
    expect(isLookupableUsername('Ramon19690')).toBe(true);
    expect(isLookupableUsername('a-b_c')).toBe(true);
    expect(isLookupableUsername('Stockfish')).toBe(false);
    expect(isLookupableUsername('You')).toBe(false);
    expect(isLookupableUsername('Magnus Carlsen')).toBe(false);
    expect(isLookupableUsername('ab')).toBe(false);
    expect(isLookupableUsername('')).toBe(false);
  });
});

describe('parseProfile', () => {
  it('maps the API payload', () => {
    expect(
      parseProfile({
        avatar: 'https://images.chesscomfiles.com/a.png',
        country: 'https://api.chess.com/pub/country/US',
        title: 'GM',
      }),
    ).toEqual({ avatar: 'https://images.chesscomfiles.com/a.png', countryCode: 'US', title: 'GM' });
  });
  it('drops pseudo-country codes and bad fields', () => {
    expect(parseProfile({ country: 'https://api.chess.com/pub/country/XE', avatar: 'javascript:x', title: 7 })).toEqual({});
    expect(parseProfile(null)).toEqual({});
  });
});

function makeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

describe('fetchPlayerProfile', () => {
  beforeEach(() => {
    _clearProfileMemoryCache();
    vi.stubGlobal('localStorage', makeStorage());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('fetches the lowercased username, parses and caches', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toBe('https://api.chess.com/pub/player/hikaru');
      return new Response(
        JSON.stringify({
          avatar: 'https://images.chesscomfiles.com/h.png',
          country: 'https://api.chess.com/pub/country/US',
          title: 'GM',
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    const p = await fetchPlayerProfile('Hikaru');
    expect(p).toEqual({ avatar: 'https://images.chesscomfiles.com/h.png', countryCode: 'US', title: 'GM' });
    // memory cache
    expect(await fetchPlayerProfile('HIKARU')).toEqual(p);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // localStorage cache survives a memory flush
    _clearProfileMemoryCache();
    expect(getCachedProfile('hikaru')).toEqual(p);
    expect(await fetchPlayerProfile('hikaru')).toEqual(p);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('expires after 24h', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ title: 'IM' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await fetchPlayerProfile('someone');
    vi.setSystemTime(new Date('2026-01-02T00:00:01Z'));
    _clearProfileMemoryCache();
    await fetchPlayerProfile('someone');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('caches 404 as empty, does not cache network errors, skips AI names', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/ghost')) return new Response('{}', { status: 404 });
      throw new TypeError('network');
    });
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchPlayerProfile('ghost')).toEqual({});
    expect(await fetchPlayerProfile('ghost')).toEqual({});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await fetchPlayerProfile('flaky')).toEqual({});
    expect(await fetchPlayerProfile('flaky')).toEqual({});
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(await fetchPlayerProfile('Stockfish')).toEqual({});
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
