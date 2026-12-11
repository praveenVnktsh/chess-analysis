import type { ReactNode } from 'react';
import { ReviewIcon } from './ReviewIcon';
import { IconFlip, IconPlus } from './icons';
import '../panel.css';

export interface PanelHeaderProps {
  /** Centered title. Default "Game Review". */
  title?: string;
  /** Shows a "+" (new game) icon button at the right. */
  onNewGame?: () => void;
  /** Shows a flip-board icon button at the right. */
  onFlip?: () => void;
  /** Extra icon buttons, rendered at the right before the built-in ones. */
  actions?: ReactNode;
  /** Shows the green review icon left of the title (default true). */
  showIcon?: boolean;
}

/** chess.com-style panel header bar: centered "Game Review" title with icon, small gray icon buttons at the right. */
export function PanelHeader({ title = 'Game Review', onNewGame, onFlip, actions, showIcon = true }: PanelHeaderProps) {
  return (
    <div className="sp-header gr-header">
      <div className="gr-header-side" />
      <h2 className="gr-title">
        {showIcon ? <ReviewIcon size={28} /> : null}
        <span>{title}</span>
      </h2>
      <div className="gr-header-side gr-header-actions">
        {actions}
        {onFlip ? (
          <button type="button" className="gr-icon-btn" onClick={onFlip} title="Flip board (F)" aria-label="Flip board">
            <IconFlip size={20} />
          </button>
        ) : null}
        {onNewGame ? (
          <button type="button" className="gr-icon-btn" onClick={onNewGame} title="New game">
            <IconPlus size={20} />
            <span className="gr-sr">New game</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
