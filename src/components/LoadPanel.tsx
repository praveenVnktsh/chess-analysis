import { useState } from 'react';
import { fetchGameByUrl, fetchRecentGames, parsePgn } from '../import';
import type { ChessComGameSummary, ParsedGame } from '../types';

type Tab = 'pgn' | 'url' | 'user';

interface Props {
  depth: number;
  onDepthChange: (d: number) => void;
  onLoad: (game: ParsedGame) => void;
}

const DEPTHS = [14, 16, 18, 20];
export const USER_KEY = 'game-review:username';

/** Game import: paste PGN, paste a game link, or pick a recent game by username. */
export function LoadPanel({ depth, onDepthChange, onLoad }: Props) {
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem(USER_KEY) ? 'user' : 'pgn'));
  const [pgn, setPgn] = useState('');
  const [url, setUrl] = useState('');
  const [username, setUsername] = useState(() => localStorage.getItem(USER_KEY) ?? '');
  const [games, setGames] = useState<ChessComGameSummary[] | null>(null);
  const [searchedUser, setSearchedUser] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPgnText = (text: string) => {
    const game = parsePgn(text);
    onLoad(game);
  };

  const run = async (fn: () => Promise<void> | void) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const submitPgn = () =>
    run(async () => {
      const text = pgn.trim();
      if (!text) throw new Error('Paste a PGN first.');
      if (/^https?:\/\//i.test(text) && !text.includes('\n')) {
        const g = await fetchGameByUrl(text);
        loadPgnText(g.pgn);
      } else {
        loadPgnText(text);
      }
    });

  const submitUrl = () =>
    run(async () => {
      const u = url.trim();
      if (!u) throw new Error('Paste a game link first.');
      const g = await fetchGameByUrl(u);
      loadPgnText(g.pgn);
    });

  const submitUser = () =>
    run(async () => {
      const u = username.trim();
      if (!u) throw new Error('Enter a username.');
      setGames(null);
      const list = await fetchRecentGames(u);
      localStorage.setItem(USER_KEY, u);
      setSearchedUser(u);
      setGames([...list].sort((a, b) => b.endTime - a.endTime));
    });

  return (
    <div className="load-panel">
      <div className="lp-header">
        <div className="lp-logo" aria-hidden>★</div>
        <div>
          <h1>Game Review</h1>
          <p className="muted">Load a game to get move-by-move feedback, accuracy and key moments.</p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {(
          [
            ['pgn', 'PGN'],
            ['url', 'Game URL'],
            ['user', 'Username'],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={`tab${tab === t ? ' active' : ''}`}
            onClick={() => {
              setTab(t);
              setError(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="tab-body">
        {tab === 'pgn' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitPgn();
            }}
          >
            <textarea
              className="pgn-input"
              placeholder={'[Event "Live Chess"]\n[White "..."]\n[Black "..."]\n\n1. e4 e5 2. Nf3 ...'}
              value={pgn}
              onChange={(e) => setPgn(e.target.value)}
              spellCheck={false}
              rows={10}
            />
            <button className="btn primary wide" type="submit" disabled={busy}>
              {busy ? 'Loading…' : 'Review Game'}
            </button>
          </form>
        ) : null}

        {tab === 'url' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitUrl();
            }}
          >
            <input
              className="text-input"
              placeholder="https://www.chess.com/game/live/123456789"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              spellCheck={false}
            />
            <p className="hint">Paste a link to a finished game (live or daily).</p>
            <button className="btn primary wide" type="submit" disabled={busy}>
              {busy ? 'Fetching game…' : 'Review Game'}
            </button>
          </form>
        ) : null}

        {tab === 'user' ? (
          <div>
            <form
              className="user-form"
              onSubmit={(e) => {
                e.preventDefault();
                void submitUser();
              }}
            >
              <input
                className="text-input"
                placeholder="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                spellCheck={false}
                autoCapitalize="off"
              />
              <button className="btn primary" type="submit" disabled={busy}>
                {busy ? 'Searching…' : 'Find games'}
              </button>
            </form>
            {games ? (
              games.length === 0 ? (
                <p className="hint">No recent games found.</p>
              ) : (
                <div className="game-list">
                  {games.map((g) => (
                    <GameRow key={g.url + g.endTime} game={g} me={searchedUser} onPick={() => void run(() => loadPgnText(g.pgn))} />
                  ))}
                </div>
              )
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="depth-row">
        <label htmlFor="depth">Analysis depth</label>
        <select id="depth" value={depth} onChange={(e) => onDepthChange(Number(e.target.value))}>
          {DEPTHS.map((d) => (
            <option key={d} value={d}>
              {d}
              {d === 18 ? ' (default)' : d >= 20 ? ' (slow)' : d <= 14 ? ' (fast)' : ''}
            </option>
          ))}
        </select>
      </div>

      {error ? <div className="error">{error}</div> : null}
    </div>
  );
}

const DRAW_RESULTS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);

function GameRow({ game, me, onPick }: { game: ChessComGameSummary; me: string; onPick: () => void }) {
  const meIsWhite = game.white.username.toLowerCase() === me.toLowerCase();
  const mine = meIsWhite ? game.white : game.black;
  let outcome: 'win' | 'loss' | 'draw' = 'draw';
  if (mine.result === 'win') outcome = 'win';
  else if (!DRAW_RESULTS.has(mine.result)) outcome = 'loss';
  const date = game.endTime ? new Date(game.endTime * 1000) : null;
  return (
    <button type="button" className="game-row" onClick={onPick} title="Review this game">
      <span className={`tc-icon tc-${game.timeClass}`}>{timeClassGlyph(game.timeClass)}</span>
      <span className="gr-players">
        <span className="gr-player">
          <span className="dot dot-w" />
          <span className="gr-name">{game.white.username}</span>
          <span className="gr-rating">({game.white.rating})</span>
        </span>
        <span className="gr-player">
          <span className="dot dot-b" />
          <span className="gr-name">{game.black.username}</span>
          <span className="gr-rating">({game.black.rating})</span>
        </span>
      </span>
      <span className={`gr-result ${outcome}`}>{outcome === 'win' ? '+' : outcome === 'loss' ? '−' : '='}</span>
      <span className="gr-meta">
        <span>{game.timeClass}{game.rated ? '' : ' · casual'}</span>
        <span>{date ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''}</span>
      </span>
    </button>
  );
}

function timeClassGlyph(tc: string): string {
  switch (tc) {
    case 'bullet': return '•';
    case 'blitz': return 'ϟ';
    case 'rapid': return '◷';
    case 'daily': return '☀';
    default: return '♟';
  }
}
