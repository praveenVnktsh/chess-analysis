import { useCallback, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { winChance } from '../analysis';
import { keyMoments, numberedLine, type KeyMoment } from '../analysis/keyMoments';
import type { Engine } from '../engine';
import { lookupOpening } from '../openings';
import type { GameReview, MoveAnalysis, PositionEval, Score } from '../types';
import { useKeyboardNav } from '../hooks/useKeyboardNav';
import { useLiveEval } from '../hooks/useLiveEval';
import { useSettings } from '../hooks/useSettings';
import { BestLinePanel, type LineKind } from './BestLinePanel';
import { Board, type BoardArrow } from './Board';
import { checkmateWinner, uciLineToSan } from './chessUtils';
import { CoachActions, CoachPanel, type CoachPanelProps } from './CoachPanel';
import { EvalBar } from './EvalBar';
import { EvalGraph } from './EvalGraph';
import { KeyMomentsList } from './KeyMomentsList';
import { USER_KEY } from './LoadPanel';
import { MoveList } from './MoveList';
import { NavControls } from './NavControls';
import { PlayerPlate } from './PlayerPlate';
import { ReviewSummary } from './ReviewSummary';
import { BackIcon, BoardColumn, FlipIcon, GameLayout, HeaderButton, PlusIcon, ReviewIcon, SidePanel, useBoardLayout } from './layout/Frame';

interface Props {
  review: GameReview;
  getEngine: () => Promise<Engine>;
  initialOrientation: 'white' | 'black';
  onNewGame: () => void;
  /** False while the review is hidden behind another screen (disables keyboard navigation). */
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
  /** Set while stepping through the engine's best line or the game continuation. */
  line?: LineKind;
  /** Game ply to return to on "Back to game". */
  returnPly?: number;
}

/** Report (summary), key moments one by one, or every move. */
type Mode = 'report' | 'moments' | 'moves';

const BEST_ARROW = 'rgba(110, 190, 60, 0.85)';
const ENGINE_ARROW = 'rgba(70, 150, 230, 0.85)';
const PLAYED_ARROW = 'rgba(255, 170, 0, 0.8)';
const NO_ARROW_FOR = new Set(['best', 'brilliant', 'great', 'book', 'forced']);
/** Plies of best / played line shown in the stepper. */
const LINE_PLIES = 10;

function uciToMove(uci: string) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined };
}

/** Play UCI moves from `fen`; stops at the first illegal one. */
function buildLine(fen: string, ucis: string[]): { ucis: string[]; sans: string[]; fens: string[] } {
  const out = { ucis: [] as string[], sans: [] as string[], fens: [] as string[] };
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return out;
  }
  for (const u of ucis) {
    try {
      out.sans.push(chess.move(uciToMove(u)).san);
    } catch {
      break;
    }
    out.ucis.push(u);
    out.fens.push(chess.fen());
  }
  return out;
}

/** The user's colour in this game, from the chess.com username saved by the load panel. */
function myColor(review: GameReview): 'w' | 'b' | undefined {
  let me = '';
  try {
    me = (localStorage.getItem(USER_KEY) ?? '').trim().toLowerCase();
  } catch {
    /* ignore */
  }
  if (!me) return undefined;
  const h = review.game.headers;
  if (String(h.white ?? '').toLowerCase() === me) return 'w';
  if (String(h.black ?? '').toLowerCase() === me) return 'b';
  return undefined;
}

