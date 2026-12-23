import type { LevelConfig } from '../config/levels';
import { balance } from '../config/balance';
import { rngNext } from './rng';
import type { PieceKind } from './pieces';

/** Очередь: текущий кусок и следующие, видимые заранее (план 2.2.3) */
export interface Queue {
  current: PieceKind;
  next: readonly PieceKind[];
  /** состояние сидированного генератора кусков */
  rng: number;
}

type Weights = LevelConfig['weights'];

export function drawPiece(rng: number, w: Weights): { kind: PieceKind; rng: number } {
  const r = rngNext(rng);
  const at = r.value * (w.straight + w.curve + w.cross);
  const kind: PieceKind = at < w.straight ? 'straight' : at < w.straight + w.curve ? 'curve' : 'cross';
  return { kind, rng: r.state };
}

export function createQueue(seed: number, w: Weights): Queue {
  let rng = seed | 0;
  const drawn: PieceKind[] = [];
  for (let i = 0; i < 1 + balance.queue.visibleNext; i++) {
    const d = drawPiece(rng, w);
    drawn.push(d.kind);
    rng = d.rng;
  }
  return { current: drawn[0]!, next: drawn.slice(1), rng };
}

/** Текущий кусок использован: очередь сдвигается, в конец выпадает новый */
export function shiftQueue(q: Queue, w: Weights): Queue {
  const d = drawPiece(q.rng, w);
  return { current: q.next[0]!, next: [...q.next.slice(1), d.kind], rng: d.rng };
}
