import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { maiaProbOf, pickMaiaMove, predictMaia, type MaiaPrediction } from '../../maia';
import { ensureMaia, useMaiaPrediction } from '../../hooks/useMaia';
import { useEngine } from '../../hooks/useEngine';
import { useLiveEval } from '../../hooks/useLiveEval';
import { useSettings, type Settings } from '../../hooks/useSettings';
import { Board, type BoardArrow } from '../Board';
import { checkmateWinner, formatScore } from '../chessUtils';
import { EvalBar } from '../EvalBar';
import { MaiaStatus } from '../MaiaStatus';
import { MAIA_ARROW, MAIA_ARROW_2, MAIA_ARROW_3, pct } from '../maiaUi';
import { PlayerPlate } from '../PlayerPlate';
import { BoardColumn, FlipIcon, GameLayout, HeaderButton, PlayIcon, PlusIcon, SidePanel, useBoardLayout } from '../layout/Frame';
import { CoachAvatar } from '../coach/CoachAvatar';
import './PlayMode.css';
import {
  buildPgn,
  describeOutcome,
  detectOutcome,
  replay,
  resignOutcome,
  takebackCount,
  thinkDelay,
  tryMove,
  type Color,
  type GameOutcome,
  type PlayedMove,
} from './game';

/**
 * Play mode: play against Maia-3 (a human-like model) at a chosen rating, with a human-like coach.
 *   - Maia samples its move from its predicted human move distribution (or plays its top move).
 *   - "Hint" shows the coach-rated Maia's top-3 moves with probabilities (purple arrows).
 *   - After each of your moves the coach shows what a coach-rated player would have played and how
 *     likely your move was at your rating and at the coach's.
 *   - Optional Stockfish eval bar, takeback, flip, resign, PGN export, and "Review this game".
 */
export interface PlayModeProps {
  /** False while another mode is shown (background engine work is paused, the game is kept). */
  active: boolean;
  /** Send the finished (or current) game to Review mode. */
  onReview?: (pgn: string, orientation: 'white' | 'black') => void;
}

interface GameState {
  id: number;
  ucis: string[];
  userColor: Color;
  /** Maia opponent's rating for this game. */
  oppElo: number;
  /** Your rating at the start of this game (used to condition Maia's play against you). */
  userElo: number;
  pick: 'sample' | 'best';
  temperature: number;
  resigned: Color | null;
  startedAt: number;
}

const GAME_KEY = 'chess-coach:play-game';

function loadSaved(): GameState | null {
  try {
    const raw = localStorage.getItem(GAME_KEY);
    if (!raw) return null;
    const g = JSON.parse(raw) as GameState;
    if (!Array.isArray(g.ucis) || (g.userColor !== 'w' && g.userColor !== 'b')) return null;
    replay(g.ucis); // validate
    return g;
  } catch {
    return null;
  }
}

function maiaName(elo: number) {
  return `Maia ${elo}`;
}

export function PlayMode({ active, onReview }: PlayModeProps) {
  const [settings] = useSettings();
  const [game, setGame] = useState<GameState | null>(loadSaved);

  useEffect(() => {
    if (game) localStorage.setItem(GAME_KEY, JSON.stringify(game));
    else localStorage.removeItem(GAME_KEY);
  }, [game]);

  // Start the one-time model download as soon as Play is opened, so progress is visible.
  useEffect(() => {
    if (active) void ensureMaia().catch(() => undefined);
  }, [active]);

  if (!game) {
    return <PlaySetup settings={settings} onStart={(g) => setGame(g)} />;
  }
  return (
    <PlayGame
      key={game.id}
      game={game}
      setGame={setGame}
      active={active}
      settings={settings}
      onNewGame={() => setGame(null)}
      onReview={onReview}
    />
  );
}

// ---------------------------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------------------------

