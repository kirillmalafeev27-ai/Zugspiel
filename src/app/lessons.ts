import { neighbor, type Cell } from '../core/board';
import { DIRS, rotFor } from '../core/pieces';
import { suggestRouteFor } from '../core/route';
import { isOver, type GameState } from '../core/state';
import { findFrontOf } from '../core/track';
import type { LessonId } from './progress';

export interface Lesson {
  id: LessonId;
  /** куда показать; null — на ящик */
  cell: Cell | null;
}

/**
 * Какую подсказку машинисту пора сказать (план 11.5.7). Каждая звучит один раз, и у каждой есть
 * свой повод на поле. `route` — видна ли сейчас прошитая подсказка пути.
 */
export function dueLesson(
  state: GameState,
  knows: (id: LessonId) => boolean,
  { route: routeShown }: { route: boolean },
): Lesson | null {
  if (state.paused || isOver(state)) return null;
  const { level, pieces, train, queue } = state;
  const front = findFrontOf(level, pieces, train);
  if (front.kind === 'station' || front.cell === null) return null;
  if (!knows('start')) return { id: 'start', cell: front.cell };
  // сначала пусть сделает первый ход сам
  if (state.stats.correct + state.stats.wrong === 0) return null;

  if (!knows('yellow') && state.signal === 'yellow') return { id: 'yellow', cell: front.cell };

  const route = suggestRouteFor(level, pieces, train);
  const todo = route?.steps.filter((s) => s.need !== 'laid') ?? [];
  if (!todo.length) return null;
  const fits = todo.filter((s) => rotFor(queue.current, s.from, s.to) !== null);
  if (!fits.length) return knows('crate') ? null : { id: 'crate', cell: null };
  if (fits[0] !== todo[0] && !knows('spare')) return { id: 'spare', cell: fits[0]!.cell };

  if (routeShown && !knows('platform')) {
    const path = new Set(route!.steps.map((s) => s.cell));
    const near = state.groups.find(
      (g) => !g.boarded && (path.has(g.cell) || DIRS.some((d) => path.has(neighbor(level, g.cell, d) ?? -1))),
    );
    if (near) return { id: 'platform', cell: near.cell };
  }
  return null;
}