/** The full review screen: board with eval bar, coach, key moments, best line, graph, moves and navigation. */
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
  const [mode, setMode] = useState<Mode>('report');

  // ---- key moments ----
  const mine = useMemo(() => myColor(review), [review]);
  const [onlyMine, setOnlyMine] = useState<boolean>(() => mine !== undefined);
  const moments = useMemo(() => keyMoments(review, { color: onlyMine && mine ? mine : undefined }), [review, onlyMine, mine]);
  const momentsRef = useRef(moments);
  momentsRef.current = moments;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const goTo = useCallback(
    (p: number, nextMode?: Mode) => {
      const clamped = Math.max(0, Math.min(total, p));
      setExplore(null);
      plyRef.current = clamped;
      setPly(clamped);
      if (nextMode) setMode(nextMode);
      else if (clamped > 0) setMode((m) => (m === 'report' ? 'moves' : m));
    },
    [total],
  );

  const gameFen = useCallback((p: number) => (p === 0 ? game.startFen : moves[p - 1].move.fenAfter), [game.startFen, moves]);

  // ---- derived position state ----
  const fen = explore ? (explore.cursor >= 0 ? explore.fens[explore.cursor] : gameFen(explore.base)) : gameFen(ply);
  const displayPly = explore ? (explore.line === 'played' ? explore.base + explore.cursor + 1 : explore.base) : ply;
  const current: MoveAnalysis | undefined = !explore && ply > 0 ? moves[ply - 1] : undefined;
  const momentIndex = moments.findIndex((m) => m.ply === ply);
  const currentMoment: KeyMoment | undefined = momentIndex >= 0 ? moments[momentIndex] : undefined;

  let lastMoveUci: string | undefined;
  if (explore) lastMoveUci = explore.cursor >= 0 ? explore.ucis[explore.cursor] : explore.base > 0 ? moves[explore.base - 1].move.uci : undefined;
  else lastMoveUci = current?.move.uci;
  const lastMove = lastMoveUci ? { from: lastMoveUci.slice(0, 2), to: lastMoveUci.slice(2, 4) } : null;

  // Live engine for explored positions and best-line positions (played-line positions are already evaluated).
  const liveOn = !!explore && explore.line !== 'played';
  const live = useLiveEval(getEngine, liveOn ? fen : null, liveOn, 16);
  const liveEval: PositionEval | null = live.evaluation && live.evaluation.fen === fen ? live.evaluation : null;

  const evalAtPly = useCallback((p: number) => (p === 0 ? review.initialEval : moves[p - 1].evalAfter), [review.initialEval, moves]);
  const gameScore: Score | undefined = evalAtPly(ply).lines[0]?.score;

  // ---- best / played line from the position before the current move ----
  const lineSource = useMemo(() => {
    const base = ply === 0 ? 0 : ply - 1;
    const ev = ply === 0 ? review.initialEval : moves[ply - 1].evalBefore;
    const pv = ev.lines[0]?.pv?.length ? ev.lines[0].pv : ply > 0 && moves[ply - 1].bestMoveUci ? [moves[ply - 1].bestMoveUci] : [];
    const best = buildLine(gameFen(base), pv.slice(0, LINE_PLIES));
    const playedUcis = moves.slice(base, base + Math.max(LINE_PLIES, best.ucis.length)).map((m) => m.move.uci);
    return {
      base,
      best,
      playedUcis,
      playedSans: moves.slice(base, base + playedUcis.length).map((m) => m.move.san),
      score: ev.lines[0]?.score,
      fromLabel: base === 0 ? 'from the start' : `after ${numberedLine(moves[base - 1].move.fenBefore, [moves[base - 1].move.san])}`,
    };
  }, [ply, review.initialEval, moves, gameFen]);

  // The line currently on the board, if any (lineSource is frozen while in line mode because ply is unchanged).
  const lineOnBoard = explore?.line ? explore : null;

  // In explore mode only trust a live score for the position on the board; while it loads, keep the
  // last confirmed score (the game score at the branch point, or the previous explore position).
  let confirmedScore: Score | undefined;
  if (!explore) confirmedScore = gameScore;
  else if (explore.line === 'played') confirmedScore = evalAtPly(explore.base + explore.cursor + 1).lines[0]?.score;
  else confirmedScore = liveEval?.lines[0]?.score;
  const [keptScore, setKeptScore] = useState<Score | undefined>(confirmedScore);
  if (confirmedScore !== undefined && confirmedScore !== keptScore) setKeptScore(confirmedScore);
  const barScore = confirmedScore ?? (explore?.line === 'best' ? lineSource.score : keptScore);
  const mateWinner = checkmateWinner(fen);
  const resultLabel = mateWinner ? (mateWinner === 'w' ? '1-0' : '0-1') : undefined;
  const h = game.headers;

  const arrows = useMemo<BoardArrow[]>(() => {
    if (explore) {
      if (explore.retry && explore.retry.status !== 'correct') return [];
      if (explore.line) {
        const nextUci = explore.ucis[explore.cursor + 1];
        return nextUci ? [{ from: nextUci.slice(0, 2), to: nextUci.slice(2, 4), color: explore.line === 'best' ? BEST_ARROW : PLAYED_ARROW }] : [];
      }
      const pv = liveEval?.lines[0]?.pv;
      if (pv && pv[0]) return [{ from: pv[0].slice(0, 2), to: pv[0].slice(2, 4), color: ENGINE_ARROW }];
      return [];
    }
    if (!current) return [];
    const showBestArrow = !NO_ARROW_FOR.has(current.classification) && !!current.bestMoveUci && current.bestMoveUci !== current.move.uci;
    if (!showBestArrow) return [];
    const b = current.bestMoveUci;
    return [{ from: b.slice(0, 2), to: b.slice(2, 4), color: BEST_ARROW }];
  }, [explore, liveEval, current]);

  const exploreBestLine = useMemo(() => {
    if (!explore || !liveEval) return [];
    return uciLineToSan(fen, liveEval.lines[0]?.pv ?? [], 10);
  }, [explore, liveEval, fen]);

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
        line: undefined, // a user move turns a line into a free exploration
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

      // Stepping through a line and playing its next move: just advance.
      if (ex?.line && ex.ucis[ex.cursor + 1] === uci) {
        setExplore({ ...ex, cursor: ex.cursor + 1 });
        return true;
      }

      // Back on the game line?
      const basePly = ex ? (ex.cursor < 0 ? ex.base : ex.line === 'played' ? ex.base + ex.cursor + 1 : -1) : ply;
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
      returnPly: current.move.ply,
      retry: { targetUci: current.bestMoveUci, targetSan: current.bestMoveSan, acceptable: [...acceptable], status: 'waiting' },
    });
  }, [current]);

  const onShowSolution = useCallback(() => {
    const ex = exploreRef.current;
    if (!ex?.retry) return;
    const solved = playExploreMove({ ...ex, ucis: [], sans: [], fens: [], cursor: -1 }, ex.retry.targetUci);
    if (solved) setExplore({ ...solved, retry: { ...ex.retry, status: 'correct', tried: ex.retry.targetSan } });
  }, [playExploreMove]);

  /** Enter (or switch) the best / played line stepper at `cursor` (-1 = start position). */
  const showLine = useCallback(
    (kind: LineKind, cursor: number) => {
      const src = lineSource;
      const l = kind === 'best' ? src.best : buildLine(gameFen(src.base), src.playedUcis);
      if (l.ucis.length === 0) return;
      const returnPly = exploreRef.current?.line ? exploreRef.current.returnPly : plyRef.current;
      setExplore({ base: src.base, ...l, cursor: Math.max(-1, Math.min(cursor, l.ucis.length - 1)), line: kind, returnPly });
    },
    [lineSource, gameFen],
  );
  const stepLine = useCallback((delta: -1 | 1) => {
    const ex = exploreRef.current;
    if (!ex?.line) return;
    const c = Math.max(-1, Math.min(ex.ucis.length - 1, ex.cursor + delta));
    if (c !== ex.cursor) setExplore({ ...ex, cursor: c });
  }, []);

  // ---- navigation ----
  const backToGame = useCallback(() => {
    const ex = exploreRef.current;
    if (!ex) return;
    goTo(ex.returnPly ?? (ex.retry ? ex.base + 1 : ex.base));
  }, [goTo]);

  const momentNav = useCallback(
    (dir: 1 | -1 | 'first' | 'last') => {
      const ms = momentsRef.current;
      if (ms.length === 0) return;
      const p = plyRef.current;
      let target: KeyMoment | undefined;
      if (dir === 'first') target = ms[0];
      else if (dir === 'last') target = ms[ms.length - 1];
      else if (dir === 1) target = ms.find((m) => m.ply > p);
      else target = [...ms].reverse().find((m) => m.ply < p);
      if (target) goTo(target.ply, 'moments');
    },
    [goTo],
  );

  const prev = useCallback(() => {
    const ex = exploreRef.current;
    if (ex) {
      if (ex.line) stepLine(-1);
      else if (ex.cursor >= 0 && !ex.retry) setExplore({ ...ex, cursor: ex.cursor - 1 });
      else backToGame();
      return;
    }
    if (modeRef.current === 'moments') momentNav(-1);
    else goTo(plyRef.current - 1);
  }, [goTo, stepLine, backToGame, momentNav]);
  const next = useCallback(() => {
    const ex = exploreRef.current;
    if (ex) {
      if (ex.cursor < ex.ucis.length - 1) setExplore({ ...ex, cursor: ex.cursor + 1 });
      return;
    }
    if (modeRef.current === 'moments') momentNav(1);
    else goTo(plyRef.current + 1);
  }, [goTo, momentNav]);
  const first = useCallback(() => (modeRef.current === 'moments' && !exploreRef.current ? momentNav('first') : goTo(0)), [goTo, momentNav]);
  const last = useCallback(() => (modeRef.current === 'moments' && !exploreRef.current ? momentNav('last') : goTo(total)), [goTo, total, momentNav]);
  const flip = useCallback(() => setOrientation((o) => (o === 'white' ? 'black' : 'white')), []);

  useKeyboardNav({ prev, next, first, last, flip }, active);

  const startMoments = useCallback(() => {
    const ms = momentsRef.current;
    if (ms.length) goTo(ms[0].ply, 'moments');
    else goTo(Math.max(1, plyRef.current), 'moves');
  }, [goTo]);
  const selectMoment = useCallback((p: number) => goTo(p, 'moments'), [goTo]);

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

  const variation =
    explore && !(explore.line === 'played')
      ? {
          base: explore.base,
          sans: explore.sans,
          activeIndex: explore.cursor,
          label: explore.line === 'best' ? 'Best line:' : undefined,
          onSelect: (i: number) => setExplore({ ...explore, cursor: i }),
        }
      : null;

  const inMoments = mode === 'moments';
  const nextMoment = moments.find((m) => m.ply > ply);
  const lineText = lineOnBoard
    ? lineOnBoard.cursor >= 0
      ? numberedLine(gameFen(lineOnBoard.base), lineOnBoard.sans.slice(0, lineOnBoard.cursor + 1))
      : ''
    : '';
  const lineScore = lineOnBoard
    ? lineOnBoard.line === 'played'
      ? confirmedScore
      : (liveEval?.lines[0]?.score ?? lineSource.score)
    : undefined;

  const coachProps: CoachPanelProps = {
    analysis: current,
    opening,
    gameResult: h.result,
    isLastPly: !explore && ply === total,
    hasNext: inMoments ? !!nextMoment : ply < total,
    nextLabel: inMoments ? 'Next moment' : undefined,
    // The best-line box under the coach has its own "Show best line" button.
    onShowBestLine: undefined,
    onRetry,
    onNext: inMoments ? () => momentNav(1) : () => goTo(ply + 1),
    onShowSolution,
    exploring: explore
      ? {
          sans: explore.sans.slice(0, explore.cursor + 1),
          evaluation: liveEval,
          loading: live.loading,
          bestLine: exploreBestLine,
          retry: explore.retry
            ? { target: explore.retry.targetSan, status: explore.retry.status, tried: explore.retry.tried }
            : undefined,
          line: explore.line ? { kind: explore.line, text: lineText, score: lineScore, from: lineSource.fromLabel } : undefined,
        }
      : null,
    onBackToGame: backToGame,
    moment:
      inMoments && currentMoment
        ? {
            km: currentMoment,
            index: momentIndex,
            total: moments.length,
            player: currentMoment.color === 'w' ? h.white : h.black,
          }
        : undefined,
    actionsPlacement: 'none',
  };

  const reportMode = mode === 'report' && !explore;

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
            loading={liveOn && live.loading}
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
        classification={
          !explore && current
            ? current.classification
            : explore?.line === 'played' && explore.cursor >= 0
              ? moves[explore.base + explore.cursor]?.classification
              : null
        }
        arrows={arrows}
        onMove={onMove}
      />
    </BoardColumn>
  );

  const bestLinePanel =
    !explore || explore.line ? (
      <BestLinePanel
        startFen={gameFen(lineSource.base)}
        startLabel={lineSource.fromLabel}
        bestSans={lineSource.best.sans}
        playedSans={lineSource.playedSans}
        bestScore={lineSource.score}
        active={
          lineOnBoard && lineOnBoard.line
            ? { kind: lineOnBoard.line, cursor: lineOnBoard.cursor, score: lineScore, loading: liveOn && live.loading }
            : null
        }
        onShow={showLine}
        onStep={stepLine}
        onExit={backToGame}
      />
    ) : null;

  const modeTabs = !reportMode ? (
    <div className="gr-mode-tabs" role="tablist" aria-label="Review mode">
      <button
        type="button"
        role="tab"
        aria-selected={inMoments}
        className={`gr-mode-tab${inMoments ? ' sel' : ''}`}
        onClick={() => (currentMoment ? goTo(ply, 'moments') : startMoments())}
        disabled={moments.length === 0}
      >
        Key moments{moments.length ? ` (${moments.length})` : ''}
      </button>
      <button type="button" role="tab" aria-selected={!inMoments} className={`gr-mode-tab${!inMoments ? ' sel' : ''}`} onClick={() => setMode('moves')}>
        All moves
      </button>
    </div>
  ) : null;

  const filter =
    mine !== undefined
      ? { onlyMine, onToggleOnlyMine: () => setOnlyMine((v) => !v), myName: mine === 'w' ? h.white : h.black }
      : {};

  const panel = (
    <SidePanel
      className="review-panel gr-panel"
      icon={<ReviewIcon />}
      title="Game Review"
      leading={
        !reportMode ? (
          <HeaderButton title="Report" onClick={() => setMode('report')}>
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
        <>
          {refining ? (
            <div className="refine-pill" role="status">
              <span className="refine-bar" style={{ width: `${Math.round((100 * refining.done) / Math.max(1, refining.total))}%` }} />
              <span className="refine-text">
                Refining to depth {refining.depth}… {Math.round((100 * refining.done) / Math.max(1, refining.total))}%
              </span>
            </div>
          ) : null}
          {modeTabs}
        </>
      }
      footer={
        reportMode ? (
          <div className="gr-report-cta">
            <button type="button" className="cta-btn" onClick={startMoments}>
              {moments.length ? 'Review Key Moments' : ply === 0 ? 'Start Review' : 'Continue Review'}
            </button>
            <button type="button" className="gr-link-btn" onClick={() => goTo(Math.max(1, ply), 'moves')}>
              All moves
            </button>
          </div>
        ) : (
          <>
            <CoachActions {...coachProps} />
            <NavControls
              onFirst={first}
              onPrev={prev}
              onNext={next}
              onLast={last}
              onFlip={flip}
              atStart={!explore && (inMoments ? !moments.some((m) => m.ply < ply) : ply === 0)}
              atEnd={!explore && (inMoments ? !nextMoment : ply === total)}
              exploring={false /* CoachActions shows 'Back to game' */}
              onBackToGame={backToGame}
              stepLabel={inMoments && !explore ? 'key moment' : explore?.line ? 'line move' : undefined}
            />
          </>
        )
      }
    >
      {reportMode ? (
        <>
          <CoachPanel {...coachProps} />
          <EvalGraph review={review} ply={displayPly} onSelect={goTo} moments={moments.map((m) => m.ply)} onSelectMoment={selectMoment} />
          <KeyMomentsList moments={moments} onSelect={(m) => selectMoment(m.ply)} {...filter} />
          <ReviewSummary review={review} />
        </>
      ) : (
        <>
          <CoachPanel {...coachProps} />
          {bestLinePanel}
          <EvalGraph review={review} ply={displayPly} onSelect={goTo} moments={moments.map((m) => m.ply)} onSelectMoment={selectMoment} />
          {inMoments ? (
            <KeyMomentsList moments={moments} activePly={ply} onSelect={(m) => selectMoment(m.ply)} compact {...filter} />
          ) : (
            <>
              {opening ? (
                <div className="opening-line">
                  <span className="eco">{opening.eco}</span> {opening.name}
                </div>
              ) : null}
              <MoveList
                moves={moves}
                ply={explore?.line === 'played' ? explore.base + explore.cursor + 1 : ply}
                onSelect={(p) => goTo(p)}
                variation={variation}
                marks={moments.map((m) => m.ply)}
              />
            </>
          )}
        </>
      )}
    </SidePanel>
  );

  return <GameLayout layout={layout} board={board} panel={panel} />;
}
