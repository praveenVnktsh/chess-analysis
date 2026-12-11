import { useState } from 'react';
import './App.css';
import { PlayMode } from './components/play/PlayMode';
import { ReviewMode, type ReviewRequest } from './components/ReviewMode';
import { SettingsMenu } from './components/SettingsMenu';

type Mode = 'play' | 'review';
const MODE_KEY = 'chess-coach:mode';

function initialMode(): Mode {
  const params = new URLSearchParams(window.location.search);
  if (params.has('pgn') || params.has('url')) return 'review';
  const m = params.get('mode') ?? localStorage.getItem(MODE_KEY);
  return m === 'play' || m === 'review' ? m : 'review';
}

function PlayNavIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden>
      <path
        d="M14 4.5a3.6 3.6 0 0 0-2.2 6.45C10.1 12 9.4 13.9 9.6 16h8.8c.2-2.1-.5-4-2.2-5.05A3.6 3.6 0 0 0 14 4.5zM8.6 17.6h10.8l1 3.1H7.6zM6.6 22.2h14.8v2.3H6.6z"
        fill="currentColor"
      />
    </svg>
  );
}

function ReviewNavIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden>
      <circle cx="14" cy="14" r="11" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <path d="M14 7.6l1.9 4 4.4.5-3.2 3 .8 4.4L14 17.3l-3.9 2.2.8-4.4-3.2-3 4.4-.5z" fill="currentColor" />
    </svg>
  );
}

/** App shell: slim left sidebar (Play / Review / settings). Both modes stay mounted so their state survives switching. */
export default function App() {
  const [mode, setModeState] = useState<Mode>(initialMode);
  const [reviewRequest, setReviewRequest] = useState<ReviewRequest | null>(null);

  const setMode = (m: Mode) => {
    setModeState(m);
    localStorage.setItem(MODE_KEY, m);
  };

  return (
    <div className="app">
      <nav className="sidebar" aria-label="Main">
        <div className="brand" title="Chess Coach">
          <span className="brand-mark" aria-hidden>
            ♞
          </span>
          <span className="brand-name">Chess Coach</span>
        </div>
        <div className="side-nav" role="tablist" aria-label="Mode">
          {(['play', 'review'] as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              className={`side-nav-btn${mode === m ? ' active' : ''}`}
              onClick={() => setMode(m)}
            >
              {m === 'play' ? <PlayNavIcon /> : <ReviewNavIcon />}
              <span>{m === 'play' ? 'Play' : 'Review'}</span>
            </button>
          ))}
        </div>
        <div className="side-spacer" />
        <SettingsMenu />
      </nav>
      <main className="main">
        <section hidden={mode !== 'play'}>
          <PlayMode
            active={mode === 'play'}
            onReview={(pgn, orientation) => {
              setReviewRequest({ id: Date.now(), pgn, orientation });
              setMode('review');
            }}
          />
        </section>
        <section hidden={mode !== 'review'}>
          <ReviewMode active={mode === 'review'} request={reviewRequest} />
        </section>
      </main>
    </div>
  );
}
