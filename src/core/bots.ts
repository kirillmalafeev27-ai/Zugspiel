import { balance } from '../config/balance';
import { canLay, neighbor, type Cell } from './board';
import { ROTATIONS, exitOf, rotFor, type PieceKind } from './pieces';
import { searchRoute, suggestRouteFor, type Route } from './route';
import type { Action, GameState } from './state';
import { findFrontOf } from './track';

/** Четыре бота из плана 14.3 */
export type BotKind = 'careful' | 'direct' | 'greedy' | 'frontOnly';
export const BOTS: readonly BotKind[] = ['careful', 'direct', 'greedy', 'frontOnly'];

/** Скольких лишних кусков боту не жалко ради пассажиров и сколько групп он хочет собрать */
const APPETITE: Record<BotKind, { detour: number; groups: number }> = {
  careful: { detour: balance.sim.carefulDetour, groups: 1 },
  direct: { detour: 0, groups: 0 },
  greedy: { detour: balance.sim.greedyDetour, groups: 2 },
  frontOnly: { detour: 0, groups: 0 },
};

/**
 * План бота: кратчайший путь от обрыва до вокзала; если крюк по карману — через пассажиров.
 * «Жадный» сначала примеряется ко всем группам сразу, потом к одной. Группы, через которые
 * уже проложены рельсы, считаются собранными.
 */
export function botPlan(state: GameState, bot: BotKind): Route | null {
  const { level, pieces, train } = state;
  const direct = suggestRouteFor(level, pieces, train);
  const { detour, groups } = APPETITE[bot];
  if (groups === 0) return direct;

  const ahead = new Set<Cell>();
  findFrontOf(level, pieces, train, (cell) => ahead.add(cell));
  const waiting = state.groups.filter((g) => !g.boarded && !ahead.has(g.cell));
  if (state.groups.length - waiting.length >= groups) return direct;

  const limit = (direct?.cost ?? Infinity) + detour;
  if (groups > 1 && waiting.length > 1) {
    const all = suggestRouteFor(
      level,
      pieces,
      train,
      waiting.map((g) => g.cell),
    );
    if (all && all.cost <= limit + detour * (waiting.length - 1)) return all;
  }
  let best: Route | null = null;
  for (const { cell } of waiting) {
    const route = suggestRouteFor(level, pieces, train, [cell]);
    if (route && route.cost <= limit && (!best || route.cost < best.cost)) best = route;
  }
  return best ?? direct;
}

/**
 * «Жадному» мало готового пути: ради пропущенной группы он разбирает уже уложенное, если
 * переделка стоит не больше его аппетита. Отсюда и риск: пока путь снова не замкнут, паровоз едет.
 */
function reworkPlan(state: GameState, bot: BotKind): Route | null {
  const { detour, groups } = APPETITE[bot];
  if (groups < 2) return null;
  const { level, pieces, train } = state;
  const ahead = new Set<Cell>();
  findFrontOf(level, pieces, train, (cell) => ahead.add(cell));
  const left = state.groups.filter((g) => !g.boarded);
  if (left.every((g) => ahead.has(g.cell))) return null;
  const next = neighbor(level, train.cell, train.heading);
  if (next === null) return null;
  const route = searchRoute(
    level,
    pieces,
    next,
    train.heading,
    left.map((g) => g.cell),
  );
  return route && route.cost <= detour ? route : null;
}

/** Куда бот денет текущий кусок после верного ответа; null — путь готов, трогать нечего */
export function botMove(state: GameState, bot: BotKind): Extract<Action, { type: 'SET_INTENT' }> | null {
  const { level, pieces, train, queue } = state;
  const kind = queue.current;
  const crate = { type: 'SET_INTENT', kind: 'crate' } as const;
  const front = findFrontOf(level, pieces, train);
  const joined = front.kind === 'station';
  const plan = joined ? reworkPlan(state, bot) : botPlan(state, bot);
  if (!plan) return joined ? null : crate;

  const todo = plan.steps.filter((s) => s.need !== 'laid' && canLay(level, pieces, s.cell));
  const lay = (cell: Cell, rot: number) => ({ type: 'SET_INTENT', kind: 'lay', cell, rot }) as const;

  const first = todo[0];
  if (first && (joined || first.cell === front.cell)) {
    const rot = rotFor(kind, first.from, first.to);
    if (rot !== null) return lay(first.cell, rot);
  }
  if (bot === 'frontOnly') return crate;

  // впрок — на ближайшую клетку плана, где кусок подходит
  for (const s of todo) {
    const rot = rotFor(kind, s.from, s.to);
    if (rot !== null) return lay(s.cell, rot);
  }

  if (joined) return crate;

  // «изогнуть» план: кусок на клетку обрыва, если новый план не длиннее старого
  const bend = bendAtFront(state, kind, plan.cost, bot);
  return bend === null ? crate : lay(front.cell!, bend);
}

function bendAtFront(state: GameState, kind: PieceKind, oldCost: number, bot: BotKind): number | null {
  const { level, pieces, train } = state;
  const front = findFrontOf(level, pieces, train);
  if (front.cell === null || !canLay(level, pieces, front.cell)) return null;
  let best: number | null = null;
  let bestCost = Infinity;
  for (let rot = 0; rot < ROTATIONS[kind]; rot++) {
    if (exitOf({ kind, rot }, front.heading) === null) continue;
    const next = pieces.slice();
    next[front.cell] = { kind, rot, passed: 0, serial: 0 };
    const done = findFrontOf(level, next, train).kind === 'station';
    const cost = done ? 0 : (botPlan({ ...state, pieces: next }, bot)?.cost ?? Infinity);
    if (cost < bestCost) {
      bestCost = cost;
      best = rot;
    }
  }
  return bestCost <= oldCost ? best : null;
}
