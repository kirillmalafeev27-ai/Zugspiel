import { balance } from '../config/balance';
import { canPass, neighbor, type Cell, type Level, type Pieces } from './board';
import { axisOf, exitOf, turn, type Dir } from './pieces';
import { findFrontOf } from './track';
import type { Train } from './train';

export interface RouteStep {
  cell: Cell;
  from: Dir;
  to: Dir;
  /** что с клеткой: рельсы уже лежат как надо, пусто или кусок придётся заменить */
  need: 'laid' | 'empty' | 'replace';
}

export interface Route {
  steps: RouteStep[];
  /** сколько кусков ещё нужно положить (замена стоит 1.5) */
  cost: number;
}

/** Повороты перебираются в этом порядке: при равной длине путь прямее */
const TURNS = [0, 1, 3] as const;
/** Стоимости 0 / 1 / 1.5 умножаются на 2, чтобы раскладывать состояния по целым корзинам */
const SCALE = 2;

/**
 * Кратчайший путь по состояниям «клетка + сторона въезда» (план 14.3): уложенный подходящий
 * кусок стоит 0, пустая клетка — 1, замена непройденного — 1.5. `visit` — клетки (до двух),
 * через которые путь обязан пройти: так боты считают крюк за пассажирами.
 */
export function searchRoute(
  level: Level,
  pieces: Pieces,
  startCell: Cell,
  startHeading: Dir,
  visit: readonly Cell[] = [],
): Route | null {
  const full = (1 << visit.length) - 1;
  const total = level.cols * level.rows * 4 * (full + 1);
  const dist = new Int16Array(total).fill(-1);
  const prev = new Int32Array(total).fill(-1);
  const via = new Uint8Array(total);
  const maskAt = (cell: Cell, mask: number): number => {
    for (let i = 0; i < visit.length; i++) if (visit[i] === cell) mask |= 1 << i;
    return mask;
  };
  const id = (cell: Cell, h: Dir, mask: number): number => (cell * 4 + h) * (full + 1) + mask;

  const buckets: number[][] = [];
  const push = (node: number, cost: number, from: number, how: number): void => {
    if (dist[node]! !== -1 && dist[node]! <= cost) return;
    dist[node] = cost;
    prev[node] = from;
    via[node] = how;
    (buckets[cost] ??= []).push(node);
  };
  push(id(startCell, startHeading, maskAt(startCell, 0)), 0, -1, 0);

  const LAID = balance.route.laid * SCALE;
  const EMPTY = balance.route.empty * SCALE;
  const REPLACE = balance.route.replace * SCALE;

  let goal = -1;
  let goalCost = Infinity;
  let goalVia = 0;

  for (let cost = 0; cost < buckets.length && cost < goalCost; cost++) {
    const bucket = buckets[cost];
    if (!bucket) continue;
    for (let q = 0; q < bucket.length; q++) {
      const node = bucket[q]!;
      if (dist[node] !== cost) continue;
      const mask = node % (full + 1);
      const packed = (node - mask) / (full + 1);
      const h = (packed % 4) as Dir;
      const cell = (packed - h) / 4;
      if (level.terrain[cell] !== 'felt') continue;

      const leave = (to: Dir, price: number, need: number): void => {
        const next = neighbor(level, cell, to);
        if (next === null) return;
        const how = to | (need << 2);
        const at = cost + price;
        if (next === level.station.cell) {
          if (axisOf(to) === level.station.axis && mask === full && at < goalCost) {
            goal = node;
            goalCost = at;
            goalVia = how;
          }
          return;
        }
        if (level.terrain[next] !== 'felt') return;
        push(id(next, to, maskAt(next, mask)), at, node, how);
      };

      const piece = pieces[cell];
      if (!piece) {
        for (const t of TURNS) leave(turn(h, t), EMPTY, 1);
      } else if (piece.passed !== 0) {
        if (canPass(piece, h)) leave(h, LAID, 0);
      } else {
        const exit = exitOf(piece, h);
        if (exit !== null) leave(exit, LAID, 0);
        for (const t of TURNS) if (turn(h, t) !== exit) leave(turn(h, t), REPLACE, 2);
      }
    }
  }
  if (goal < 0) return null;

  const steps: RouteStep[] = [];
  const kinds = ['laid', 'empty', 'replace'] as const;
  let node = goal;
  let how = goalVia;
  while (node >= 0) {
    const mask = node % (full + 1);
    const packed = (node - mask) / (full + 1);
    const from = (packed % 4) as Dir;
    steps.push({ cell: (packed - from) / 4, from, to: (how & 3) as Dir, need: kinds[how >> 2]! });
    how = via[node]!;
    node = prev[node]!;
  }
  steps.reverse();
  return { steps, cost: goalCost / SCALE };
}

/**
 * Кратчайший путь от обрыва до вокзала для подсказок и ботов. Если от обрыва пути нет
 * (рельсы завели в тупик), путь ищется от паровоза — с заменой уже лежащих кусков.
 * null — путь уже дотянут или до вокзала больше не добраться.
 */
export function suggestRouteFor(
  level: Level,
  pieces: Pieces,
  train: Pick<Train, 'cell' | 'heading'>,
  visit: readonly Cell[] = [],
): Route | null {
  const front = findFrontOf(level, pieces, train);
  if (front.kind === 'station' || front.cell === null) return null;
  const direct = searchRoute(level, pieces, front.cell, front.heading, visit);
  if (direct) return direct;
  const next = neighbor(level, train.cell, train.heading);
  return next === null ? null : searchRoute(level, pieces, next, train.heading, visit);
}

/**
 * Можно ли такой путь выложить из кусков: через одну клетку поезд проходит дважды, только если
 * там крестовина — оба раза прямо и поперёк друг друга.
 */
export function isBuildable(route: Route): boolean {
  const seen = new Map<Cell, RouteStep>();
  for (const step of route.steps) {
    const before = seen.get(step.cell);
    if (before) {
      const crossed = before.from === before.to && step.from === step.to;
      if (!crossed || axisOf(before.from) === axisOf(step.from)) return false;
    }
    seen.set(step.cell, step);
  }
  return true;
}

/** Длина кратчайшего пути по свободным клеткам (BFS), шагов; Infinity — пути нет */
export function freeDistance(
  level: Pick<Level, 'cols' | 'rows' | 'terrain'>,
  from: Cell,
  goals: readonly Cell[],
): number {
  const dist = new Int16Array(level.cols * level.rows).fill(-1);
  dist[from] = 0;
  const queue = [from];
  for (let q = 0; q < queue.length; q++) {
    const cell = queue[q]!;
    if (goals.includes(cell)) return dist[cell]!;
    for (const d of [0, 1, 2, 3] as const) {
      const next = neighbor(level as Level, cell, d);
      if (next === null || dist[next] !== -1 || level.terrain[next] !== 'felt') continue;
      dist[next] = dist[cell]! + 1;
      queue.push(next);
    }
  }
  return Infinity;
}
