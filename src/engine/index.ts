// Browser Stockfish wrapper (Web Worker around the single-threaded WASM build in /public/stockfish).
import type { PositionEval } from '../types.ts';
import { LruCache } from './lru.ts';
import { terminalEval } from './terminal.ts';
import { SearchCollector } from './uci.ts';

export interface AnalyzeOptions {
  depth?: number;
  multipv?: number;
  /** Jump the queue (e.g. interactive exploration while a review is running). */
  priority?: boolean;
}

/** What callers need from an engine: a single worker or a pool of them. */
export interface Engine {
  init(): Promise<void>;
  analyze(fen: string, opts?: AnalyzeOptions): Promise<PositionEval>;
  stop(): void;
  terminate(): void;
}

export interface EngineConfig {
  /** Transposition table size in MB (default 64). */
  hash?: number;
}

export const DEFAULT_DEPTH = 18;
export const DEFAULT_MULTIPV = 2;
const CACHE_SIZE = 1000;

function engineUrl(): string {
  // The build locates its .wasm next to itself (same directory, same basename).
  const base = (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/');
  return `${base}stockfish/stockfish-nnue-16-single.js`;
}

interface Job {
  fen: string;
  depth: number;
  multipv: number;
  resolve: (e: PositionEval) => void;
  reject: (err: Error) => void;
}

export class StockfishEngine implements Engine {
  private readonly config: EngineConfig;
  constructor(config: EngineConfig = {}) {
    this.config = config;
  }

  private worker: Worker | null = null;
  private initPromise: Promise<void> | null = null;
  private lineHandler: ((line: string) => void) | null = null;
  private failHandler: ((err: Error) => void) | null = null;

  private queue: Job[] = [];
  private running: Job | null = null;
  private currentMultipv = -1;
  private terminated = false;

  private readonly cache = new LruCache<string, PositionEval>(CACHE_SIZE);
  private readonly inflight = new Map<string, Promise<PositionEval>>();

  /** Start the worker and complete the UCI handshake. Idempotent. */
  init(): Promise<void> {
    if (this.terminated) return Promise.reject(new Error('Engine has been terminated'));
    if (this.initPromise) return this.initPromise;
    this.initPromise = new Promise<void>((resolve, reject) => {
      let worker: Worker;
      try {
        worker = new Worker(engineUrl());
      } catch (e) {
        reject(new Error(`Could not start Stockfish worker: ${(e as Error).message}`));
        return;
      }
      this.worker = worker;
      worker.onmessage = (ev: MessageEvent) => {
        const data = typeof ev.data === 'string' ? ev.data : String(ev.data ?? '');
        for (const line of data.split('\n')) if (line) this.lineHandler?.(line);
      };
      worker.onerror = (ev: ErrorEvent) => {
        ev.preventDefault?.();
        const err = new Error(`Stockfish worker error: ${ev.message || 'failed to load engine'}`);
        this.failHandler?.(err);
        this.failAll(err);
      };

      let stage: 'uci' | 'ready' = 'uci';
      this.failHandler = (err) => {
        this.initPromise = null;
        reject(err);
      };
      this.lineHandler = (line) => {
        if (stage === 'uci' && line.startsWith('uciok')) {
          stage = 'ready';
          this.send(`setoption name Hash value ${this.config.hash ?? 64}`);
          this.send(`setoption name MultiPV value ${DEFAULT_MULTIPV}`);
          this.currentMultipv = DEFAULT_MULTIPV;
          this.send('ucinewgame');
          this.send('isready');
        } else if (stage === 'ready' && line.startsWith('readyok')) {
          this.lineHandler = null;
          this.failHandler = null;
          resolve();
        }
      };
      this.send('uci');
    });
    return this.initPromise;
  }

  /**
   * Analyse a position. Requests are serialized (one search at a time) and cached.
   * Scores in the result are from WHITE's point of view.
   * Terminal positions resolve immediately without the engine:
   *  - checkmate: lines = [{multipv:1, score:{type:'mate',value:0}, pv:[], depth:0}]
   *    (the side to move is the mated side; detect via chess.js)
   *  - stalemate / insufficient material / 50-move: cp 0, pv [].
   */
  analyze(fen: string, opts: AnalyzeOptions = {}): Promise<PositionEval> {
    const depth = Math.max(1, Math.floor(opts.depth ?? DEFAULT_DEPTH));
    const multipv = Math.max(1, Math.floor(opts.multipv ?? DEFAULT_MULTIPV));
    if (this.terminated) return Promise.reject(new Error('Engine has been terminated'));

    let terminal: PositionEval | undefined;
    try {
      terminal = terminalEval(fen);
    } catch (e) {
      return Promise.reject(e);
    }
    if (terminal) return Promise.resolve(terminal);

    const key = `${fen}|${depth}|${multipv}`;
    const cached = this.cache.get(key);
    if (cached) return Promise.resolve(cached);
    const pending = this.inflight.get(key);
    if (pending) return pending;

    const p = new Promise<PositionEval>((resolve, reject) => {
      const job = { fen, depth, multipv, resolve, reject };
      if (opts.priority) this.queue.unshift(job);
      else this.queue.push(job);
      void this.pump();
    }).then(
      (res) => {
        this.inflight.delete(key);
        // Only cache complete searches (stop() may produce shallower results).
        if (res.depth >= depth) this.cache.set(key, res);
        return res;
      },
      (err) => {
        this.inflight.delete(key);
        throw err;
      },
    );
    this.inflight.set(key, p);
    return p;
  }

  /**
   * Stop the current search (it resolves with the best result found so far) and
   * reject every queued, not-yet-started request.
   */
  stop(): void {
    const queued = this.queue;
    this.queue = [];
    for (const job of queued) job.reject(new Error('Analysis stopped'));
    if (this.running) this.send('stop');
  }

  /** Kill the worker. All pending requests are rejected. The engine cannot be reused. */
  terminate(): void {
    this.terminated = true;
    const err = new Error('Engine terminated');
    // Settle an init() still waiting for the UCI handshake; otherwise callers awaiting it
    // (e.g. after a React StrictMode effect cleanup) would hang forever.
    const failInit = this.failHandler;
    this.failHandler = null;
    failInit?.(err);
    this.failAll(err);
    this.worker?.terminate();
    this.worker = null;
    this.initPromise = null;
  }

  private send(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  private failAll(err: Error): void {
    const jobs = this.running ? [this.running, ...this.queue] : this.queue;
    this.running = null;
    this.queue = [];
    this.lineHandler = null;
    for (const job of jobs) job.reject(err);
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    const job = this.queue.shift();
    if (!job) return;
    this.running = job;
    try {
      await this.init();
    } catch (e) {
      if (this.running === job) this.running = null;
      job.reject(e as Error);
      void this.pump();
      return;
    }
    if (this.running !== job) return; // failed/terminated while initializing

    const collector = new SearchCollector(job.fen);
    this.lineHandler = (line) => {
      if (collector.push(line)) {
        this.lineHandler = null;
        this.running = null;
        job.resolve(collector.result());
        void this.pump();
      }
    };
    if (job.multipv !== this.currentMultipv) {
      this.send(`setoption name MultiPV value ${job.multipv}`);
      this.currentMultipv = job.multipv;
    }
    this.send(`position fen ${job.fen}`);
    this.send(`go depth ${job.depth}`);
  }
}

export function createEngine(config?: EngineConfig): StockfishEngine {
  return new StockfishEngine(config);
}

export { EnginePool, createEnginePool, defaultPoolSize } from './pool.ts';
