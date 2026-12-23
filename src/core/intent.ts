import { neighbor, type Cell, type Level, type Pieces } from './board';
import { ROTATIONS, axisOf, exitOf, opposite, rotFor, sidesOf, type Dir, type PieceKind } from './pieces';
import { colOf, rowOf } from './board';
import { searchRoute, type Route } from './route';
import type { Front } from './track';

/** Что сделает следующий верный ответ (план 2.3.2) */
export type Intent =
  | {
      kind: 'lay';
      cell: Cell;
      /** порядок положений для этой клетки: первое — по умолчанию */
      order: readonly number[];
      index: number;
    }
  | { kind: 'crate' };

export const intentRot = (intent: Extract<Intent, { kind: 'lay' }>): number => intent.order[intent.index]!;

/** Дополнить список положений остальными — по часовой стрелке от последнего */
function clockwise(kind: PieceKind, first: readonly number[]): number[] {
  const out = [...first];
  const count = ROTATIONS[kind];
  const base = out.length ? out[out.length - 1]! : 0;
  for (let i = out.length ? 1 : 0; i < count + 1 && out.length < count; i++) {
    const rot = (base + i) % count;
    if (!out.includes(rot)) out.push(rot);
  }
  return out;
}

/** Подходят ли рельсы соседней клетки к нашей стороне `side` */
function meets(level: Level, pieces: Pieces, cell: Cell, side: Dir): boolean {
  const next = neighbor(level, cell, side);
  if (next === null) return false;
  if (next === level.station.cell) return axisOf(side) === level.station.axis;
  const piece = pieces[next];
  return !!piece && sidesOf(piece).includes(opposite(side));
}

/** Сколько ещё кусков нужно от этой стороны до вокзала */
function costFrom(level: Level, pieces: Pieces, cell: Cell, to: Dir): number {
  const next = neighbor(level, cell, to);
  if (next === null) return Infinity;
  if (next === level.station.cell) return axisOf(to) === level.station.axis ? 0 : Infinity;
  if (level.terrain[next] !== 'felt') return Infinity;
  return searchRoute(level, pieces, next, to)?.cost ?? Infinity;
}

/** Курс от ближайшего лежащего куска (или от ворот депо) к клетке */
function lineFromNearest(level: Level, pieces: Pieces, cell: Cell): Dir {
  const col = colOf(level, cell);
  const row = rowOf(level, cell);
  let best = Infinity;
  let bx = colOf(level, level.depot);
  let by = rowOf(level, level.depot);
  pieces.forEach((p, i) => {
    if (!p || i === cell) return;
    const d = Math.abs(colOf(level, i) - col) + Math.abs(rowOf(level, i) - row);
    if (d < best) {
      best = d;
      bx = colOf(level, i);
      by = rowOf(level, i);
    }
  });
  const dx = col - bx;
  const dy = row - by;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 1 : 3;
  return dy > 0 ? 2 : 0;
}

/**
 * Порядок положений куска на клетке (план 2.3.3): первое — положение по умолчанию.
 * `route` передаётся только на уровнях с подсказками: там клетка подсвечена, и кусок сразу
 * встаёт так, как ведёт подсказанный путь.
 */
export function autoOrient(
  level: Level,
  pieces: Pieces,
  kind: PieceKind,
  cell: Cell,
  front: Front,
  route: Route | null = null,
): number[] {
  const rots = Array.from({ length: ROTATIONS[kind] }, (_, i) => i);
  if (rots.length === 1) return rots;

  if (cell === front.cell) {
    const fits = rots
      .map((rot) => ({ rot, exit: exitOf({ kind, rot }, front.heading) }))
      .filter((o): o is { rot: number; exit: Dir } => o.exit !== null)
      .map((o) => ({ rot: o.rot, cost: costFrom(level, withoutCell(pieces, cell), cell, o.exit) }))
      .sort((a, b) => a.cost - b.cost);
    return clockwise(
      kind,
      fits.map((o) => o.rot),
    );
  }

  const step = route?.steps.find((s) => s.cell === cell && s.need !== 'laid');
  if (step) {
    const rot = rotFor(kind, step.from, step.to);
    if (rot !== null) return clockwise(kind, [rot]);
  }

  const ranked = rots
    .map((rot) => {
      const sides = sidesOf({ kind, rot });
      const joined = sides.filter((s) => meets(level, pieces, cell, s));
      const free = sides.filter((s) => !joined.includes(s));
      const onward = free.length ? Math.min(...free.map((s) => costFrom(level, pieces, cell, s))) : 0;
      return { rot, joined: joined.length, onward };
    })
    .sort((a, b) => b.joined - a.joined || a.onward - b.onward);
  if (ranked[0]!.joined > 0) return clockwise(kind, [ranked[0]!.rot]);

  const heading = lineFromNearest(level, pieces, cell);
  const straightOn = rots
    .map((rot) => ({ rot, exit: exitOf({ kind, rot }, heading) }))
    .filter((o): o is { rot: number; exit: Dir } => o.exit !== null)
    .map((o) => ({ rot: o.rot, cost: costFrom(level, pieces, cell, o.exit) }))
    .sort((a, b) => a.cost - b.cost);
  return clockwise(kind, straightOn.length ? [straightOn[0]!.rot] : []);
}

const withoutCell = (pieces: Pieces, cell: Cell): Pieces =>
  pieces[cell] ? pieces.map((p, i) => (i === cell ? null : p)) : pieces;
