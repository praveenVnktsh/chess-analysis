import { Chess, DEFAULT_POSITION } from 'chess.js';
import type { ChessComGameSummary } from '../types';
import { decodeTcn } from './tcn';

/** chess.com public API (CORS-enabled; the dev server proxies it, see chessComApiBase). */
export const CHESSCOM_API_BASE = 'https://api.chess.com/pub';
/** www.chess.com is not CORS-enabled; reached through the Vite dev/preview proxy. */
export const CHESSCOM_WWW_PROXY = '/chesscom-www';

/**
 * Base URL for api.chess.com calls. In the dev server it goes through the /chesscom-api proxy
 * (see vite.config.ts): Cloudflare sometimes answers localhost browser requests with a 403 and
 * no CORS header, which shows up as console errors and failed archive lookups.
 */
export function chessComApiBase(): string {
  const inBrowser = typeof window !== 'undefined';
  if (inBrowser && import.meta.env?.DEV) {
    const base = (import.meta.env.BASE_URL ?? '/').replace(/\/?$/, '/');
    return `${base}chesscom-api/pub`;
  }
  return CHESSCOM_API_BASE;
}

/* ------------------------------------------------------------------ */
/* Raw API shapes                                                      */
/* ------------------------------------------------------------------ */

interface ApiPlayer { username: string; rating: number; result: string }
export interface ApiArchiveGame {
  url: string;
  pgn?: string;
  time_control: string;
  time_class: string;
  end_time: number;
  rated: boolean;
  rules?: string;
  initial_setup?: string;
  white: ApiPlayer;
  black: ApiPlayer;
}

