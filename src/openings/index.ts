import { Chess } from 'chess.js';
import type { Opening } from '../types';
import openings from './openings.json';

const table = openings as Record<string, [string, string]>;

/**
 * Normalize a FEN (or EPD) to the key format used by openings.json:
 * "placement side castling ep", with ep set to '-' unless a legal
 * en-passant capture onto that square exists. Returns undefined for invalid input.
 */
export function toEpd(fen: string): string | undefined {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4) return undefined;
  const [placement, side, castling, ep] = parts;
  if (ep === '-') return `${placement} ${side} ${castling} -`;
  let epNorm = '-';
  try {
    const chess = new Chess(`${placement} ${side} ${castling} ${ep} 0 1`, { skipValidation: true });
    if (chess.moves({ verbose: true }).some((m) => m.to === ep && m.flags.includes('e'))) epNorm = ep;
  } catch {
    return undefined;
  }
  return `${placement} ${side} ${castling} ${epNorm}`;
}

/** Look up the named opening for an exact position (transpositions resolve by position). */
export function lookupOpening(fen: string): Opening | undefined {
  const epd = toEpd(fen);
  if (!epd) return undefined;
  const hit = table[epd];
  return hit ? { eco: hit[0], name: hit[1] } : undefined;
}
