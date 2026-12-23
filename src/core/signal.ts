import { balance } from '../config/balance';
import { findFrontOf } from './track';
import { stepMoment } from './train';
import type { SignalColor } from './events';
import type { GameState } from './state';

/** Через сколько единиц паровоз въедет в клетку обрыва — по настоящему расписанию шагов (план 8.3) */
export function timeToFront(state: GameState): number {
  const front = findFrontOf(state.level, state.pieces, state.train);
  return Math.max(0, stepMoment(state.config, state.train, front.steps) - state.time);
}

/** Цвет по отношению нужного времени к оставшемуся (план 2.7.1) */
export const colorOf = (r: number): SignalColor =>
  r < balance.signal.yellowFrom ? 'green' : r <= balance.signal.redFrom ? 'yellow' : 'red';

/**
 * Состояние семафора: `r = нужное / оставшееся`, нужное — `A / p`, то есть 1 / p единиц.
 * `color: null` — путь дотянут до вокзала, семафор показывает зелёный и уходит.
 */
export function signalOf(state: GameState): { color: SignalColor | null; r: number; left: number } {
  const front = findFrontOf(state.level, state.pieces, state.train);
  const left = Math.max(0, stepMoment(state.config, state.train, front.steps) - state.time);
  if (front.kind === 'station') return { color: null, r: 0, left };
  if (front.cell === null) return { color: 'red', r: Infinity, left };
  const r = left > 0 ? 1 / state.accuracy / left : Infinity;
  return { color: colorOf(r), r, left };
}

export const signalColor = (state: GameState): SignalColor | null => signalOf(state).color;
