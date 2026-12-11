import { afterEach, describe, expect, it, vi } from 'vitest';
import { StockfishEngine } from './index';

/** A Worker stand-in that records messages and never answers (engine still booting). */
class SilentWorker {
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  terminated = false;
  postMessage(): void {}
  terminate(): void {
    this.terminated = true;
  }
}

describe('StockfishEngine.terminate', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('rejects an init() that is still waiting for the UCI handshake', async () => {
    vi.stubGlobal('Worker', SilentWorker);
    const engine = new StockfishEngine();
    const ready = engine.init();
    engine.terminate();
    await expect(ready).rejects.toThrow('Engine terminated');
    await expect(engine.init()).rejects.toThrow('terminated');
  });

  it('rejects analysis queued behind a pending init()', async () => {
    vi.stubGlobal('Worker', SilentWorker);
    const engine = new StockfishEngine();
    const p = engine.analyze('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { depth: 5 });
    engine.terminate();
    await expect(p).rejects.toThrow();
  });
});