function PlaySetup({ settings, onStart }: { settings: Settings; onStart: (g: GameState) => void }) {
  const [, update] = useSettings();
  const [color, setColor] = useState<'w' | 'b' | 'random'>('w');

  const start = () => {
    const userColor: Color = color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
    onStart({
      id: Date.now(),
      ucis: [],
      userColor,
      oppElo: settings.opponentElo,
      userElo: settings.userElo,
      pick: settings.maiaPick,
      temperature: settings.maiaTemperature,
      resigned: null,
      startedAt: Date.now(),
    });
  };

  const layout = useBoardLayout(settings.showEvalBar);
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const setupOrientation = color === 'b' ? 'black' : 'white';
  const panel = (
    <SidePanel
      className="play-panel"
      icon={<PlayIcon />}
      title="Play vs Maia"
      footer={
        <button type="button" className="cta-btn" onClick={start}>
          Start game
        </button>
      }
    >
      <div className="play-setup">
        <p className="lp-intro">A human-like opponent trained on millions of real games at each rating.</p>

        <div className="setup-row">
          <span className="setup-label">Play as</span>
          <div className="seg">
            {(['w', 'random', 'b'] as const).map((c) => (
              <button key={c} type="button" className={`seg-btn${color === c ? ' active' : ''}`} onClick={() => setColor(c)}>
                {c === 'w' ? '♔ White' : c === 'b' ? '♚ Black' : '⚄ Random'}
              </button>
            ))}
          </div>
        </div>

        <EloSlider
          label="Opponent rating"
          value={settings.opponentElo}
          min={1100}
          max={2500}
          onChange={(v) => update({ opponentElo: v })}
        />
        <EloSlider label="Coach rating" value={settings.coachElo} min={1100} max={2500} onChange={(v) => update({ coachElo: v })} />
        <EloSlider label="Your rating" value={settings.userElo} min={600} max={2500} onChange={(v) => update({ userElo: v })} />

        <div className="setup-row">
          <span className="setup-label">Opponent style</span>
          <div className="seg">
            <button
              type="button"
              className={`seg-btn${settings.maiaPick === 'sample' ? ' active' : ''}`}
              onClick={() => update({ maiaPick: 'sample' })}
              title="Picks moves with the same probabilities a human at this rating would"
            >
              Human-like
            </button>
            <button
              type="button"
              className={`seg-btn${settings.maiaPick === 'best' ? ' active' : ''}`}
              onClick={() => update({ maiaPick: 'best' })}
              title="Always plays the single most likely human move"
            >
              Strongest
            </button>
          </div>
        </div>
        {settings.maiaPick === 'sample' ? (
          <div className="setup-row">
            <span className="setup-label">Variety</span>
            <input
              type="range"
              min={0.3}
              max={1.5}
              step={0.1}
              value={settings.maiaTemperature}
              onChange={(e) => update({ maiaTemperature: Number(e.target.value) })}
              aria-label="Sampling temperature"
            />
            <span className="setup-val">T={settings.maiaTemperature.toFixed(1)}</span>
          </div>
        ) : null}

        <p className="hint">
          Ratings are on the Lichess scale the model was trained on, which does not map exactly onto chess.com ratings.
        </p>
        <MaiaStatus />
      </div>
    </SidePanel>
  );
  return (
    <GameLayout
      layout={layout}
      board={
        <BoardColumn
          layout={layout}
          orientation={setupOrientation}
          top={<PlayerPlate color={setupOrientation === 'white' ? 'b' : 'w'} name="Maia" rating={settings.opponentElo} fen={startFen} />}
          bottom={<PlayerPlate color={setupOrientation === 'white' ? 'w' : 'b'} name="You" rating={settings.userElo} fen={startFen} />}
          evalBar={
            settings.showEvalBar ? (
              <EvalBar score={undefined} orientation={setupOrientation} height={layout.boardSize} fen={startFen} width={layout.barW} />
            ) : null
          }
        >
          <Board id="play-setup-board" fen={startFen} orientation={setupOrientation} width={layout.boardSize} />
        </BoardColumn>
      }
      panel={panel}
    />
  );
}

function EloSlider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="setup-row">
      <span className="setup-label">{label}</span>
      <input type="range" min={min} max={max} step={50} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
      <span className="setup-val">{value}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Game
// ---------------------------------------------------------------------------------------------

interface GameProps {
  game: GameState;
  setGame: (g: GameState | null | ((g: GameState | null) => GameState | null)) => void;
  active: boolean;
  settings: Settings;
  onNewGame: () => void;
  onReview?: (pgn: string, orientation: 'white' | 'black') => void;
}

