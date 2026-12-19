import './App.css';
import { ReviewMode } from './components/ReviewMode';
import { SettingsMenu } from './components/SettingsMenu';

function ReviewNavIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden>
      <circle cx="14" cy="14" r="11" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <path d="M14 7.6l1.9 4 4.4.5-3.2 3 .8 4.4L14 17.3l-3.9 2.2.8-4.4-3.2-3 4.4-.5z" fill="currentColor" />
    </svg>
  );
}

/** App shell: slim left sidebar (brand / Review / settings) next to Game Review. */
export default function App() {
  return (
    <div className="app">
      <nav className="sidebar" aria-label="Main">
        <div className="brand" title="Chess Coach">
          <span className="brand-mark" aria-hidden>
            ♞
          </span>
          <span className="brand-name">Chess Coach</span>
        </div>
        <div className="side-nav" aria-label="Mode">
          <button type="button" className="side-nav-btn active" aria-current="page">
            <ReviewNavIcon />
            <span>Review</span>
          </button>
        </div>
        <div className="side-spacer" />
        <SettingsMenu />
      </nav>
      <main className="main">
        <section>
          <ReviewMode active />
        </section>
      </main>
    </div>
  );
}
