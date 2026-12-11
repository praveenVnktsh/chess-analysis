import { useCallback, useEffect, useRef } from 'react';
import { createEngine, type StockfishEngine } from '../engine';

export interface EngineHandle {
  /** Lazily creates (and initialises) the engine; the same instance is returned until killed. */
  getEngine: () => Promise<StockfishEngine>;
  /** Stops and terminates the engine (a fresh one is created on the next getEngine()). */
  killEngine: () => void;
  /** Stops the current search without terminating the worker. */
  stopEngine: () => void;
}

/** Owns one lazily-created Stockfish worker for the lifetime of the calling component. */
export function useEngine(): EngineHandle {
  const ref = useRef<{ engine: StockfishEngine; ready: Promise<StockfishEngine> } | null>(null);

  const getEngine = useCallback((): Promise<StockfishEngine> => {
    if (!ref.current) {
      const engine = createEngine();
      const ready = engine.init().then(() => engine);
      ref.current = { engine, ready };
      ready.catch(() => {
        if (ref.current?.engine === engine) ref.current = null;
      });
    }
    return ref.current.ready;
  }, []);

  const killEngine = useCallback(() => {
    const cur = ref.current;
    ref.current = null;
    if (!cur) return;
    try {
      cur.engine.stop();
      cur.engine.terminate();
    } catch {
      /* ignore */
    }
  }, []);

  const stopEngine = useCallback(() => {
    try {
      ref.current?.engine.stop();
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => () => killEngine(), [killEngine]);

  return { getEngine, killEngine, stopEngine };
}
