import { Chess, DEFAULT_POSITION } from 'chess.js';
import type { GameHeaders, ParsedGame, ParsedMove } from '../types';

/** Parse "[%clk 0:04:59.9]" style clock text into seconds. */
export function parseClock(text: string): number | undefined {
  const m = /\[%clk\s+([0-9:.]+)\s*\]/.exec(text);
  if (!m) return undefined;
  const parts = m[1].split(':').map(Number);
  if (parts.some((p) => Number.isNaN(p))) return undefined;
  let secs = 0;
  for (const p of parts) secs = secs * 60 + p;
  return Math.round(secs * 10) / 10;
}

/** Split a PGN blob that may contain several games; returns trimmed game texts. */
export function splitPgnGames(text: string): string[] {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];
  const games: string[] = [];
  let current: string[] = [];
  let seenMoves = false;
  for (const line of normalized.split('\n')) {
    const isHeader = /^\s*\[\s*[A-Za-z0-9_]+\s+"/.test(line);
    if (isHeader && seenMoves) {
      games.push(current.join('\n').trim());
      current = [];
      seenMoves = false;
    }
    if (!isHeader && line.trim() !== '') seenMoves = true;
    current.push(line);
  }
  if (current.join('').trim()) games.push(current.join('\n').trim());
  return games;
}

interface Token {
  kind: 'san' | 'comment' | 'result';
  text: string;
}

const RESULT_RE = /^(1-0|0-1|1\/2-1\/2|½-½|\*)$/;

/** Tokenize mainline movetext: drops variations, NAGs, move numbers, annotations. */
function tokenizeMovetext(movetext: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let depth = 0; // variation nesting
  const n = movetext.length;
  while (i < n) {
    const ch = movetext[i];
    if (ch === '{') {
      const end = movetext.indexOf('}', i + 1);
      const body = movetext.slice(i + 1, end === -1 ? n : end);
      if (depth === 0) tokens.push({ kind: 'comment', text: body });
      i = end === -1 ? n : end + 1;
      continue;
    }
    if (ch === ';') {
      const end = movetext.indexOf('\n', i + 1);
      const body = movetext.slice(i + 1, end === -1 ? n : end);
      if (depth === 0) tokens.push({ kind: 'comment', text: body });
      i = end === -1 ? n : end + 1;
      continue;
    }
    if (ch === '(') { depth++; i++; continue; }
    if (ch === ')') { depth = Math.max(0, depth - 1); i++; continue; }
    if (/\s/.test(ch)) { i++; continue; }
    // read a word
    let j = i;
    while (j < n && !/[\s{}();]/.test(movetext[j])) j++;
    const word = movetext.slice(i, j);
    i = j;
    if (depth > 0) continue;
    if (word.startsWith('$')) continue; // NAG
    if (RESULT_RE.test(word)) { tokens.push({ kind: 'result', text: word }); continue; }
    // strip move numbers like "12." "12..." "12...e5"
    const stripped = word.replace(/^\d+\.+/, '');
    if (!stripped) continue;
    if (/^[!?]+$/.test(stripped)) continue; // standalone annotation
    tokens.push({ kind: 'san', text: stripped });
  }
  return tokens;
}

