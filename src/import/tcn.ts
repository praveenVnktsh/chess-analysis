// Decoder for chess.com's compact "TCN" move encoding (callback `moveList`).
const TCN_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';
const PIECE_CHARS = 'qnrbkp';
const FILES = 'abcdefgh';

export interface TcnMove { from: string; to: string; promotion?: string; drop?: string }

function square(index: number): string {
  return FILES[index % 8] + (Math.floor(index / 8) + 1);
}

export function decodeTcn(tcn: string): TcnMove[] {
  const moves: TcnMove[] = [];
  for (let i = 0; i + 1 < tcn.length; i += 2) {
    const o = TCN_CHARS.indexOf(tcn[i]);
    let s = TCN_CHARS.indexOf(tcn[i + 1]);
    if (o < 0 || s < 0) throw new Error(`Invalid TCN move data at position ${i}`);
    let promotion: string | undefined;
    if (s > 63) {
      promotion = PIECE_CHARS[Math.floor((s - 64) / 3)];
      s = o + (o < 16 ? -8 : 8) + ((s - 1) % 3) - 1;
    }
    if (o > 75) {
      moves.push({ from: '', to: square(s), drop: PIECE_CHARS[o - 79] });
      continue;
    }
    const mv: TcnMove = { from: square(o), to: square(s) };
    if (promotion) mv.promotion = promotion;
    moves.push(mv);
  }
  return moves;
}
