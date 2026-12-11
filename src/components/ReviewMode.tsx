import { useCallback, useEffect, useRef, useState } from 'react';
import { reviewGame } from '../analysis';
import { loadCachedReview, saveCachedReview } from '../analysis/reviewCache';
import { EnginePool } from '../engine';
import { fetchGameByUrl, parsePgn } from '../import';
import type { GameReview, ParsedGame } from '../types';
import { useEngine } from '../hooks/useEngine';
import { AnalyzingView } from './AnalyzingView';
import { LoadPanel, USER_KEY } from './LoadPanel';
import { ReviewView } from './ReviewView';
import { Board } from './Board';
import { EvalBar } from './EvalBar';
import { PlayerPlate } from './PlayerPlate';
import { BoardColumn, GameLayout, ReviewIcon, SidePanel, useBoardLayout } from './layout/Frame';
import { useSettings } from '../hooks/useSettings';
import type { ReactNode } from 'react';

type Phase =
  | { kind: 'load' }
  | { kind: 'analyzing'; game: ParsedGame }
  | { kind: 'review'; review: GameReview; refining?: { done: number; total: number; depth: number } };

const DEPTH_KEY = 'game-review:depth';
/** Depth of the instant first pass; the chosen depth then refines it in the background. */
const QUICK_DEPTH = 10;

class CancelledError extends Error {}

/** A game handed over from another mode (e.g. Play → "Review this game"). `id` changes per request. */
export interface ReviewRequest {
  id: number;
  pgn: string;
  orientation?: 'white' | 'black';
}

interface Props {
  /** False while another mode is shown: keyboard navigation is disabled. */
  active: boolean;
  /** When this changes, the given game is analysed and reviewed immediately. */
  request?: ReviewRequest | null;
}

