import { IconBack, IconFirst, IconFlip, IconLast, IconNext, IconPrev } from './coach/icons';
import './panel.css';

interface Props {
  onFirst: () => void;
  onPrev: () => void;
  onNext: () => void;
  onLast: () => void;
  onFlip: () => void;
  atStart: boolean;
  atEnd: boolean;
  exploring: boolean;
  onBackToGame: () => void;
  /** What ← / → step through, e.g. "key moment" (default "move"). */
  stepLabel?: string;
}

/** First / previous / next / last / flip controls (keyboard: ← → ↑ ↓, F). */
export function NavControls({ onFirst, onPrev, onNext, onLast, onFlip, atStart, atEnd, exploring, onBackToGame, stepLabel = 'move' }: Props) {
  return (
    <div className="gr-nav">
      {exploring ? (
        <button type="button" className="gr-btn gr-btn-gray gr-nav-back" onClick={onBackToGame} title="Return to the game line">
          <IconBack /> Back to game
        </button>
      ) : null}
      <div className="gr-nav-buttons">
        <button type="button" className="gr-nav-btn" onClick={onFirst} disabled={atStart} title={`First ${stepLabel} (↑)`} aria-label={`First ${stepLabel}`}>
          <IconFirst />
        </button>
        <button type="button" className="gr-nav-btn" onClick={onPrev} disabled={atStart} title={`Previous ${stepLabel} (←)`} aria-label={`Previous ${stepLabel}`}>
          <IconPrev />
        </button>
        <button type="button" className="gr-nav-btn" onClick={onNext} disabled={atEnd} title={`Next ${stepLabel} (→)`} aria-label={`Next ${stepLabel}`}>
          <IconNext />
        </button>
        <button type="button" className="gr-nav-btn" onClick={onLast} disabled={atEnd} title={`Last ${stepLabel} (↓)`} aria-label={`Last ${stepLabel}`}>
          <IconLast />
        </button>
        <button type="button" className="gr-nav-btn" onClick={onFlip} title="Flip board (F)" aria-label="Flip board">
          <IconFlip />
        </button>
      </div>
    </div>
  );
}