function PlayGame({ game, setGame, active, settings, onNewGame, onReview }: GameProps) {
  const { chess, moves } = useMemo(() => replay(game.ucis), [game.ucis]);
  const fen = chess.fen();
  const turn = chess.turn();
  const userColor = game.userColor;
  const outcome: GameOutcome | null = game.resigned ? resignOutcome(game.resigned) : detectOutcome(chess);
  const userTurn = !outcome && turn === userColor;
  const [orientation, setOrientation] = useState<'white' | 'black'>(userColor === 'w' ? 'white' : 'black');
  const [hintFen, setHintFen] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(true);
  const [maiaError, setMaiaError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [thinking, setThinking] = useState(false);
  const [copied, setCopied] = useState(false);

  // ---- Maia's move ----
  const gameRef = useRef(game);
  gameRef.current = game;
  useEffect(() => {
    if (outcome || turn === userColor) return;
    let alive = true;
    const started = performance.now();
    const len = game.ucis.length;
    setThinking(true);
    setMaiaError(null);
    (async () => {
      try {
        await ensureMaia();
        const pred: MaiaPrediction = await predictMaia(fen, { eloSelf: game.oppElo, eloOppo: game.userElo });
        if (!alive) return;
        const mv = pickMaiaMove(pred, game.pick, game.temperature);
        const wait = thinkDelay(pred.moves[0]?.prob ?? 1, len) - (performance.now() - started);
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        if (!alive) return;
        setGame((g) => (g && g.id === game.id && g.ucis.length === len ? { ...g, ucis: [...g.ucis, mv.uci] } : g));
      } catch (e) {
        if (alive) setMaiaError(e instanceof Error ? e.message : String(e));
      } finally {
        if (alive) setThinking(false);
      }
    })();
    return () => {
      alive = false;
      setThinking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, retry, outcome?.reason, userColor]);

  // ---- your move ----
  const onMove = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      const g = gameRef.current;
      const { chess: c } = replay(g.ucis);
      if (c.turn() !== g.userColor || g.resigned || detectOutcome(c)) return false;
      const m = tryMove(c.fen(), from, to, promotion);
      if (!m) return false;
      setHintFen(null);
      setDialogOpen(true);
      setGame({ ...g, ucis: [...g.ucis, m.uci] });
      return true;
    },
    [setGame],
  );

  const takeback = () => {
    const n = takebackCount(moves, userColor);
    if (n === 0 || game.resigned) return;
    setHintFen(null);
    setDialogOpen(true);
    setGame({ ...game, ucis: game.ucis.slice(0, game.ucis.length - n) });
  };

  const resign = () => {
    if (outcome) return;
    if (!window.confirm('Resign this game?')) return;
    setDialogOpen(true);
    setGame({ ...game, resigned: userColor });
  };

  // ---- coach (Maia at coach rating) ----
  const hint = useMaiaPrediction(userTurn && hintFen === fen ? fen : null, settings.coachElo, game.oppElo);
  const lastUser: PlayedMove | undefined = [...moves].reverse().find((m) => m.color === userColor);
  const fbCoach = useMaiaPrediction(lastUser ? lastUser.fenBefore : null, settings.coachElo, game.oppElo);
  const fbSelf = useMaiaPrediction(lastUser ? lastUser.fenBefore : null, game.userElo, game.oppElo);

  // ---- Stockfish eval bar ----
  const { getEngine } = useEngine();
  const live = useLiveEval(getEngine, fen, settings.showEvalBar && active, 14);
  const mateWinner = checkmateWinner(fen);
  const score = live.evaluation && live.evaluation.fen === fen ? live.evaluation.lines[0]?.score : undefined;

  // ---- board ----
  const last = moves[moves.length - 1];
  const lastMove = last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : null;
  const arrows = useMemo<BoardArrow[]>(() => {
    if (!hint.pred || hintFen !== fen) return [];
    const colors = [MAIA_ARROW, MAIA_ARROW_2, MAIA_ARROW_3];
    return hint.pred.moves
      .slice(0, 3)
      .map((m, i) => ({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), color: colors[i] }))
      .reverse(); // strongest drawn last (on top)
  }, [hint.pred, hintFen, fen]);

  const showBar = settings.showEvalBar;
  const layout = useBoardLayout(showBar);

  const topColor: Color = orientation === 'white' ? 'b' : 'w';
  const bottomColor: Color = topColor === 'w' ? 'b' : 'w';
  const plate = (c: Color) => (
    <PlayerPlate
      color={c}
      name={c === userColor ? 'You' : 'Maia'}
      rating={c === userColor ? game.userElo : game.oppElo}
      fen={fen}
      active={!outcome && turn === c}
    />
  );

  // ---- PGN ----
  const pgnInfo = () => ({
    white: userColor === 'w' ? 'You' : 'Maia',
    black: userColor === 'b' ? 'You' : 'Maia',
    whiteElo: userColor === 'w' ? game.userElo : game.oppElo,
    blackElo: userColor === 'b' ? game.userElo : game.oppElo,
    result: outcome?.result ?? '*',
    termination: outcome ? describeTermination(outcome, userColor) : undefined,
    date: new Date(game.startedAt),
  });
  const pgn = () => buildPgn(moves.map((m) => m.san), pgnInfo());

  const copyPgn = async () => {
    try {
      await navigator.clipboard.writeText(pgn());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt('Copy the PGN:', pgn());
    }
  };
  const downloadPgn = () => {
    const blob = new Blob([pgn()], { type: 'application/x-chess-pgn' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `maia-${game.oppElo}-${new Date(game.startedAt).toISOString().slice(0, 10)}.pgn`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const review = () => onReview?.(pgn(), userColor === 'w' ? 'white' : 'black');

  let status: string;
  if (outcome) {
    const d = describeOutcome(outcome, userColor);
    status = `${d.title} — ${d.detail}`;
  } else if (turn === userColor) status = chess.inCheck() ? 'Your move — you are in check!' : 'Your move';
  else status = maiaError ? 'Maia could not move' : `${maiaName(game.oppElo)} is thinking…`;

  const board = (
    <BoardColumn
      layout={layout}
      orientation={orientation}
      top={plate(topColor)}
      bottom={plate(bottomColor)}
      evalBar={
        showBar ? (
          <EvalBar
            score={score}
            orientation={orientation}
            height={layout.boardSize}
            fen={fen}
            resultLabel={mateWinner ? (mateWinner === 'w' ? '1-0' : '0-1') : outcome && !outcome.winner ? '½-½' : undefined}
            loading={live.loading}
            width={layout.barW}
          />
        ) : null
      }
      overlay={
        outcome && dialogOpen ? (
          <GameOverDialog
            outcome={outcome}
            userColor={userColor}
            plies={moves.length}
            onReview={onReview ? review : undefined}
            onNewGame={onNewGame}
            onClose={() => setDialogOpen(false)}
          />
        ) : null
      }
    >
      <Board
        id="play-board"
        fen={fen}
        orientation={orientation}
        width={layout.boardSize}
        lastMove={lastMove}
        arrows={arrows}
        onMove={userTurn ? onMove : undefined}
      />
    </BoardColumn>
  );

  const panel = (
    <SidePanel
      className="play-panel"
      icon={<PlayIcon />}
      title={`vs ${maiaName(game.oppElo)}`}
      actions={
        <>
          <HeaderButton title="Flip board" onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}>
            <FlipIcon />
          </HeaderButton>
          <HeaderButton
            title="New game"
            onClick={() => (outcome || moves.length === 0 || window.confirm('Abandon this game and start a new one?')) && onNewGame()}
          >
            <PlusIcon />
          </HeaderButton>
        </>
      }
      footer={
        <div className="nav-controls play-controls">
          <div className="play-buttons">
            <button type="button" className="nav-btn" onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} title="Flip board">
              ⇅ Flip
            </button>
            <button type="button" className="nav-btn" onClick={resign} disabled={!!outcome || moves.length === 0} title="Resign">
              ⚑ Resign
            </button>
            <button type="button" className="nav-btn" onClick={() => void copyPgn()} disabled={moves.length === 0} title="Copy PGN to clipboard">
              {copied ? '✓ Copied' : '⧉ PGN'}
            </button>
            <button type="button" className="nav-btn" onClick={downloadPgn} disabled={moves.length === 0} title="Download PGN">
              ⤓ Save
            </button>
          </div>
        </div>
      }
    >
      <div className={`play-status${outcome ? ' over' : turn === userColor ? ' you' : ''}`}>
        {thinking && !outcome ? <span className="think-dots" aria-hidden /> : null}
        {status}
      </div>
      {maiaError ? (
        <div className="error">
          {maiaError}{' '}
          <button type="button" className="btn small" onClick={() => setRetry((r) => r + 1)}>
            Retry
          </button>
        </div>
      ) : null}
      <MaiaStatus compact />

      <div className="coach">
        <div className="coach-head gr-coach-row">
          <div className="gr-coach-figure">
            <CoachAvatar size={92} />
          </div>
          <div className="coach-bubble gr-bubble">
            <div className="coach-title">
              Coach <span className="human-elo">({settings.coachElo})</span>
              {score && settings.showEvalBar ? <span className="eval-chip even">{formatScore(score)}</span> : null}
            </div>
            <CoachFeedback
              lastUser={lastUser}
              coachElo={settings.coachElo}
              userElo={game.userElo}
              coach={fbCoach.pred}
              self={fbSelf.pred}
              loading={fbCoach.loading || fbSelf.loading}
            />
            {userTurn && hintFen === fen ? (
              <div className="hint-box">
                <div className="hl-label">
                  <span className="maia-dot" aria-hidden /> A {settings.coachElo} player would consider:
                </div>
                {hint.pred ? (
                  hint.pred.moves.slice(0, 3).map((m, i) => (
                    <div key={m.uci} className="hl-row">
                      <span className="hl-elo">
                        {i + 1}. <b>{m.san}</b>
                      </span>
                      <span className="hl-bar">
                        <span className="hl-fill" style={{ width: `${Math.max(1, m.prob * 100)}%`, opacity: 1 - i * 0.25 }} />
                      </span>
                      <span className="hl-pct">{pct(m.prob)}</span>
                    </div>
                  ))
                ) : (
                  <div className="muted-dark">{hint.error ?? 'Thinking…'}</div>
                )}
              </div>
            ) : null}
          </div>
        </div>
        <div className="coach-actions">
          <button
            type="button"
            className={`btn${hintFen === fen ? ' on' : ''}`}
            disabled={!userTurn}
            onClick={() => setHintFen((h) => (h === fen ? null : fen))}
            title="Show the coach's top 3 moves here"
          >
            ✦ {hintFen === fen ? 'Hide hint' : 'Hint'}
          </button>
          <button type="button" className="btn" onClick={takeback} disabled={takebackCount(moves, userColor) === 0 || !!game.resigned} title="Undo your last move">
            ↶ Takeback
          </button>
        </div>
      </div>

      <PlayMoveList moves={moves} />

      {outcome && onReview ? (
        <button type="button" className="btn primary" onClick={review}>
          ★ Review this game
        </button>
      ) : null}
    </SidePanel>
  );

  return <GameLayout layout={layout} board={board} panel={panel} />;
}