/** Review mode: load a game, analyse it with Stockfish, then step through the review. */
export function ReviewMode({ active, request }: Props) {
  const [phase, setPhase] = useState<Phase>({ kind: 'load' });
  const [depth, setDepth] = useState<number>(() => Number(localStorage.getItem(DEPTH_KEY)) || 18);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { getEngine, killEngine, stopEngine } = useEngine({ pool: true });

  // Boot the worker pool up front so it is warm by the time a game is loaded.
  // Deferred a tick so React StrictMode's mount/unmount/mount in dev does not spawn a pool and
  // terminate it mid-load: Chrome can leave those workers' script fetches pending, starving the
  // 6-connections-per-host limit so the real pool never finishes loading ("Starting engine…" forever).
  useEffect(() => {
    const t = setTimeout(() => {
      getEngine().catch(() => {});
    }, 0);
    return () => clearTimeout(t);
  }, [getEngine]);
  const runId = useRef(0);

  useEffect(() => {
    localStorage.setItem(DEPTH_KEY, String(depth));
  }, [depth]);

  const startReview = useCallback(
    async (game: ParsedGame) => {
      if (game.moves.length === 0) {
        setError('This game has no moves to review.');
        return;
      }
      const id = ++runId.current;
      setError(null);
      setProgress({ done: 0, total: game.moves.length + 1 });
      setStatus('Starting engine…');
      setPhase({ kind: 'analyzing', game });
      try {
        const cached = await loadCachedReview(game, depth);
        if (id !== runId.current) return;
        if (cached) {
          setPhase({ kind: 'review', review: cached });
          return;
        }
        const engine = await getEngine();
        if (id !== runId.current) return;
        setStatus('');
        const concurrency = engine instanceof EnginePool ? engine.size : 1;
        const run = (d: number, onProgress: (done: number, total: number) => void) =>
          reviewGame(
            game,
            (fen) => {
              if (id !== runId.current) return Promise.reject(new CancelledError('cancelled'));
              return engine.analyze(fen, { depth: d, multipv: 2 });
            },
            (done, total) => {
              if (id === runId.current) onProgress(done, total);
            },
            { concurrency },
          );

        // Pass 1: shallow, shows the full review almost immediately.
        const quickDepth = Math.min(QUICK_DEPTH, depth);
        const quick = await run(quickDepth, (done, total) => setProgress({ done, total }));
        if (id !== runId.current) return;
        if (quickDepth >= depth) {
          setPhase({ kind: 'review', review: quick });
          void saveCachedReview(quick, depth);
          return;
        }
        const total = game.moves.length + 1;
        setPhase({ kind: 'review', review: quick, refining: { done: 0, total, depth } });

        // Pass 2: the chosen depth, replacing the quick review in place when done.
        const deep = await run(depth, (done, t) =>
          setPhase((p) => (p.kind === 'review' && p.refining ? { ...p, refining: { done, total: t, depth } } : p)),
        );
        if (id !== runId.current) return;
        setPhase({ kind: 'review', review: deep });
        void saveCachedReview(deep, depth);
      } catch (e) {
        if (id !== runId.current || e instanceof CancelledError) return;
        console.error(e);
        setError(`Analysis failed: ${e instanceof Error ? e.message : String(e)}`);
        setPhase({ kind: 'load' });
      }
    },
    [depth, getEngine],
  );

  const cancel = useCallback(() => {
    runId.current++;
    killEngine(); // abort the in-flight search; a fresh engine is created on demand
    setPhase({ kind: 'load' });
  }, [killEngine]);

  const newGame = useCallback(() => {
    runId.current++; // abandon any background refinement
    stopEngine();
    setPhase({ kind: 'load' });
  }, [stopEngine]);

  // Deep links: ?pgn=<pgn text> or ?url=<chess.com game link> start a review immediately.
  // Runs once per mount. Under React StrictMode (dev) the component is mounted, unmounted
  // (useEngine kills the engine, failing that first run) and mounted again: the cleanup marks
  // the first run stale and the second mount starts the review afresh.
  const startReviewRef = useRef(startReview);
  useEffect(() => {
    startReviewRef.current = startReview;
  }, [startReview]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pgn = params.get('pgn');
    const url = params.get('url');
    if (!pgn && !url) return;
    let stale = false;
    (async () => {
      try {
        const text = pgn ?? (await fetchGameByUrl(url!)).pgn;
        if (!stale) await startReviewRef.current(parsePgn(text));
      } catch (e) {
        if (!stale) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      stale = true;
      runId.current++; // abandon a review started by this mount
    };
  }, []);

  // Games handed over from Play mode.
  const [requestOrientation, setRequestOrientation] = useState<{ pgn: string; orientation: 'white' | 'black' } | null>(null);
  const handledRequest = useRef<number | null>(null);
  useEffect(() => {
    if (!request || handledRequest.current === request.id) return;
    handledRequest.current = request.id;
    let game: ParsedGame;
    try {
      game = parsePgn(request.pgn);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase({ kind: 'load' });
      return;
    }
    setRequestOrientation(request.orientation ? { pgn: game.pgn, orientation: request.orientation } : null);
    void startReview(game);
  }, [request, startReview]);

  let orientation: 'white' | 'black' = 'white';
  if (phase.kind === 'review' && requestOrientation && phase.review.game.pgn === requestOrientation.pgn) {
    orientation = requestOrientation.orientation;
  } else if (phase.kind === 'review') {
    const me = (localStorage.getItem(USER_KEY) ?? '').toLowerCase();
    if (me && phase.review.game.headers.black?.toLowerCase() === me) orientation = 'black';
  }

  if (phase.kind === 'review') {
    return (
      <ReviewView
        key={phase.review.game.pgn}
        review={phase.review}
        getEngine={getEngine}
        initialOrientation={orientation}
        onNewGame={newGame}
        active={active}
        refining={phase.refining}
      />
    );
  }
  if (phase.kind === 'analyzing') {
    const g = phase.game;
    return (
      <ReviewShell fen={g.startFen} white={g.headers.white} black={g.headers.black} whiteElo={g.headers.whiteElo} blackElo={g.headers.blackElo}>
        <AnalyzingView game={g} done={progress.done} total={progress.total} depth={depth} status={status} onCancel={cancel} />
      </ReviewShell>
    );
  }
  return (
    <ReviewShell>
      <div className="load-screen">
        <LoadPanel depth={depth} onDepthChange={setDepth} onLoad={(g) => void startReview(g)} />
        {error ? <div className="error global-error">{error}</div> : null}
      </div>
    </ReviewShell>
  );
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** Frame for the load / analyzing phases: a static board on the left, the content in the Game Review panel. */
function ReviewShell({
  fen = START_FEN,
  white,
  black,
  whiteElo,
  blackElo,
  children,
}: {
  fen?: string;
  white?: string;
  black?: string;
  whiteElo?: number;
  blackElo?: number;
  children: ReactNode;
}) {
  const [settings] = useSettings();
  const layout = useBoardLayout(settings.showEvalBar);
  return (
    <GameLayout
      layout={layout}
      board={
        <BoardColumn
          layout={layout}
          orientation="white"
          top={<PlayerPlate color="b" name={black || 'Black'} rating={blackElo} fen={fen} />}
          bottom={<PlayerPlate color="w" name={white || 'White'} rating={whiteElo} fen={fen} />}
          evalBar={
            settings.showEvalBar ? (
              <EvalBar score={undefined} orientation="white" height={layout.boardSize} fen={fen} width={layout.barW} />
            ) : null
          }
        >
          <Board id="review-idle-board" fen={fen} orientation="white" width={layout.boardSize} />
        </BoardColumn>
      }
      panel={
        <SidePanel className="review-panel" icon={<ReviewIcon />} title="Game Review">
          {children}
        </SidePanel>
      }
    />
  );
}
