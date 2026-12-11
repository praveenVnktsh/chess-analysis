import { useCallback, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { winChance } from '../analysis';
import type { Engine } from '../engine';
import { lookupOpening } from '../openings';
import type { GameReview, MoveAnalysis, Score } from '../types';
import { useKeyboardNav } from '../hooks/useKeyboardNav';
import { useLiveEval } from '../hooks/useLiveEval';
import { useMaiaPrediction } from '../hooks/useMaia';
import { useSettings } from '../hooks/useSettings';
import { Board, type BoardArrow } from './Board';
import { checkmateWinner, uciLineToSan } from './chessUtils';
import { CoachActions, CoachPanel, type CoachPanelProps } from './CoachPanel';
import { EvalBar } from './EvalBar';
import { EvalGraph } from './EvalGraph';
import { MoveList } from './MoveList';
import { NavControls } from './NavControls';
import { PlayerPlate } from './PlayerPlate';
import { ReviewSummary } from './ReviewSummary';
import { StrongHumanMove } from './StrongHumanMove';
import { MAIA_ARROW } from './maiaUi';
import { BackIcon, BoardColumn, FlipIcon, GameLayout, HeaderButton, PlusIcon, ReviewIcon, SidePanel, useBoardLayout } from './layout/Frame';

interface Props {
  review: GameReview;
  getEngine: () => Promise<Engine>;
  initialOrientation: 'white' | 'black';
  onNewGame: () => void;
  /** False while the review is hidden behind another mode (disables keyboard navigation). */
  active?: boolean;
  /** Background refinement progress (deeper second pass), shown as a pill in the panel. */
  refining?: { done: number; total: number; depth: number };
}

interface RetryState {
  targetUci: string;
  targetSan: string;
  acceptable: string[]; // UCI moves accepted as correct
  status: 'waiting' | 'correct' | 'wrong';
  tried?: string;
}

interface Exploration {
  base: number; // game ply the side line branches from
  ucis: string[];
  sans: string[];
  fens: string[];
  cursor: number; // index into ucis, -1 = at base position
  retry?: RetryState;
}

const BEST_ARROW = 'rgba(110, 190, 60, 0.85)';
const ENGINE_ARROW = 'rgba(70, 150, 230, 0.85)';
const NO_ARROW_FOR = new Set(['best', 'brilliant', 'great', 'book', 'forced']);

function uciToMove(uci: string) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined };
}

