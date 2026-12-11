// Maia-3 inference worker: downloads (and caches) the ONNX model, encodes
// positions, runs onnxruntime-web (WASM, CPU) and decodes legal-move
// probabilities. All heavy work stays off the main thread.

import * as ort from 'onnxruntime-web/wasm'
// onnxruntime-web 1.23 does not export its .wasm files, so reference the file
// directly; Vite emits it as a hashed asset (always matching the installed JS).
import wasmUrl from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url'
import {
  MAIA3_MOVE_COUNT,
  MAIA3_TOKENS_PER_POSITION,
  decodePrediction,
  encodeBoard,
  legalMoves,
  type LegalMoveEntry,
  type MaiaPrediction,
} from './encode'
import type { MaiaRequestItem, MaiaWorkerRequest, MaiaWorkerResponse } from './protocol'

// Typed minimally so this file compiles under the app's DOM lib.
const ctx = self as unknown as {
  postMessage(msg: unknown, transfer: Transferable[]): void
  onmessage: ((e: MessageEvent<MaiaWorkerRequest>) => void) | null
}
const CACHE_NAME = 'maia3-model-v1'
/** Size of maia3_simplified.onnx; used when the server sends no Content-Length. */
const MODEL_BYTES = 45_683_801
const MAX_BATCH = 32

ort.env.wasm.wasmPaths = { wasm: wasmUrl }
ort.env.logLevel = 'error'
// Multi-threaded WASM needs SharedArrayBuffer (cross-origin isolation); fall
// back to a single thread otherwise.
ort.env.wasm.numThreads = self.crossOriginIsolated
  ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
  : 1

let session: ort.InferenceSession | null = null
let loading: Promise<boolean> | null = null

const post = (msg: MaiaWorkerResponse, transfer: Transferable[] = []) => ctx.postMessage(msg, transfer)

async function fetchModel(url: string): Promise<{ bytes: Uint8Array; fromCache: boolean }> {
  let cache: Cache | null = null
  try {
    cache = await caches.open(CACHE_NAME)
    const hit = await cache.match(url)
    if (hit) {
      const bytes = new Uint8Array(await hit.arrayBuffer())
      if (bytes.length > 1_000_000) {
        post({ type: 'progress', loaded: bytes.length, total: bytes.length })
        return { bytes, fromCache: true }
      }
      await cache.delete(url)
    }
  } catch {
    cache = null // Cache Storage unavailable (e.g. insecure context): just download.
  }

  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`Failed to download Maia model (${res.status} ${res.statusText})`)
  const total = Number(res.headers.get('content-length')) || MODEL_BYTES
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0
  let lastReport = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.length
    if (loaded - lastReport > 512 * 1024) {
      lastReport = loaded
      post({ type: 'progress', loaded, total: Math.max(total, loaded) })
    }
  }
  const bytes = new Uint8Array(loaded)
  let off = 0
  for (const c of chunks) {
    bytes.set(c, off)
    off += c.length
  }
  post({ type: 'progress', loaded, total: loaded })
  if (cache) {
    try {
      await cache.put(url, new Response(bytes.slice(), { headers: { 'content-type': 'application/octet-stream' } }))
    } catch {
      // Quota exceeded etc.: the model will simply be downloaded again next time.
    }
  }
  return { bytes, fromCache: false }
}

function load(modelUrl: string): Promise<boolean> {
  if (!loading) {
    loading = (async () => {
      const { bytes, fromCache } = await fetchModel(modelUrl)
      // 'basic' optimisation matches the reference (maia-platform-frontend) outputs.
      session = await ort.InferenceSession.create(bytes, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'basic',
      })
      return fromCache
    })()
    loading.catch(() => {
      loading = null
      session = null
    })
  }
  return loading
}

// onnxruntime-web does not allow overlapping run() calls on one session.
let runQueue: Promise<unknown> = Promise.resolve()
function predict(items: MaiaRequestItem[]): Promise<MaiaPrediction[]> {
  const job = runQueue.then(() => predictNow(items))
  runQueue = job.catch(() => undefined)
  return job
}

async function predictNow(items: MaiaRequestItem[]): Promise<MaiaPrediction[]> {
  if (!session) throw new Error('Maia model not loaded')
  const out: MaiaPrediction[] = []
  for (let start = 0; start < items.length; start += MAX_BATCH) {
    const chunk = items.slice(start, start + MAX_BATCH)
    const n = chunk.length
    const tokens = new Float32Array(n * MAIA3_TOKENS_PER_POSITION)
    const legal: LegalMoveEntry[][] = []
    chunk.forEach((it, i) => {
      encodeBoard(it.fen, tokens, i * MAIA3_TOKENS_PER_POSITION)
      legal.push(legalMoves(it.fen))
    })
    const result = await session.run({
      tokens: new ort.Tensor('float32', tokens, [n, 64, 12]),
      elo_self: new ort.Tensor('float32', Float32Array.from(chunk, (c) => c.eloSelf), [n]),
      elo_oppo: new ort.Tensor('float32', Float32Array.from(chunk, (c) => c.eloOppo), [n]),
    })
    const logitsMove = result.logits_move.data as Float32Array
    const logitsValue = result.logits_value.data as Float32Array
    if (logitsMove.length !== n * MAIA3_MOVE_COUNT) throw new Error('Unexpected Maia policy shape')
    for (let i = 0; i < n; i++) out.push(decodePrediction(legal[i], logitsMove, logitsValue, i))
  }
  return out
}

ctx.onmessage = async (e: MessageEvent<MaiaWorkerRequest>) => {
  const msg = e.data
  const t0 = performance.now()
  try {
    if (msg.type === 'load') {
      const fromCache = await load(msg.modelUrl)
      post({ type: 'loaded', id: msg.id, fromCache, ms: performance.now() - t0 })
    } else if (msg.type === 'predict') {
      const preds = await predict(msg.items)
      post({ type: 'result', id: msg.id, preds, ms: performance.now() - t0 })
    }
  } catch (err) {
    post({ type: 'error', id: msg.id, message: err instanceof Error ? err.message : String(err) })
  }
}