function cleanSan(san: string): string {
  return san
    .replace(/[!?]+$/, '')
    .replace(/[+#]+$/, '')
    .replace(/^0-0-0$/, 'O-O-O')
    .replace(/^0-0$/, 'O-O')
    .replace(/[+#]+$/, '');
}

function toNumber(v: string | undefined): number | undefined {
  if (v === undefined) return undefined;
  const num = Number(v);
  return Number.isFinite(num) && v.trim() !== '' ? num : undefined;
}

const HEADER_KEY_MAP: Record<string, keyof GameHeaders> = {
  White: 'white', Black: 'black', Result: 'result', Date: 'date', Event: 'event',
  TimeControl: 'timeControl', Termination: 'termination', Link: 'link', ECO: 'eco',
};

/**
 * Parse a (chess.com style) PGN into a ParsedGame. Takes the first game if several
 * are supplied. Throws an Error with a user-friendly message on bad input.
 */
export function parsePgn(pgn: string): ParsedGame {
  if (typeof pgn !== 'string' || !pgn.trim()) {
    throw new Error('Please paste a PGN — the input is empty.');
  }
  const games = splitPgnGames(pgn);
  const text = games[0];
  if (!text) throw new Error('Please paste a PGN — the input is empty.');

  const raw: Record<string, string> = {};
  const lines = text.split('\n');
  let bodyStart = 0;
  for (let k = 0; k < lines.length; k++) {
    const line = lines[k].trim();
    if (line === '') { bodyStart = k + 1; continue; }
    const m = /^\[\s*([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\s*\]$/.exec(line);
    if (!m) break;
    raw[m[1]] = m[2].replace(/\\(["\\])/g, '$1');
    bodyStart = k + 1;
  }
  const movetext = lines.slice(bodyStart).join('\n');

  const variant = raw.Variant?.trim();
  if (variant && !/^(standard|chess|normal)$/i.test(variant)) {
    throw new Error(`${variant} games are not supported — only standard chess can be reviewed.`);
  }

  const startFen = raw.SetUp === '1' || raw.FEN ? (raw.FEN?.trim() || DEFAULT_POSITION) : DEFAULT_POSITION;
  let chess: Chess;
  try {
    chess = new Chess(startFen);
  } catch (e) {
    throw new Error(`The starting position (FEN) in this PGN is invalid: ${(e as Error).message}`);
  }

  const tokens = tokenizeMovetext(movetext);
  const moves: ParsedMove[] = [];
  let movetextResult: string | undefined;
  for (const tok of tokens) {
    if (tok.kind === 'comment') {
      const last = moves[moves.length - 1];
      const clock = parseClock(tok.text);
      if (last && clock !== undefined && last.clock === undefined) last.clock = clock;
      continue;
    }
    if (tok.kind === 'result') { movetextResult = tok.text; break; }
    const fenBefore = chess.fen();
    const color = chess.turn();
    const moveNo = Math.floor(moves.length / 2) + 1;
    const label = `${moveNo}${color === 'w' ? '.' : '...'} ${tok.text}`;
    if (tok.text === '--' || tok.text === 'Z0') {
      throw new Error(`Null moves are not supported (move ${label}).`);
    }
    let result;
    try {
      result = chess.move(cleanSan(tok.text), { strict: false });
    } catch {
      result = null;
    }
    if (!result) {
      throw new Error(`Illegal or unreadable move "${tok.text}" at ${label}. Check that the PGN is complete and unmodified.`);
    }
    moves.push({
      ply: moves.length + 1,
      san: result.san,
      uci: result.from + result.to + (result.promotion ?? ''),
      color,
      fenBefore,
      fenAfter: chess.fen(),
    });
  }

  if (moves.length === 0 && !Object.keys(raw).length) {
    throw new Error('This does not look like a PGN — no headers or moves were found.');
  }

  const headers: GameHeaders = {
    white: raw.White?.trim() || 'White',
    black: raw.Black?.trim() || 'Black',
    result: raw.Result?.trim() || movetextResult || '*',
  };
  for (const [key, value] of Object.entries(raw)) {
    const mapped = HEADER_KEY_MAP[key];
    if (mapped) {
      if (mapped === 'white' || mapped === 'black' || mapped === 'result') continue;
      headers[mapped] = value;
    } else if (key === 'WhiteElo') {
      const v = toNumber(value); if (v !== undefined) headers.whiteElo = v;
    } else if (key === 'BlackElo') {
      const v = toNumber(value); if (v !== undefined) headers.blackElo = v;
    } else {
      headers[key] = value;
    }
  }

  return { headers, startFen: new Chess(startFen).fen(), moves, pgn: text };
}
