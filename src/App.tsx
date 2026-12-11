import { useState } from 'react';
import './App.css';
import { PlayMode } from './components/play/PlayMode';
import { ReviewMode, type ReviewRequest } from './components/ReviewMode';
import { SettingsMenu } from './components/SettingsMenu';
import { useSettings } from './hooks/useSettings';

type Mode = 'play' | 'review';
const MODE_KEY = 'chess-coach:mode';

function initialMode(): Mode {
  const params = new URLSearchParams(window.location.search);
  if (params.has('pgn') || params.has('url')) return 'review';
  const m = params.get('mode') ?? localStorage.getItem(MODE_KEY);
  return m === 'play' || m === 'review' ? m : 'review';
}

/** App shell: top bar with the Play / Review switch. Both modes stay mounted so their state survives switching. */
export default function App() {
  const [mode, setModeState] = useState<Mode>(initialMode);
  const [settings, updateSettings] = useSettings();
  const [reviewRequest, setReviewRequest] = useState<ReviewRequest | null>(null);

  const setMode = (m: Mode) => {
    setModeState(m);
    localStorage.setItem(MODE_KEY, m);
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>♞</span>
          <span className="brand-name">Chess Coach</span>
        </div>
        <nav className="mode-switch" role="tablist" aria-label="Mode">
          {(['play', 'review'] as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              className={`mode-btn${mode === m ? ' active' : ''}`}
              onClick={() => setMode(m)}
            >
              {m === 'play' ? 'Play' : 'Review'}
            </button>
          ))}
        </nav>
        <SettingsMenu />
        <label className="topbar-toggle" title="Show the Stockfish evaluation bar">
          <input type="checkbox" checked={settings.showEvalBar} onChange={(e) => updateSettings({ showEvalBar: e.target.checked })} />
          Eval bar
        </label>
      </header>
      <main>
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
