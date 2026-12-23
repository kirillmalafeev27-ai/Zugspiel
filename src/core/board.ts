import { DX, DY, axisOf, type Dir, type Piece } from './pieces';

/** Клетка поля — индекс row * cols + col. Ряд 0 — дальний край, последний — ближний. */
export type Cell = number;

export type Terrain = 'felt' | 'tree' | 'house' | 'pond' | 'depot' | 'station';

/** Сгенерированный уровень: только данные, в раунде не меняется */
export interface Level {
  id: number;
  seed: number;
  cols: number;
  rows: number;
  terrain: readonly Terrain[];
  depot: Cell;
  /** клетка перед депо — первая, куда выедет паровоз */
  start: Cell;
  /** курс, которым паровоз выезжает из депо */
  startHeading: Dir;
  station: { cell: Cell; axis: 0 | 1 };
  platforms: readonly Cell[];
  ponds: readonly (readonly Cell[])[];
  /** длина кратчайшего пути от клетки перед депо до клетки у конца вокзала, шагов */
  pathLength: number;
}

/** Уложенный кусок. passed — по каким осям/въездам паровоз уже проехал */
export interface Placed extends Piece {
  /** биты осей: 1 — «север-юг», 2 — «запад-восток»; у прямого и поворота любой бит значит «пройден» */
  passed: number;
  /** порядковый номер укладки — для вида (сид волокон) */
  serial: number;
}

export type Pieces = readonly (Placed | null)[];

export const cellAt = (level: Level, col: number, row: number): Cell => row * level.cols + col;
export const colOf = (level: Level, cell: Cell): number => cell % level.cols;
export const rowOf = (level: Level, cell: Cell): number => Math.floor(cell / level.cols);

export const inside = (level: Level, col: number, row: number): boolean =>
  col >= 0 && row >= 0 && col < level.cols && row < level.rows;

/** Соседняя клетка в направлении dir или null за краем поля */
export function neighbor(level: Level, cell: Cell, dir: Dir): Cell | null {
  const col = colOf(level, cell) + DX[dir]!;
  const row = rowOf(level, cell) + DY[dir]!;
  return inside(level, col, row) ? cellAt(level, col, row) : null;
}

export const isFelt = (level: Level, cell: Cell): boolean => level.terrain[cell] === 'felt';

export const isPassed = (piece: Placed | null | undefined): boolean => !!piece && piece.passed !== 0;

/** Можно ли положить сюда кусок (план 2.2.5) */
export const canLay = (level: Level, pieces: Pieces, cell: Cell): boolean =>
  isFelt(level, cell) && !isPassed(pieces[cell]);

export const passBit = (heading: Dir): number => (axisOf(heading) === 0 ? 1 : 2);

/**
 * Свободен ли уложенный кусок для ещё одного проезда курсом heading:
 * крестовину можно проехать дважды, второй раз — поперёк (план 2.4.5).
 */
export const canPass = (piece: Placed, heading: Dir): boolean =>
  piece.kind === 'cross' ? (piece.passed & passBit(heading)) === 0 : piece.passed === 0;
