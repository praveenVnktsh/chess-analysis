// Persists finished reviews in IndexedDB so re-opening a game is instant.
import type { GameReview, ParsedGame } from '../types';

const DB = 'game-review';
const STORE = 'reviews';
const VERSION = 1;

function key(game: ParsedGame, depth: number): string {
  return `${depth}|${game.startFen}|${game.moves.map((m) => m.uci).join(' ')}`;
}

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('no IndexedDB'));
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

export async function loadCachedReview(game: ParsedGame, depth: number): Promise<GameReview | undefined> {
  try {
    const db = await openDb();
    const stored = await new Promise<GameReview | undefined>((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key(game, depth));
      req.onsuccess = () => resolve(req.result as GameReview | undefined);
      req.onerror = () => reject(req.error);
    });
    // Keep the freshly parsed game (headers/pgn as loaded now); evaluations come from the cache.
    return stored ? { ...stored, game } : undefined;
  } catch {
    return undefined;
  }
}

export async function saveCachedReview(review: GameReview, depth: number): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(review, key(review.game, depth));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* caching is best-effort */
  }
}
