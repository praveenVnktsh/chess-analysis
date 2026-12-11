import { useCallback, useEffect, useRef } from 'react';
import { createEngine, createEnginePool, type Engine } from '../engine';

export interface EngineHandle {
  /** Lazily creates (and initialises) the engine; the same instance is returned until killed. */
  getEngine: () => Promise<Engine>;
  /** Stops and terminates the engine (a fresh one is created on the next getEngine()). */
  killEngine: () => void;
  /** Stops the current search without terminating the worker. */
  stopEngine: () => void;
}

/**
 * Owns one lazily-created engine for the lifetime of the calling component:
 * a single Stockfish worker, or with `pool` a pool of workers (one per spare core).
 */
export function useEngine(opts: { pool?: boolean } = {}): EngineHandle {
  const usePool = !!opts.pool;
  const ref = useRef<{ engine: Engine; ready: Promise<Engine> } | null>(null);

  const getEngine = useCallback((): Promise<Engine> => {
    if (!ref.current) {
      const engine: Engine = usePool ? createEnginePool() : createEngine();
      const ready = engine.init().then(() => engine);
      ref.current = { engine, ready };
      ready.catch(() => {
        if (ref.current?.engine === engine) ref.current = null;
      });
    }
    return ref.current.ready;
  }, [usePool]);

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
