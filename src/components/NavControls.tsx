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
}

/** First / previous / next / last / flip controls (keyboard: ← → ↑ ↓, F). */
export function NavControls({ onFirst, onPrev, onNext, onLast, onFlip, atStart, atEnd, exploring, onBackToGame }: Props) {
  return (
    <div className="nav-controls">
      {exploring ? (
        <button type="button" className="btn back-btn" onClick={onBackToGame} title="Return to the game line">
          ↩ Back to game
        </button>
      ) : null}
      <div className="nav-buttons">
        <button type="button" className="nav-btn" onClick={onFirst} disabled={atStart} title="First move (↑)" aria-label="First move">
          ⏮
        </button>
        <button type="button" className="nav-btn" onClick={onPrev} disabled={atStart} title="Previous move (←)" aria-label="Previous move">
          ◀
        </button>
        <button type="button" className="nav-btn" onClick={onNext} disabled={atEnd} title="Next move (→)" aria-label="Next move">
          ▶
        </button>
        <button type="button" className="nav-btn" onClick={onLast} disabled={atEnd} title="Last move (↓)" aria-label="Last move">
          ⏭
        </button>
        <button type="button" className="nav-btn" onClick={onFlip} title="Flip board (F)" aria-label="Flip board">
          ⇅
        </button>
      </div>
    </div>
  );
}
