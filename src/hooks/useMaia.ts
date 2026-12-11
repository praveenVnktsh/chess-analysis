import { useEffect, useState, useSyncExternalStore } from 'react';
import { getMaiaStatus, loadMaia, predictMaia, subscribeMaiaStatus, type MaiaPrediction } from '../maia';

/** Global Maia model loading state (shared by every component; the model is a singleton). */
export interface MaiaLoadState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  loaded: number;
  total: number;
  error: string | null;
}

let state: MaiaLoadState = { status: 'idle', loaded: 0, total: 0, error: null };
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;

function set(patch: Partial<MaiaLoadState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

// Mirror the model's real status (src/maia), so a worker crash or a reload
// triggered by predictMaia() is reflected here rather than a stale 'ready'.
subscribeMaiaStatus(() => {
  const m = getMaiaStatus();
  if (m.status === state.status && m.error === state.error) return;
  if (m.status === 'loading') {
    set({ status: 'loading', error: null, loaded: 0, total: 0 });
    // Join the (re)load so download progress is published too.
    void ensureMaia().catch(() => undefined);
  } else {
    if (m.status === 'error') loading = null;
    set({ status: m.status, error: m.error });
  }
});

/** Start (or join) the model download; progress is published to useMaiaLoad(). */
export function ensureMaia(): Promise<void> {
  if (getMaiaStatus().status === 'ready') return Promise.resolve();
  if (!loading) {
    const p: Promise<void> = loadMaia((loaded, total) => set({ loaded, total })).then(
      () => {
        if (loading === p) loading = null;
      },
      (e: unknown) => {
        if (loading === p) loading = null;
        throw e;
      },
    );
    loading = p;
  }
  return loading;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Subscribe to the Maia model loading state. */
export function useMaiaLoad(): MaiaLoadState {
  return useSyncExternalStore(subscribe, () => state);
}

export interface MaiaPredictionState {
  pred: MaiaPrediction | null;
  /** FEN the prediction belongs to (guards against showing a stale result for a new position). */
  fen: string | null;
  loading: boolean;
  error: string | null;
}

/**
 * Maia move probabilities for `fen` (side to move rated `eloSelf`, opponent `eloOppo`).
 * Computed lazily when `fen` is non-null; results are cached inside src/maia.
 */
export function useMaiaPrediction(fen: string | null, eloSelf: number, eloOppo: number): MaiaPredictionState {
  // Re-run when the model becomes ready again (e.g. after Retry following an error).
  const ready = useMaiaLoad().status === 'ready';
  const key = fen ? `${fen}|${eloSelf}|${eloOppo}` : null;
  const [res, setRes] = useState<MaiaPredictionState & { key: string | null }>({ pred: null, fen: null, loading: false, error: null, key: null });
  useEffect(() => {
    if (!fen) {
      setRes({ pred: null, fen: null, loading: false, error: null, key: null });
      return;
    }
    let alive = true;
    setRes((r) => ({ ...r, loading: true, error: null }));
    ensureMaia()
      .then(() => predictMaia(fen, { eloSelf, eloOppo }))
      .then(
        (pred) => {
          if (alive) setRes({ pred, fen, loading: false, error: null, key: `${fen}|${eloSelf}|${eloOppo}` });
        },
        (e: unknown) => {
          if (alive) setRes({ pred: null, fen, loading: false, error: e instanceof Error ? e.message : String(e), key: `${fen}|${eloSelf}|${eloOppo}` });
        },
      );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ready` is a re-run trigger only
  }, [fen, eloSelf, eloOppo, ready]);
  if (res.key === key) return { pred: res.pred, fen: res.fen, loading: res.loading, error: res.error };
  return { pred: null, fen, loading: !!fen, error: null };
}
