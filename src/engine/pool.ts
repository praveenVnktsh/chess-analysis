// A pool of single-threaded Stockfish workers. Positions are analysed in parallel across
// workers (one search per worker), which works without cross-origin isolation headers.
import type { PositionEval } from '../types.ts';
import { StockfishEngine, type AnalyzeOptions, type Engine } from './index.ts';

/** One worker per spare core, capped: each worker costs ~40 MB. */
export function defaultPoolSize(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  return Math.max(1, Math.min(8, cores - 1));
}

export class EnginePool implements Engine {
  private readonly engines: StockfishEngine[];
  private readonly load: number[];

  constructor(size: number = defaultPoolSize(), hash = 16) {
    this.engines = Array.from({ length: Math.max(1, size) }, () => new StockfishEngine({ hash }));
    this.load = this.engines.map(() => 0);
  }

  get size(): number {
    return this.engines.length;
  }

  async init(): Promise<void> {
    await Promise.all(this.engines.map((e) => e.init()));
  }

  analyze(fen: string, opts?: AnalyzeOptions): Promise<PositionEval> {
    let idx = 0;
    for (let i = 1; i < this.load.length; i++) if (this.load[i] < this.load[idx]) idx = i;
    this.load[idx]++;
    const done = () => {
      this.load[idx]--;
    };
    const p = this.engines[idx].analyze(fen, opts);
    p.then(done, done);
    return p;
  }

  stop(): void {
    for (const e of this.engines) e.stop();
  }

  terminate(): void {
    for (const e of this.engines) e.terminate();
  }
}

export function createEnginePool(size?: number): EnginePool {
  return new EnginePool(size);
}