/** The full review screen: board with eval bar, coach, summary, graph, moves and navigation. */
export function ReviewView({ review, getEngine, initialOrientation, onNewGame, active = true, refining }: Props) {
  const [settings] = useSettings();
  const { game, moves } = review;
  const total = moves.length;
  const [ply, setPly] = useState(0);
  // Latest requested ply (ahead of `ply` while a keyboard transition is pending), so bursts of
  // arrow-key presses step from the newest target instead of a stale render's ply.
  const plyRef = useRef(0);
  const [orientation, setOrientation] = useState<'white' | 'black'>(initialOrientation);
  const [explore, setExplore] = useState<Exploration | null>(null);
  const [showBest, setShowBest] = useState(false);
  const [tab, setTab] = useState<'summary' | 'moves'>('summary');

  const goTo = useCallback(
    (p: number) => {
      const clamped = Math.max(0, Math.min(total, p));
      setExplore(null);
      plyRef.current = clamped;
      setPly(clamped);
      if (clamped > 0) setTab('moves');
    },
    [total],
  );

  const gameFen = useCallback((p: number) => (p === 0 ? game.startFen : moves[p - 1].move.fenAfter), [game.startFen, moves]);

  // ---- derived position state ----
  const fen = explore ? (explore.cursor >= 0 ? explore.fens[explore.cursor] : gameFen(explore.base)) : gameFen(ply);
  const displayPly = explore ? explore.base : ply;
  const current: MoveAnalysis | undefined = !explore && ply > 0 ? moves[ply - 1] : undefined;

  let lastMoveUci: string | undefined;
  if (explore) lastMoveUci = explore.cursor >= 0 ? explore.ucis[explore.cursor] : explore.base > 0 ? moves[explore.base - 1].move.uci : undefined;
  else lastMoveUci = current?.move.uci;
  const lastMove = lastMoveUci ? { from: lastMoveUci.slice(0, 2), to: lastMoveUci.slice(2, 4) } : null;

  const live = useLiveEval(getEngine, explore ? fen : null, !!explore, 16);

  const gameScore: Score | undefined = (ply === 0 ? review.initialEval : moves[ply - 1].evalAfter).lines[0]?.score;
  // In explore mode only trust a live score for the position on the board; while it loads, keep the
  // last confirmed score (the game score at the branch point, or the previous explore position).
  const confirmedScore = explore ? (live.evaluation?.fen === fen ? live.evaluation.lines[0]?.score : undefined) : gameScore;
  const [keptScore, setKeptScore] = useState<Score | undefined>(confirmedScore);
  if (confirmedScore !== undefined && confirmedScore !== keptScore) setKeptScore(confirmedScore);
  const barScore = confirmedScore ?? keptScore;
  const mateWinner = checkmateWinner(fen);
  const resultLabel = mateWinner ? (mateWinner === 'w' ? '1-0' : '0-1') : undefined;

  // Maia "strong human move" at the coach rating for the position before the current move (lazy, cached).
  const h = game.headers;
  const moverElo = current ? ((current.move.color === 'w' ? h.whiteElo : h.blackElo) ?? settings.userElo) : settings.userElo;
  const opponentElo = current ? ((current.move.color === 'w' ? h.blackElo : h.whiteElo) ?? settings.userElo) : settings.userElo;
  const maia = useMaiaPrediction(current ? current.move.fenBefore : null, settings.coachElo, opponentElo);
  const maiaTop = maia.pred?.moves[0]?.uci;

  const arrows = useMemo<BoardArrow[]>(() => {
    if (explore) {
      if (explore.retry && explore.retry.status !== 'correct') return [];
      const pv = live.evaluation?.lines[0]?.pv;
      if (pv && pv[0] && live.evaluation?.fen === fen) return [{ from: pv[0].slice(0, 2), to: pv[0].slice(2, 4), color: ENGINE_ARROW }];
      return [];
    }
    if (!current) return [];
    const out: BoardArrow[] = [];
    const showBestArrow = !NO_ARROW_FOR.has(current.classification) && !!current.bestMoveUci && current.bestMoveUci !== current.move.uci;
    // Maia's move (purple) unless it is the move that was played or identical to the engine arrow.
    if (maiaTop && maiaTop !== current.move.uci && !(showBestArrow && maiaTop === current.bestMoveUci)) {
      out.push({ from: maiaTop.slice(0, 2), to: maiaTop.slice(2, 4), color: MAIA_ARROW });
    }
    if (showBestArrow) {
      const b = current.bestMoveUci;
      out.push({ from: b.slice(0, 2), to: b.slice(2, 4), color: BEST_ARROW });
    }
    return out;
  }, [explore, live.evaluation, fen, current, maiaTop]);

  const bestLine = useMemo(() => {
    if (!current) return [];
    const pv = current.evalBefore.lines[0]?.pv ?? [];
    return uciLineToSan(current.move.fenBefore, pv.length ? pv : [current.bestMoveUci], 12);
  }, [current]);

  const exploreBestLine = useMemo(() => {
    const ev = live.evaluation;
    if (!explore || !ev || ev.fen !== fen) return [];
    return uciLineToSan(fen, ev.lines[0]?.pv ?? [], 10);
  }, [explore, live.evaluation, fen]);

  const opening = useMemo(() => {
    if (current?.opening) return current.opening;
    if (displayPly === 0) return review.opening;
    try {
      return lookupOpening(fen) ?? undefined;
    } catch {
      return undefined;
    }
  }, [current, displayPly, review.opening, fen]);

  // ---- clocks at the displayed ply ----
  const clocks = useMemo(() => {
    let w: number | undefined;
    let b: number | undefined;
    for (let i = 0; i < displayPly && i < total; i++) {
      const m = moves[i].move;
      if (m.clock === undefined) continue;
      if (m.color === 'w') w = m.clock;
      else b = m.clock;
    }
    // Before a side has moved, show its starting clock if we can infer it from the first move.
    if (w === undefined) w = moves.find((m) => m.move.color === 'w')?.move.clock;
    if (b === undefined) b = moves.find((m) => m.move.color === 'b')?.move.clock;
    return { w, b };
  }, [displayPly, moves, total]);

  // ---- moves on the board ----
  const exploreRef = useRef(explore);
  exploreRef.current = explore;

  const playExploreMove = useCallback(
    (baseState: Exploration, uci: string): Exploration | null => {
      const fromFen = baseState.cursor >= 0 ? baseState.fens[baseState.cursor] : gameFen(baseState.base);
      const chess = new Chess(fromFen);
      let san: string;
      try {
        san = chess.move(uciToMove(uci)).san;
      } catch {
        return null;
      }
      const keep = baseState.cursor + 1;
      return {
        ...baseState,
        ucis: [...baseState.ucis.slice(0, keep), uci],
        sans: [...baseState.sans.slice(0, keep), san],
        fens: [...baseState.fens.slice(0, keep), chess.fen()],
        cursor: keep,
      };
    },
    [gameFen],
  );

  const onMove = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      const chess = new Chess(fen);
      let played;
      try {
        played = chess.move({ from, to, promotion: promotion ?? 'q' });
      } catch {
        return false;
      }
      const uci = played.from + played.to + (played.promotion ?? '');
      const ex = exploreRef.current;

      if (ex?.retry) {
        if (ex.retry.status === 'correct') {
          const next = playExploreMove({ ...ex, retry: undefined }, uci);
          if (next) setExplore(next);
          return !!next;
        }
        if (ex.retry.acceptable.includes(uci)) {
          const next = playExploreMove(ex, uci);
          if (next) setExplore({ ...next, retry: { ...ex.retry, status: 'correct', tried: played.san } });
          return true;
        }
        setExplore({ ...ex, retry: { ...ex.retry, status: 'wrong', tried: played.san } });
        return false;
      }

      // Back on the game line?
      const basePly = ex ? (ex.cursor < 0 ? ex.base : -1) : ply;
      if (basePly >= 0 && basePly < total && moves[basePly].move.uci === uci) {
        goTo(basePly + 1);
        return true;
      }
      const start: Exploration = ex ?? { base: ply, ucis: [], sans: [], fens: [], cursor: -1 };
      const next = playExploreMove(start, uci);
      if (!next) return false;
      setExplore(next);
      return true;
    },
    [fen, ply, total, moves, goTo, playExploreMove],
  );

  const onRetry = useCallback(() => {
    if (!current) return;
    const color = current.move.color;
    const lines = current.evalBefore.lines;
    const bestWc = lines[0] ? winChance(lines[0].score, color) : 0;
    const acceptable = new Set<string>([current.bestMoveUci]);
    for (const l of lines) {
      if (l.pv[0] && bestWc - winChance(l.score, color) <= 2) acceptable.add(l.pv[0]);
    }
    acceptable.delete(current.move.uci);
    setExplore({
      base: current.move.ply - 1,
      ucis: [],
      sans: [],
      fens: [],
      cursor: -1,
      retry: { targetUci: current.bestMoveUci, targetSan: current.bestMoveSan, acceptable: [...acceptable], status: 'waiting' },
    });
  }, [current]);

  const onPlayBestLine = useCallback(
    (upto: number) => {
      const ex = exploreRef.current;
      if (ex?.retry) {
        const solved = playExploreMove({ ...ex, ucis: [], sans: [], fens: [], cursor: -1 }, ex.retry.targetUci);
        if (solved) setExplore({ ...solved, retry: { ...ex.retry, status: 'correct', tried: ex.retry.targetSan } });
        return;
      }
      if (!current) return;
      const pv = current.evalBefore.lines[0]?.pv?.length ? current.evalBefore.lines[0].pv : [current.bestMoveUci];
      let state: Exploration = { base: current.move.ply - 1, ucis: [], sans: [], fens: [], cursor: -1 };
      for (const u of pv.slice(0, upto + 1)) {
        const n = playExploreMove(state, u);
        if (!n) break;
        state = n;
      }
      setExplore(state);
    },
    [current, playExploreMove],
  );

  // ---- navigation ----
  const prev = useCallback(() => {
    const ex = exploreRef.current;
    if (ex) {
      if (ex.cursor >= 0 && !ex.retry) setExplore({ ...ex, cursor: ex.cursor - 1 });
      else goTo(ex.retry ? ex.base + 1 : ex.base);
      return;
    }
    goTo(plyRef.current - 1);
  }, [goTo]);
  const next = useCallback(() => {
    const ex = exploreRef.current;
    if (ex) {
      if (ex.cursor < ex.ucis.length - 1) setExplore({ ...ex, cursor: ex.cursor + 1 });
      return;
    }
    goTo(plyRef.current + 1);
  }, [goTo]);
  const first = useCallback(() => goTo(0), [goTo]);
  const last = useCallback(() => goTo(total), [goTo, total]);
  const flip = useCallback(() => setOrientation((o) => (o === 'white' ? 'black' : 'white')), []);
  const backToGame = useCallback(() => {
    const ex = exploreRef.current;
    if (!ex) return;
    goTo(ex.retry ? ex.base + 1 : ex.base);
  }, [goTo]);

  useKeyboardNav({ prev, next, first, last, flip }, active);

  // ---- sizing ----
  const showBar = settings.showEvalBar;
  const layout = useBoardLayout(showBar);

  const topColor: 'w' | 'b' = orientation === 'white' ? 'b' : 'w';
  const bottomColor: 'w' | 'b' = topColor === 'w' ? 'b' : 'w';
  const plate = (c: 'w' | 'b') => (
    <PlayerPlate
      color={c}
      name={c === 'w' ? h.white : h.black}
      rating={c === 'w' ? h.whiteElo : h.blackElo}
      clock={c === 'w' ? clocks.w : clocks.b}
      fen={fen}
      active={fen.split(' ')[1] === c}
    />
  );

  const variation = explore
    ? { base: explore.base, sans: explore.sans, activeIndex: explore.cursor, onSelect: (i: number) => setExplore({ ...explore, cursor: i }) }
    : null;

  const coachProps: CoachPanelProps = {
    analysis: current,
    opening,
    gameResult: h.result,
    isLastPly: !explore && ply === total,
    bestLine,
    showBest,
    onToggleBest: () => setShowBest((s) => !s),
    onPlayBestLine,
    onRetry,
    onNext: () => goTo(ply + 1),
    exploring: explore
      ? {
          sans: explore.sans.slice(0, explore.cursor + 1),
          evaluation: live.evaluation && live.evaluation.fen === fen ? live.evaluation : null,
          loading: live.loading,
          bestLine: exploreBestLine,
          retry: explore.retry
            ? { target: explore.retry.targetSan, status: explore.retry.status, tried: explore.retry.tried }
            : undefined,
        }
      : null,
    onBackToGame: backToGame,
    humanSlot: current ? (
      <StrongHumanMove analysis={current} moverElo={moverElo} opponentElo={opponentElo} coachElo={settings.coachElo} />
    ) : null,
    actionsPlacement: 'none',
  };

  const summaryMode = tab === 'summary' && !explore;

  const board = (
    <BoardColumn
      layout={layout}
      orientation={orientation}
      top={plate(topColor)}
      bottom={plate(bottomColor)}
      evalBar={
        showBar ? (
          <EvalBar
            score={barScore}
            orientation={orientation}
            height={layout.boardSize}
            fen={fen}
            resultLabel={resultLabel}
            loading={!!explore && live.loading}
            width={layout.barW}
          />
        ) : null
      }
    >
      <Board
        fen={fen}
        orientation={orientation}
        width={layout.boardSize}
        lastMove={lastMove}
        classification={!explore && current ? current.classification : null}
        arrows={arrows}
        onMove={onMove}
      />
    </BoardColumn>
  );

  const panel = (
    <SidePanel
      className="review-panel gr-panel"
      icon={<ReviewIcon />}
      title="Game Review"
      leading={
        !summaryMode ? (
          <HeaderButton title="Report" onClick={() => setTab('summary')}>
            <BackIcon />
          </HeaderButton>
        ) : null
      }
      actions={
        <>
          <HeaderButton title="Flip board (F)" onClick={flip}>
            <FlipIcon />
          </HeaderButton>
          <HeaderButton title="New game" onClick={onNewGame}>
            <PlusIcon />
          </HeaderButton>
        </>
      }
      subheader={
        refining ? (
          <div className="refine-pill" role="status">
            <span className="refine-bar" style={{ width: `${Math.round((100 * refining.done) / Math.max(1, refining.total))}%` }} />
            <span className="refine-text">
              Refining to depth {refining.depth}… {Math.round((100 * refining.done) / Math.max(1, refining.total))}%
            </span>
          </div>
        ) : null
      }
      footer={
        summaryMode ? (
          <button
            type="button"
            className="cta-btn"
            onClick={() => {
              setTab('moves');
              if (ply === 0) goTo(1);
            }}
          >
            {ply === 0 ? 'Start Review' : 'Continue Review'}
          </button>
        ) : (
          <>
          <CoachActions {...coachProps} />
          <NavControls
            onFirst={first}
            onPrev={prev}
            onNext={next}
            onLast={last}
            onFlip={flip}
            atStart={!explore && ply === 0}
            atEnd={!explore && ply === total}
            exploring={false /* CoachActions shows 'Back to game' */}
            onBackToGame={backToGame}
          />
          </>
        )
      }
    >
      <CoachPanel {...coachProps} />
      <EvalGraph review={review} ply={displayPly} onSelect={goTo} />
      {summaryMode ? (
        <ReviewSummary review={review} />
      ) : (
        <>
          {opening ? (
            <div className="opening-line">
              <span className="eco">{opening.eco}</span> {opening.name}
            </div>
          ) : null}
          <MoveList moves={moves} ply={ply} onSelect={goTo} variation={variation} />
        </>
      )}
    </SidePanel>
  );

  return <GameLayout layout={layout} board={board} panel={panel} />;
}
