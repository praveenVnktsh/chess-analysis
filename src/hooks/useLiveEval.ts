import { useEffect, useRef, useState } from 'react';
import type { PositionEval } from '../types';
import type { StockfishEngine } from '../engine';

export interface LiveEvalState {
  evaluation: PositionEval | null;
  loading: boolean;
  error: string | null;
}

/**
 * Evaluates `fen` with the given engine whenever it changes (when enabled).
 * Requests are serialized: a new request stops the running search, waits for it to settle,
 * then starts. Results are cached per FEN and stale results are discarded.
 */
export function useLiveEval(
  getEngine: () => Promise<StockfishEngine>,
  fen: string | null,
  enabled: boolean,
  depth = 16,
): LiveEvalState {
  const [state, setState] = useState<LiveEvalState>({ evaluation: null, loading: false, error: null });
  const cache = useRef(new Map<string, PositionEval>());
  const pending = useRef<Promise<unknown>>(Promise.resolve());
  const busy = useRef(false);
  const token = useRef(0);
  const getEngineRef = useRef(getEngine);
  getEngineRef.current = getEngine;

  useEffect(() => {
    if (!enabled || !fen) {
      token.current++;
      setState({ evaluation: null, loading: false, error: null });
      return;
    }
    const key = `${depth}|${fen}`;
    const cached = cache.current.get(key);
    if (cached) {
      token.current++;
      setState({ evaluation: cached, loading: false, error: null });
      return;
    }
    const my = ++token.current;
    setState((s) => ({ evaluation: s.evaluation, loading: true, error: null }));
    const prev = pending.current;
    const run = (async () => {
      const engine = await getEngineRef.current();
      if (busy.current) {
        try { engine.stop(); } catch { /* ignore */ }
      }
      await prev.catch(() => undefined);
      if (my !== token.current) return; // superseded before we started
      busy.current = true;
      try {
        const res = await engine.analyze(fen, { depth, multipv: 1 });
        if (my === token.current) {
          cache.current.set(key, res);
          setState({ evaluation: res, loading: false, error: null });
        }
      } finally {
        busy.current = false;
      }
    })();
    pending.current = run;
    run.catch((err: unknown) => {
      if (my === token.current) setState({ evaluation: null, loading: false, error: err instanceof Error ? err.message : String(err) });
    });
  }, [fen, enabled, depth]);

  return state;
}
