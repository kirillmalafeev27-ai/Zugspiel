import type { Level, Terrain } from '../core/board';
import { rotFor, type Dir, type Piece } from '../core/pieces';

const COLS = 7;
const ROWS = 9;
const at = (c: number, r: number): number => r * COLS + c;

/** Петля для заставки: восемь поворотов, вокзал и две платформы внутри */
const TURNS: readonly [number, number, Dir, Dir][] = [
  [3, 1, 1, 1],
  [4, 1, 1, 1],
  [5, 1, 1, 2],
  [5, 2, 2, 2],
  [5, 3, 2, 3],
  [4, 3, 3, 2],
  [4, 4, 2, 1],
  [5, 4, 1, 2],
  [5, 5, 2, 2],
  [5, 6, 2, 3],
  [4, 6, 3, 3],
  [3, 6, 3, 3],
  [2, 6, 3, 3],
  [1, 6, 3, 0],
  [1, 5, 0, 0],
  [1, 4, 0, 0],
  [1, 3, 0, 0],
  [1, 2, 0, 0],
  [1, 1, 0, 1],
  [2, 1, 1, 1],
];

export interface LoopStep {
  cell: number;
  from: Dir;
  to: Dir;
}
export const menuLoop: readonly LoopStep[] = TURNS.map(([c, r, from, to]) => ({ cell: at(c, r), from, to }));

export const menuPieces: ReadonlyMap<number, Piece> = new Map(
  menuLoop.slice(1).map((s): [number, Piece] => {
    const kind = s.from === s.to ? 'straight' : 'curve';
    return [s.cell, { kind, rot: rotFor(kind, s.from, s.to)! }];
  }),
);

/** Поле заставки: деревня, пруд и депо. В раунде не участвует. */
export const menuLevel: Level = (() => {
  const terrain: Terrain[] = new Array<Terrain>(COLS * ROWS).fill('felt');
  const set = (t: Terrain, ...cells: [number, number][]): void =>
    cells.forEach(([c, r]) => (terrain[at(c, r)] = t));
  set('tree', [0, 0], [6, 0], [0, 2], [6, 3], [0, 5], [6, 6], [0, 8], [5, 8], [6, 8], [2, 2]);
  set('house', [3, 3], [2, 5], [6, 5], [0, 7], [4, 2]);
  set('pond', [2, 3], [2, 4], [3, 4], [1, 8], [2, 8]);
  terrain[at(3, 8)] = 'depot';
  terrain[at(3, 1)] = 'station';
  return {
    id: 0,
    seed: 2024,
    cols: COLS,
    rows: ROWS,
    terrain,
    depot: at(3, 8),
    start: at(3, 7),
    startHeading: 0,
    station: { cell: at(3, 1), axis: 1 },
    platforms: [at(3, 5), at(4, 5)],
    ponds: [
      [at(2, 3), at(2, 4), at(3, 4)],
      [at(1, 8), at(2, 8)],
    ],
    pathLength: 0,
  };
})();
