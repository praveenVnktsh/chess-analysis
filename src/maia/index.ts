// Maia-3 (CSSLab) human-like move prediction in the browser.
//
//   await loadMaia((loaded, total) => ...)     // ~45 MB once, then Cache Storage
//   const pred = await predictMaia(fen, { eloSelf: 1800, eloOppo: 1100 })
//   pred.moves  // legal moves, sorted desc by prob, probs sum to 1
//   pickMaiaMove(pred, 'sample')               // human-like move choice
//
// eloSelf = rating of the side to move, eloOppo = rating of its opponent.
// Ratings are raw numbers (the model interpolates continuously; it was trained
// on Lichess games, so they are Lichess-scale ratings).
//
// Inference runs in a Web Worker (src/maia/worker.ts). Concurrent
// predictMaia() calls issued in the same tick are batched into one run.

import type { MaiaPrediction } from './encode'
import type { MaiaRequestItem, MaiaWorkerRequest, MaiaWorkerResponse } from './protocol'

export type { MaiaMove, MaiaPrediction, PickOptions } from './encode'
export { pickMaiaMove } from './encode'

export type MaiaStatus = 'idle' | 'loading' | 'ready' | 'error'

const MODEL_PATH = 'maia/maia3_simplified.onnx'
const CACHE_LIMIT = 2000

let worker: Worker | null = null
let status: MaiaStatus = 'idle'
let lastError: string | null = null
let loadPromise: Promise<void> | null = null
let nextId = 1
let lastProgress: [number, number] | null = null
const progressListeners = new Set<(loaded: number, total: number) => void>()
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
const cache = new Map<string, MaiaPrediction>()

const statusListeners = new Set<() => void>()

export function getMaiaStatus(): { status: MaiaStatus; error: string | null } {
  return { status, error: lastError }
}

/** Subscribe to model status changes (load start/finish, load failure, worker crash). */
export function subscribeMaiaStatus(fn: () => void): () => void {
  statusListeners.add(fn)
  return () => statusListeners.delete(fn)
}

function setStatus(s: MaiaStatus, error: string | null = null) {
  status = s
  lastError = error
  for (const l of statusListeners) l()
}

function modelUrl(): string {
  return new URL(import.meta.env.BASE_URL + MODEL_PATH, window.location.href).href
}

function failAll(message: string) {
  for (const p of pending.values()) p.reject(new Error(message))
  pending.clear()
}

function getWorker(): Worker {
  if (worker) return worker
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'maia' })
  w.onmessage = (e: MessageEvent<MaiaWorkerResponse>) => {
    const msg = e.data
    if (msg.type === 'progress') {
      lastProgress = [msg.loaded, msg.total]
      for (const l of progressListeners) l(msg.loaded, msg.total)
      return
    }
    const p = pending.get(msg.id)
    if (!p) return
    pending.delete(msg.id)
    if (msg.type === 'error') p.reject(new Error(msg.message))
    else if (msg.type === 'loaded') p.resolve(undefined)
    else p.resolve(msg.preds)
  }
  w.onerror = (e) => {
    const message = e.message || 'Maia worker crashed'
    failAll(message)
    w.terminate()
    worker = null
    loadPromise = null
    setStatus('error', message)
  }
  worker = w
  return w
}

type RequestBody = { type: 'load'; modelUrl: string } | { type: 'predict'; items: MaiaRequestItem[] }

function call<T>(req: RequestBody): Promise<T> {
  const id = nextId++
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject })
    getWorker().postMessage({ ...req, id } as MaiaWorkerRequest)
  })
}

/** Download (or read from cache) and initialise the model. Safe to call repeatedly. */
export async function loadMaia(onProgress?: (loaded: number, total: number) => void): Promise<void> {
  if (onProgress) {
    progressListeners.add(onProgress)
    if (lastProgress) onProgress(lastProgress[0], lastProgress[1])
  }
  try {
    if (!loadPromise) {
      lastProgress = null
      const p: Promise<void> = call<void>({ type: 'load', modelUrl: modelUrl() }).then(
        () => {
          // Ignore a late success from a worker that has since crashed/been replaced.
          if (loadPromise === p) setStatus('ready')
        },
        (err: Error) => {
          if (loadPromise === p) {
            loadPromise = null
            setStatus('error', err.message)
          }
          throw err
        },
      )
      loadPromise = p
      setStatus('loading')
    }
    await loadPromise
  } finally {
    if (onProgress) progressListeners.delete(onProgress)
  }
}

// ---- batching of concurrent requests ------------------------------------

interface Queued {
  item: MaiaRequestItem
  key: string
  resolve: (p: MaiaPrediction) => void
  reject: (e: Error) => void
}
let queue: Queued[] = []
let flushScheduled = false
const inflight = new Map<string, Promise<MaiaPrediction>>()

function keyOf(item: MaiaRequestItem): string {
  return `${item.fen}|${item.eloSelf}|${item.eloOppo}`
}

async function flush() {
  flushScheduled = false
  const batch = queue
  queue = []
  if (batch.length === 0) return
  // If the worker crashed after these were queued, a fresh worker must receive
  // the model before any predict request.
  try {
    await loadMaia()
  } catch (err) {
    batch.forEach((q) => q.reject(err instanceof Error ? err : new Error(String(err))))
    return
  }
  call<MaiaPrediction[]>({ type: 'predict', items: batch.map((q) => q.item) }).then(
    (preds) => {
      batch.forEach((q, i) => {
        cache.set(q.key, preds[i])
        if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value as string)
        q.resolve(preds[i])
      })
    },
    (err: Error) => batch.forEach((q) => q.reject(err)),
  )
}

/**
 * Maia-3 move probabilities for `fen` (side to move rated `eloSelf`, facing
 * `eloOppo`). Loads the model on first use. Results are cached.
 */
export async function predictMaia(fen: string, opts: { eloSelf: number; eloOppo: number }): Promise<MaiaPrediction> {
  const item: MaiaRequestItem = { fen, eloSelf: Math.round(opts.eloSelf), eloOppo: Math.round(opts.eloOppo) }
  const key = keyOf(item)
  const hit = cache.get(key)
  if (hit) return hit
  const running = inflight.get(key)
  if (running) return running
  const p = (async () => {
    await loadMaia()
    return new Promise<MaiaPrediction>((resolve, reject) => {
      queue.push({ item, key, resolve, reject })
      if (!flushScheduled) {
        flushScheduled = true
        setTimeout(() => void flush(), 0)
      }
    })
  })()
  inflight.set(key, p)
  try {
    return await p
  } finally {
    inflight.delete(key)
  }
}

/** Convenience: predict many positions at once (batched in the worker). */
export function predictMaiaBatch(
  items: { fen: string; eloSelf: number; eloOppo: number }[],
): Promise<MaiaPrediction[]> {
  return Promise.all(items.map((it) => predictMaia(it.fen, it)))
}

/** Probability Maia assigns to `uci` in a prediction (0 if absent). */
export function maiaProbOf(pred: MaiaPrediction, uci: string): number {
  return pred.moves.find((m) => m.uci === uci)?.prob ?? 0
}