interface CallbackPlayer { username?: string; color?: string; rating?: number }
export interface CallbackResponse {
  game?: {
    id?: number;
    endTime?: number;
    moveList?: string;
    moveTimestamps?: string | null;
    isRated?: boolean;
    isFinished?: boolean;
    colorOfWinner?: string;
    gameEndReason?: string;
    type?: string;
    initialSetup?: string;
    pgnHeaders?: Record<string, string | number>;
  };
  players?: { top?: CallbackPlayer; bottom?: CallbackPlayer };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export type GameKind = 'live' | 'daily';
export interface GameRef { id: string; kind: GameKind; kindKnown: boolean }

/**
 * Extract the numeric game id (and live/daily kind) from a chess.com game URL.
 * Accepts e.g. https://www.chess.com/game/live/123, /game/daily/123,
 * /analysis/game/live/123/review, /live/game/123, /daily/game/123, /game/123,
 * with or without query/hash, or a bare numeric id.
 */
export function parseGameUrl(input: string): GameRef {
  const text = (input ?? '').trim();
  if (/^\d{5,}$/.test(text)) return { id: text, kind: 'live', kindKnown: false };
  let path = text;
  try {
    const u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text.replace(/^\/+/, '')}`);
    if (!/(^|\.)chess\.com$/i.test(u.hostname)) {
      throw new Error('That link is not a chess.com game link.');
    }
    path = u.pathname;
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('That link')) throw e;
  }
  const segs = path.split(/[/?#]/).filter(Boolean).map((s) => s.toLowerCase());
  for (let i = 0; i < segs.length; i++) {
    if (!/^\d+$/.test(segs[i])) continue;
    const prev = segs[i - 1];
    const prev2 = segs[i - 2];
    if (prev === 'live' || prev === 'daily') {
      if (prev2 === 'game' || prev2 === undefined || prev2 === 'analysis') {
        return { id: segs[i], kind: prev, kindKnown: true };
      }
    }
    if (prev === 'game') {
      if (prev2 === 'live' || prev2 === 'daily') return { id: segs[i], kind: prev2, kindKnown: true };
      return { id: segs[i], kind: 'live', kindKnown: false };
    }
  }
  throw new Error('Could not find a game id in that link. Expected something like https://www.chess.com/game/live/123456789');
}

async function getJson<T>(url: string, notFoundMessage: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch {
    throw new Error('Could not reach chess.com. Check your internet connection and try again.');
  }
  if (res.status === 404) throw new Error(notFoundMessage);
  if (res.status === 429) throw new Error('chess.com is rate-limiting requests. Wait a moment and try again.');
  if (!res.ok) throw new Error(`chess.com returned an error (HTTP ${res.status}). Try again later.`);
  try {
    return (await res.json()) as T;
  } catch {
    throw new Error('chess.com returned an unexpected response.');
  }
}

export function mapArchiveGame(g: ApiArchiveGame): ChessComGameSummary {
  return {
    url: g.url,
    pgn: g.pgn ?? '',
    timeClass: g.time_class,
    timeControl: g.time_control,
    endTime: g.end_time,
    rated: !!g.rated,
    white: { username: g.white.username, rating: g.white.rating, result: g.white.result },
    black: { username: g.black.username, rating: g.black.rating, result: g.black.result },
  };
}

function isAnalyzable(g: ApiArchiveGame): boolean {
  return !!g.pgn && (g.rules === undefined || g.rules === 'chess');
}

function archiveUrl(username: string, year: number, month: number): string {
  return `${chessComApiBase()}/player/${encodeURIComponent(username)}/games/${year}/${String(month).padStart(2, '0')}`;
}

async function fetchArchive(url: string): Promise<ApiArchiveGame[]> {
  const data = await getJson<{ games?: ApiArchiveGame[] }>(url, 'No games found for that month.');
  return data.games ?? [];
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/** Recent standard-chess games of a chess.com user, newest first. */
export async function fetchRecentGames(username: string, months = 2): Promise<ChessComGameSummary[]> {
  const user = (username ?? '').trim().replace(/^@/, '').toLowerCase();
  if (!user) throw new Error('Please enter a chess.com username.');
  if (!/^[a-z0-9_-]+$/.test(user)) throw new Error('That does not look like a valid chess.com username.');
  const { archives = [] } = await getJson<{ archives?: string[] }>(
    `${chessComApiBase()}/player/${encodeURIComponent(user)}/games/archives`,
    `No chess.com player named "${user}" was found.`,
  );
  if (archives.length === 0) return [];
  const recent = archives.slice(-Math.max(1, months));
  const results = await Promise.allSettled(recent.map((u) => fetchArchive(u)));
  const games: ApiArchiveGame[] = [];
  let firstError: unknown;
  for (const r of results) {
    if (r.status === 'fulfilled') games.push(...r.value);
    else firstError ??= r.reason;
  }
  if (games.length === 0 && firstError) throw firstError;
  return games
    .filter(isAnalyzable)
    .sort((a, b) => b.end_time - a.end_time)
    .map(mapArchiveGame);
}

function monthsAround(endTime: number | undefined): Array<[number, number]> {
  const d = endTime ? new Date(endTime * 1000) : new Date();
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const shift = (dy: number, dm: number): [number, number] => {
    const idx = y * 12 + (m - 1) + dm;
    return [Math.floor(idx / 12) + dy, (idx % 12) + 1];
  };
  return [shift(0, 0), shift(0, 1), shift(0, -1)];
}

function canonicalUrl(ref: GameRef): string {
  return `https://www.chess.com/game/${ref.kind}/${ref.id}`;
}

async function fetchCallback(ref: GameRef): Promise<{ data: CallbackResponse; kind: GameKind }> {
  const kinds: GameKind[] = ref.kindKnown ? [ref.kind] : ['live', 'daily'];
  let lastErr: unknown;
  for (const kind of kinds) {
    try {
      const data = await getJson<CallbackResponse>(
        `${CHESSCOM_WWW_PROXY}/callback/${kind}/game/${ref.id}`,
        `Game ${ref.id} was not found on chess.com.`,
      );
      if (data && data.game) return { data, kind };
      lastErr = new Error(`Game ${ref.id} was not found on chess.com.`);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Could not load that game from chess.com.');
}

function formatClock(secs: number): string {
  const total = Math.max(0, secs);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = Math.round((total % 60) * 10) / 10;
  const ss = (s < 10 ? '0' : '') + (Number.isInteger(s) ? String(s) : s.toFixed(1));
  return `${h}:${String(m).padStart(2, '0')}:${ss}`;
}

function guessTimeClass(tc: string): string {
  if (tc.includes('/')) return 'daily';
  const [base, inc] = tc.split('+').map(Number);
  if (!Number.isFinite(base)) return 'unknown';
  const est = base + 40 * (Number.isFinite(inc) ? inc : 0);
  if (est < 180) return 'bullet';
  if (est < 600) return 'blitz';
  if (est < 3600) return 'rapid';
  return 'classical';
}

function resultFromHeader(result: string, color: 'white' | 'black', reason: string | undefined): string {
  if (result === '1/2-1/2') return reason && /stalemate|repetition|insufficient|agreed|50move|timevsinsufficient/i.test(reason) ? reason : 'agreed';
  const won = (result === '1-0' && color === 'white') || (result === '0-1' && color === 'black');
  if (won) return 'win';
  if (result === '*') return '';
  return reason || 'lose';
}

/**
 * Build a full PGN (with [%clk] comments) from the www callback payload.
 * Used as a fallback when the game cannot be located in the public archives.
 */
export function buildPgnFromCallback(cb: CallbackResponse, url: string): string {
  const game = cb.game;
  if (!game || typeof game.moveList !== 'string') throw new Error('chess.com did not return the moves for this game.');
  const h = { ...(game.pgnHeaders ?? {}) } as Record<string, string | number>;
  const startFen = (typeof h.FEN === 'string' && h.FEN) || game.initialSetup || DEFAULT_POSITION;
  const chess = new Chess(startFen);
  const decoded = decodeTcn(game.moveList);
  const clocks = (game.moveTimestamps ?? '')
    .split(',')
    .map((t) => Number(t))
    .filter((n) => Number.isFinite(n));
  const startPly = chess.turn() === 'w' ? 0 : 1;
  const fullMove = Number(startFen.split(' ')[5]) || 1;
  const parts: string[] = [];
  decoded.forEach((mv, i) => {
    if (mv.drop) throw new Error('Variant games with piece drops are not supported.');
    const color = chess.turn();
    let san: string;
    try {
      san = chess.move({ from: mv.from, to: mv.to, promotion: mv.promotion }).san;
    } catch {
      throw new Error(`Could not decode move ${i + 1} of this game.`);
    }
    const moveNo = fullMove + Math.floor((i + startPly) / 2);
    const prefix = color === 'w' ? `${moveNo}.` : `${moveNo}...`;
    const clk = clocks[i] !== undefined ? ` {[%clk ${formatClock(clocks[i] / 10)}]}` : '';
    parts.push(`${prefix} ${san}${clk}`);
  });
  const result = String(h.Result ?? '*');
  const isStandardStart = startFen === DEFAULT_POSITION;
  if (isStandardStart) { delete h.SetUp; delete h.FEN; }
  delete h.initialSetup;
  h.Link = url;
  if (typeof h.Site !== 'string') h.Site = 'Chess.com';
  const order = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'];
  const keys = [...order.filter((k) => k in h), ...Object.keys(h).filter((k) => !order.includes(k))];
  const headerText = keys
    .map((k) => `[${k} "${String(h[k]).replace(/\\'/g, "'").replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`)
    .join('\n');
  return `${headerText}\n\n${parts.join(' ')}${parts.length ? ' ' : ''}${result}\n`;
}

/** Map a callback payload to a summary (used when the archive lookup fails). */
export function summaryFromCallback(cb: CallbackResponse, url: string): ChessComGameSummary {
  const game = cb.game ?? {};
  const h = game.pgnHeaders ?? {};
  const players = [cb.players?.top, cb.players?.bottom].filter(Boolean) as CallbackPlayer[];
  const byColor = (c: 'white' | 'black') => players.find((p) => p.color === c);
  const tc = String(h.TimeControl ?? '');
  const result = String(h.Result ?? '*');
  return {
    url,
    pgn: buildPgnFromCallback(cb, url),
    timeClass: guessTimeClass(tc),
    timeControl: tc,
    endTime: game.endTime ?? 0,
    rated: !!game.isRated,
    white: {
      username: String(h.White ?? byColor('white')?.username ?? 'White'),
      rating: Number(h.WhiteElo ?? byColor('white')?.rating ?? 0),
      result: resultFromHeader(result, 'white', game.gameEndReason),
    },
    black: {
      username: String(h.Black ?? byColor('black')?.username ?? 'Black'),
      rating: Number(h.BlackElo ?? byColor('black')?.rating ?? 0),
      result: resultFromHeader(result, 'black', game.gameEndReason),
    },
  };
}

export interface GameUrlHints {
  /** chess.com usernames that may have played the game (e.g. passed by the extension). */
  players?: string[];
  /** Game end time (unix seconds), narrows the archive months to search. */
  endTime?: number;
}

/**
 * The www.chess.com callback endpoint is not CORS-enabled: in a browser it is only reachable
 * through the dev-server proxy. Static builds (GitHub Pages) don't have one.
 */
let wwwProxyOverride: boolean | undefined;
export function setWwwProxyAvailable(v: boolean | undefined): void {
  wwwProxyOverride = v;
}
function hasWwwProxy(): boolean {
  if (wwwProxyOverride !== undefined) return wwwProxyOverride;
  return typeof window === 'undefined' || !!import.meta.env?.DEV;
}

/** The user's own chess.com username from Settings, if set (static builds search their archive). */
function savedUsername(): string | undefined {
  try {
    const u = typeof localStorage !== 'undefined' ? localStorage.getItem('game-review:username') : null;
    return u && u.trim() ? u.trim() : undefined;
  } catch {
    return undefined;
  }
}

async function findInArchives(
  id: string,
  usernames: string[],
  endTime: number | undefined,
): Promise<ChessComGameSummary | undefined> {
  const suffix = `/${id}`;
  const months = endTime ? monthsAround(endTime) : recentMonths(3);
  for (const user of usernames) {
    for (const [y, m] of months) {
      let games: ApiArchiveGame[];
      try {
        games = await fetchArchive(archiveUrl(user, y, m));
      } catch {
        continue;
      }
      const found = games.find((g) => g.url.replace(/[/?#]+$/, '').endsWith(suffix));
      if (found && found.pgn) return mapArchiveGame(found);
    }
  }
  return undefined;
}

function recentMonths(n: number): Array<[number, number]> {
  const d = new Date();
  const out: Array<[number, number]> = [];
  for (let k = 0; k < n; k++) {
    const idx = d.getUTCFullYear() * 12 + d.getUTCMonth() - k;
    out.push([Math.floor(idx / 12), (idx % 12) + 1]);
  }
  return out;
}

function uniqueLower(names: Array<string | undefined>): string[] {
  return Array.from(new Set(names.filter((u): u is string => !!u && u.trim().length > 0).map((u) => u.trim().toLowerCase())));
}

/**
 * Load a single chess.com game (with full PGN) from its URL.
 * With the dev-server proxy the game's players are looked up on www.chess.com first; a static
 * build (e.g. GitHub Pages) cannot reach that endpoint, so it searches the public archives of
 * the hinted players and the user's saved username instead.
 */
export async function fetchGameByUrl(url: string, hints: GameUrlHints = {}): Promise<ChessComGameSummary> {
  const ref = parseGameUrl(url);

  if (!hasWwwProxy()) {
    const users = uniqueLower([...(hints.players ?? []), savedUsername()]);
    if (users.length === 0) {
      throw new Error(
        'To open a game link, set your chess.com username in Settings (or use the Chrome extension). You can also pick the game from the Username tab or paste its PGN.',
      );
    }
    const found = await findInArchives(ref.id, users, hints.endTime);
    if (found) return found;
    throw new Error(
      `Couldn't find game ${ref.id} in the recent games of ${users.join(', ')}. Use the Username tab, the Chrome extension, or paste the PGN (Share → PGN on chess.com).`,
    );
  }

  let cb: CallbackResponse;
  let kind: GameKind;
  try {
    ({ data: cb, kind } = await fetchCallback(ref));
  } catch (e) {
    const found = await findInArchives(ref.id, uniqueLower([...(hints.players ?? []), savedUsername()]), hints.endTime);
    if (found) return found;
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`${msg} If this keeps happening, copy the PGN from chess.com (Share → PGN) and paste it instead.`);
  }
  const resolved: GameRef = { ...ref, kind, kindKnown: true };
  const game = cb.game ?? {};
  if (game.isFinished === false) {
    throw new Error('That game is still in progress. Review it once it has finished.');
  }
  const h = game.pgnHeaders ?? {};
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  const usernames = uniqueLower([str(h.White), str(h.Black), cb.players?.top?.username, cb.players?.bottom?.username]);
  for (const user of usernames) {
    const found = await findInArchives(ref.id, [user], game.endTime);
    if (found) return found;
  }
  try {
    return summaryFromCallback(cb, canonicalUrl(resolved));
  } catch (e) {
    throw new Error(`${(e as Error).message} Copy the PGN from chess.com (Share → PGN) and paste it instead.`);
  }
}
