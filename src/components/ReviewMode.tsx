import { useCallback, useEffect, useRef, useState } from 'react';
import { reviewGame } from '../analysis';
import type { StockfishEngine } from '../engine';
import { fetchGameByUrl, parsePgn } from '../import';
import type { GameReview, ParsedGame } from '../types';
import { useEngine } from '../hooks/useEngine';
import { AnalyzingView } from './AnalyzingView';
import { LoadPanel, USER_KEY } from './LoadPanel';
import { ReviewView } from './ReviewView';

type Phase =
  | { kind: 'load' }
  | { kind: 'analyzing'; game: ParsedGame }
  | { kind: 'review'; review: GameReview };

const DEPTH_KEY = 'game-review:depth';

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
  const { getEngine, killEngine, stopEngine } = useEngine();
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
        const engine: StockfishEngine = await getEngine();
        if (id !== runId.current) return;
        setStatus('');
        const evaluate = (fen: string) => {
          if (id !== runId.current) return Promise.reject(new CancelledError('cancelled'));
          return engine.analyze(fen, { depth, multipv: 2 });
        };
        const review = await reviewGame(game, evaluate, (done, total) => {
          if (id === runId.current) setProgress({ done, total });
        });
        if (id !== runId.current) return;
        setPhase({ kind: 'review', review });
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

  if (phase.kind === 'analyzing') {
    return <AnalyzingView game={phase.game} done={progress.done} total={progress.total} depth={depth} status={status} onCancel={cancel} />;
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
      />
    );
  }
  return (
    <div className="load-screen">
      <LoadPanel depth={depth} onDepthChange={setDepth} onLoad={(g) => void startReview(g)} />
      {error ? <div className="error global-error">{error}</div> : null}
    </div>
  );
}
