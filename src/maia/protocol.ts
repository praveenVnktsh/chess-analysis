import type { MaiaPrediction } from './encode'

export interface MaiaRequestItem {
  fen: string
  eloSelf: number
  eloOppo: number
}

export type MaiaWorkerRequest =
  | { type: 'load'; id: number; modelUrl: string }
  | { type: 'predict'; id: number; items: MaiaRequestItem[] }

export type MaiaWorkerResponse =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'loaded'; id: number; fromCache: boolean; ms: number }
  | { type: 'result'; id: number; preds: MaiaPrediction[]; ms: number }
  | { type: 'error'; id: number; message: string }
