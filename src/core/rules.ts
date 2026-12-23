import { balance } from '../config/balance';
import { canLay, isFelt, type Cell } from './board';
import { autoOrient, intentRot, type Intent } from './intent';
import { shiftQueue } from './queue';
import { suggestRouteFor } from './route';
import { findFrontOf } from './track';
import type { DenyReason, GameEvent } from './events';
import type { GameState } from './state';

/** Почему сюда нельзя положить кусок, или null — можно */
export function denyReason(state: GameState, cell: Cell): DenyReason | null {
  if (!isFelt(state.level, cell)) return 'obstacle';
  return canLay(state.level, state.pieces, cell) ? null : 'passed';
}

/** Положение по умолчанию и порядок поворотов для текущего куска на клетке (план 2.3.3) */
export function orientFor(state: GameState, cell: Cell): number[] {
  const front = findFrontOf(state.level, state.pieces, state.train);
  const route =
    state.config.hints === 'none' ? null : suggestRouteFor(state.level, state.pieces, state.train);
  return autoOrient(state.level, state.pieces, state.queue.current, cell, front, route);
}

/** Выполнить намерение: положить текущий кусок или выбросить его (план 2.3.1) */
export function perform(state: GameState, intent: Intent): { state: GameState; events: GameEvent[] } {
  const kind = state.queue.current;
  const queue = shiftQueue(state.queue, state.config.weights);
  const queued: GameEvent = { type: 'QUEUE', current: queue.current, next: queue.next };

  if (intent.kind === 'crate') {
    const rot = 0;
    return {
      state: {
        ...state,
        queue,
        intent: null,
        ready: false,
        stats: { ...state.stats, crated: state.stats.crated + 1 },
      },
      events: [{ type: 'CRATED', piece: { kind, rot } }, queued],
    };
  }

  const { cell } = intent;
  const rot = intentRot(intent);
  const old = state.pieces[cell] ?? null;
  const front = findFrontOf(state.level, state.pieces, state.train);
  // «впритык» — следующий же шаг ведёт в эту клетку, и до него меньше одного ответа
  const soon = state.train.nextStepAt - state.time;
  const tight =
    front.cell === cell &&
    front.steps === 1 &&
    state.train.status === 'moving' &&
    soon < balance.train.tightA;

  const pieces = state.pieces.slice();
  pieces[cell] = { kind, rot, passed: 0, serial: state.serial };
  const joined = findFrontOf(state.level, pieces, state.train).kind === 'station';
  const closeCall = joined && (front.kind === 'station' ? state.closeCall : tight);
  return {
    state: {
      ...state,
      pieces,
      queue,
      intent: null,
      ready: false,
      serial: state.serial + 1,
      closeCall,
      stats: {
        ...state.stats,
        laid: state.stats.laid + 1,
        replaced: state.stats.replaced + (old ? 1 : 0),
      },
    },
    events: [
      {
        type: 'LAID',
        cell,
        piece: { kind, rot },
        replaced: old ? { kind: old.kind, rot: old.rot } : null,
        tight,
      },
      queued,
    ],
  };
}

/** Звёзды (план 2.5.2): прибыл — 1, за каждую группу пассажиров ещё по одной */
export function starsOf(state: GameState): 0 | 1 | 2 | 3 {
  if (state.train.status !== 'arrived') return 0;
  return Math.min(3, 1 + state.groups.filter((g) => g.boarded).length) as 1 | 2 | 3;
}
