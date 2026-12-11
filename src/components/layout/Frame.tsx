import { useEffect, useState, type ReactNode } from 'react';
import { BOARD_FILE_GUTTER, BOARD_RANK_GUTTER } from '../Board';
import './Frame.css';

/**
 * chess.com-style page frame shared by Play and Review:
 *   [eval bar][rank coords][      board      ]   [ right panel ]
 *   top / bottom player plates aligned with the board, file letters under it.
 * The board size is computed from the viewport so board + plates fill the height.
 */

export const SIDEBAR_W = 72;
/** Below this width the sidebar turns into a top bar. */
export const SIDEBAR_COLLAPSE = 640;
/** Below this width the panel stacks under the board. */
export const STACK_BELOW = 1000;
const PAGE_PAD_X = 16;
const PAGE_PAD_Y = 10;
const COL_GAP = 20;
export const PLATE_H = 56;
const PLATE_GAP = 4;
const BAR_W = 26;
const BAR_GAP = 2;
const TOPBAR_H = 52;

export interface BoardLayout {
  boardSize: number;
  barW: number;
  /** Space to the left of the board (eval bar + rank numbers). */
  gutter: number;
  /** Total height of the board column (plates + board + file letters). */
  colHeight: number;
  panelW: number;
  stacked: boolean;
}

function useViewport() {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [vp, setVp] = useState(read);
  useEffect(() => {
    const on = () => setVp((p) => {
      const n = read();
      return p.w === n.w && p.h === n.h ? p : n;
    });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return vp;
}

/** Resize-aware board size for the frame (multiple of 8 so squares stay crisp). */
export function useBoardLayout(showBar: boolean): BoardLayout {
  const { w, h } = useViewport();
  const barW = showBar ? BAR_W : 0;
  // <Board> draws rank numbers in a gutter left of the board and file letters in a row below it.
  const gutter = (showBar ? BAR_W + BAR_GAP : 0) + BOARD_RANK_GUTTER;
  const sidebar = w < SIDEBAR_COLLAPSE ? 0 : SIDEBAR_W;
  const topbar = w < SIDEBAR_COLLAPSE ? TOPBAR_H : 0;
  const stacked = w < STACK_BELOW;
  const panelW = w >= 1240 ? 440 : 380;
  const padX = w < SIDEBAR_COLLAPSE ? 6 : PAGE_PAD_X;
  const chrome = 2 * PLATE_H + 2 * PLATE_GAP + BOARD_FILE_GUTTER;
  let size: number;
  if (stacked) {
    size = Math.min(w - sidebar - 2 * padX - gutter, 720);
  } else {
    const byW = w - sidebar - 2 * padX - COL_GAP - panelW - gutter;
    const byH = h - topbar - 2 * PAGE_PAD_Y - chrome;
    size = Math.min(byW, byH);
  }
  const boardSize = Math.max(200, Math.floor(size / 8) * 8);
  return { boardSize, barW, gutter, colHeight: boardSize + chrome, panelW, stacked };
}

/** Board column + right panel side by side (stacked on narrow screens). */
export function GameLayout({ layout, board, panel }: { layout: BoardLayout; board: ReactNode; panel: ReactNode }) {
  return (
    <div className={`game-layout${layout.stacked ? ' stacked' : ''}`}>
      {board}
      <div
        className="panel-slot"
        style={layout.stacked ? undefined : { height: layout.colHeight, flexBasis: layout.panelW, width: layout.panelW }}
      >
        {panel}
      </div>
    </div>
  );
}

interface BoardColumnProps {
  layout: BoardLayout;
  /** Board orientation (coordinates are drawn by <Board>). */
  orientation?: 'white' | 'black';
  top: ReactNode;
  bottom: ReactNode;
  /** Eval bar element (rendered left of the rank numbers), or null when hidden. */
  evalBar?: ReactNode;
  /** The board itself. */
  children: ReactNode;
  /** Optional overlay drawn over the board (e.g. a game-over dialog). */
  overlay?: ReactNode;
}

/** Eval bar, board (with its outside coordinates) and both player plates. */
export function BoardColumn({ layout, top, bottom, evalBar, children, overlay }: BoardColumnProps) {
  const { boardSize, gutter } = layout;
  const barSpace = gutter - BOARD_RANK_GUTTER;
  return (
    <div className="board-col" style={{ width: boardSize + gutter }}>
      <div className="bc-plate bc-plate-top" style={{ marginLeft: gutter, width: boardSize }}>
        {top}
      </div>
      <div className="bc-row">
        {evalBar ? (
          <div className="bc-bar" style={{ width: barSpace, height: boardSize }}>
            {evalBar}
          </div>
        ) : null}
        <div className="bc-board">
          {children}
          {overlay ? (
            <div className="bc-overlay" style={{ left: BOARD_RANK_GUTTER, width: boardSize, height: boardSize }}>
              {overlay}
            </div>
          ) : null}
        </div>
      </div>
      <div className="bc-plate bc-plate-bottom" style={{ marginLeft: gutter, width: boardSize }}>
        {bottom}
      </div>
    </div>
  );
}

interface SidePanelProps {
  title: ReactNode;
  icon?: ReactNode;
  /** Small icon buttons at the right of the header. */
  actions?: ReactNode;
  /** Small icon buttons at the left of the header. */
  leading?: ReactNode;
  /** Optional strip under the header (e.g. refine progress). */
  subheader?: ReactNode;
  children: ReactNode;
  /** Pinned at the bottom of the panel. */
  footer?: ReactNode;
  className?: string;
}

/** The dark right panel: header bar, scrollable body, pinned footer. */
export function SidePanel({ title, icon, actions, leading, subheader, children, footer, className }: SidePanelProps) {
  return (
    <aside className={`side-panel${className ? ` ${className}` : ''}`}>
      <div className="sp-header">
        <div className="sp-header-side sp-leading">{leading}</div>
        <h2>
          {icon}
          <span>{title}</span>
        </h2>
        <div className="sp-header-side sp-actions">{actions}</div>
      </div>
      {subheader}
      <div className="sp-scroll">{children}</div>
      {footer ? <div className="sp-footer">{footer}</div> : null}
    </aside>
  );
}

/** Gray square icon button for the panel header. */
export function HeaderButton({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="sp-icon-btn" title={title} aria-label={title} onClick={onClick}>
      {children}
    </button>
  );
}

// ---- original simple icons ----

/** Green circle with a white star (Game Review). */
export function ReviewIcon({ size = 30 }: { size?: number }) {
  return (
    <svg className="review-icon" width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#81b64c" />
      <path
        d="M16 6.5l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L16 20.9 10.3 24l1.2-6.4-4.7-4.4 6.4-.8z"
        fill="#fff"
      />
    </svg>
  );
}

/** Circle with a knight glyph (Play). */
export function PlayIcon({ size = 30 }: { size?: number }) {
  return (
    <svg className="review-icon" width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#81b64c" />
      <text x="16" y="23" textAnchor="middle" fontSize="21" fill="#fff" fontFamily="'Segoe UI Symbol','Apple Symbols',serif">
        ♞
      </text>
    </svg>
  );
}

export function FlipIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 4v15M3.5 15.5 7 19l3.5-3.5" />
      <path d="M17 20V5M13.5 8.5 17 5l3.5 3.5" />
    </svg>
  );
}

export function PlusIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function BackIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 5l-7 7 7 7" />
    </svg>
  );
}
