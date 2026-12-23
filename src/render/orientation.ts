import type { Cell, Level } from '../core/board';
import { ROTATIONS, type Dir, type Piece } from '../core/pieces';

/**
 * Как поле лежит на экране (план 2.1.3). В портрете — как в логике: депо снизу. В ландшафте
 * поле повёрнуто на четверть по часовой: депо слева, паровоз едет вправо.
 */
export interface Orientation {
  readonly landscape: boolean;
  /** размеры поля на экране в клетках */
  readonly cols: number;
  readonly rows: number;
  /** середина клетки на экране, в клетках */
  at(cell: Cell): { x: number; y: number };
  /** клетка под точкой экрана или null за краем */
  cellAt(x: number, y: number): Cell | null;
  dir(d: Dir): Dir;
  piece(p: Piece): Piece;
  /** направление экрана → направление поля: для стрелок клавиатуры */
  undir(d: Dir): Dir;
}

export function orient(size: Pick<Level, 'cols' | 'rows'>, landscape: boolean): Orientation {
  const { cols, rows } = size;
  const turn = landscape ? 1 : 0;
  const dir = (d: Dir): Dir => ((d + turn) % 4) as Dir;
  return {
    landscape,
    cols: landscape ? rows : cols,
    rows: landscape ? cols : rows,
    at(cell) {
      const c = cell % cols;
      const r = Math.floor(cell / cols);
      return landscape ? { x: rows - 1 - r, y: c } : { x: c, y: r };
    },
    cellAt(x, y) {
      const vx = Math.round(x);
      const vy = Math.round(y);
      const c = landscape ? vy : vx;
      const r = landscape ? rows - 1 - vx : vy;
      return c >= 0 && r >= 0 && c < cols && r < rows ? r * cols + c : null;
    },
    dir,
    piece: (p) => ({ kind: p.kind, rot: (p.rot + turn) % ROTATIONS[p.kind] }),
    undir: (d) => ((d + 4 - turn) % 4) as Dir,
  };
}