function describeTermination(o: GameOutcome, userColor: Color): string {
  if (o.reason === 'resignation') return `${o.winner === userColor ? 'Maia' : 'You'} resigned`;
  if (!o.winner) return `Draw by ${o.reason}`;
  return `${o.winner === userColor ? 'You' : 'Maia'} won by ${o.reason}`;
}

function CoachFeedback({
  lastUser,
  coachElo,
  userElo,
  coach,
  self,
  loading,
}: {
  lastUser?: PlayedMove;
  coachElo: number;
  userElo: number;
  coach: MaiaPrediction | null;
  self: MaiaPrediction | null;
  loading: boolean;
}) {
  if (!lastUser) {
    return <div className="coach-text">Make your move. Press Hint to see what a {coachElo} player would consider.</div>;
  }
  if (!coach || !self) {
    return <div className="coach-text muted-dark">{loading ? `Comparing ${lastUser.san} with a ${coachElo} player…` : ''}</div>;
  }
  const top = coach.moves[0];
  const pCoach = maiaProbOf(coach, lastUser.uci);
  const pSelf = maiaProbOf(self, lastUser.uci);
  const same = top.uci === lastUser.uci;
  let verdict: string;
  if (same) verdict = `Nice — ${lastUser.san} is exactly what a ${coachElo} player would most likely play.`;
  else if (pCoach >= 0.15) verdict = `${lastUser.san} is a reasonable choice for a ${coachElo} player too.`;
  else if (pCoach >= 0.03) verdict = `A ${coachElo} player would usually prefer ${top.san}.`;
  else verdict = `A ${coachElo} player would rarely play ${lastUser.san} — ${top.san} was the natural move.`;
  return (
    <div className="human-box">
      <div className="coach-text">{verdict}</div>
      {!same ? (
        <div className="human-top">
          <span className="maia-dot" aria-hidden /> {coachElo} pick: <b>{top.san}</b>
          <span className="prob-chip">{pct(top.prob)}</span>
        </div>
      ) : null}
      <div className="human-likely">
        <div className="hl-label">
          How likely was <b>{lastUser.san}</b>?
        </div>
        <ProbRow label={`At ${userElo}`} p={pSelf} />
        {userElo !== coachElo ? <ProbRow label={`At ${coachElo}`} p={pCoach} /> : null}
      </div>
    </div>
  );
}

