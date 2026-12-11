import type { CustomPieceFnArgs, CustomPieces, Piece } from 'react-chessboard/dist/chessboard/types';

/**
 * Piece set: lichess "cburnett" (Colin M.L. Burnett, CC BY-SA 3.0), recoloured to a softer
 * palette. Files live in public/pieces (see public/pieces/LICENSE.txt).
 */
const PIECE_CODES: Piece[] = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'];

function baseUrl(): string {
  return (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/');
}

export function pieceUrl(piece: Piece): string {
  return `${baseUrl()}pieces/${piece}.svg`;
}

let preloaded = false;
/** Warm the browser cache so the first render does not flash empty squares. */
export function preloadPieces(): void {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  for (const p of PIECE_CODES) {
    const img = new Image();
    img.src = pieceUrl(p);
  }
}

function makePiece(piece: Piece) {
  const url = pieceUrl(piece);
  const Render = ({ squareWidth }: CustomPieceFnArgs) => (
    <div
      className="cb-piece"
      style={{
        width: squareWidth,
        height: squareWidth,
        backgroundImage: `url("${url}")`,
      }}
    />
  );
  Render.displayName = `Piece_${piece}`;
  return Render;
}

/** react-chessboard `customPieces` map for the cburnett-based set. */
export const CUSTOM_PIECES: CustomPieces = Object.fromEntries(PIECE_CODES.map((p) => [p, makePiece(p)])) as CustomPieces;