function ProbRow({ label, p }: { label: string; p: number }) {
  return (
    <div className="hl-row">
      <span className="hl-elo">{label}</span>
      <span className="hl-bar">
        <span className="hl-fill" style={{ width: `${Math.max(1, p * 100)}%` }} />
      </span>
      <span className="hl-pct">{pct(p)}</span>
    </div>
  );
}

function PlayMoveList({ moves }: { moves: PlayedMove[] }) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [moves.length]);
  if (moves.length === 0) return <div className="move-list play-moves"><div className="mv-empty">No moves yet.</div></div>;
  const rows: { n: number; w?: PlayedMove; b?: PlayedMove }[] = [];
  for (const m of moves) {
    const n = Number(m.fenBefore.split(' ')[5]) || 1;
    if (m.color === 'w' || rows.length === 0) rows.push({ n, [m.color]: m });
    else rows[rows.length - 1].b = m;
  }
  return (
    <div className="move-list play-moves">
      {rows.map((r, i) => (
        <div key={i} className={`mv-row${i % 2 ? ' odd' : ''}`}>
          <span className="mv-num">{r.n}.</span>
          <span className={`mv empty${r.w && r.w === moves[moves.length - 1] ? ' active' : ''}`}>{r.w?.san ?? '…'}</span>
          <span className={`mv empty${r.b && r.b === moves[moves.length - 1] ? ' active' : ''}`}>{r.b?.san ?? ''}</span>
        </div>
      ))}
      <div ref={endRef} />
    </div>
  );
}

function GameOverDialog({
  outcome,
  userColor,
  plies,
  onReview,
  onNewGame,
  onClose,
}: {
  outcome: GameOutcome;
  userColor: Color;
  plies: number;
  onReview?: () => void;
  onNewGame: () => void;
  onClose: () => void;
}) {
  const d = describeOutcome(outcome, userColor);
  const cls = !outcome.winner ? 'draw' : outcome.winner === userColor ? 'win' : 'loss';
  return (
    <div className="gameover-backdrop" role="dialog" aria-modal="true" aria-label="Game over">
      <div className={`gameover ${cls}`}>
        <button type="button" className="gameover-close" onClick={onClose} aria-label="Close">
          ×
        </button>
        <div className="gameover-result">{outcome.result.replace('1/2-1/2', '½-½')}</div>
        <h2>{d.title}</h2>
        <p className="muted">
          {d.detail} · {Math.ceil(plies / 2)} moves
        </p>
        {onReview && plies > 0 ? (
          <button type="button" className="btn primary wide" onClick={onReview}>
            ★ Review this game
          </button>
        ) : null}
        <button type="button" className="btn wide" onClick={onNewGame}>
          New game
        </button>
      </div>
    </div>
  );
}
