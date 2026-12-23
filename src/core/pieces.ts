/** Стороны клетки и направления движения: 0 — от игрока (к дальнему краю), дальше по часовой. */
export type Dir = 0 | 1 | 2 | 3;
export const N: Dir = 0;
export const E: Dir = 1;
export const S: Dir = 2;
export const W: Dir = 3;
export const DIRS: readonly Dir[] = [N, E, S, W];

export const DX: readonly number[] = [0, 1, 0, -1];
export const DY: readonly number[] = [-1, 0, 1, 0];

export const opposite = (d: Dir): Dir => ((d + 2) % 4) as Dir;
export const turn = (d: Dir, quarters: number): Dir => ((((d + quarters) % 4) + 4) % 4) as Dir;
/** 0 — ось «север-юг», 1 — «запад-восток» */
export const axisOf = (d: Dir): 0 | 1 => (d % 2) as 0 | 1;

export type PieceKind = 'straight' | 'curve' | 'cross';
export const PIECE_KINDS: readonly PieceKind[] = ['straight', 'curve', 'cross'];

/**
 * Кусок рельсов. `rot`:
 * прямой — 0 «север-юг», 1 «запад-восток»;
 * поворот — соединяет сторону rot и следующую по часовой (0: С–В, 1: В–Ю, 2: Ю–З, 3: З–С);
 * крестовина — всегда 0.
 */
export interface Piece {
  kind: PieceKind;
  rot: number;
}

export const ROTATIONS: Readonly<Record<PieceKind, number>> = { straight: 2, curve: 4, cross: 1 };

/** Стороны клетки, к которым подходят рельсы */
export function sidesOf(piece: Piece): readonly Dir[] {
  switch (piece.kind) {
    case 'straight':
      return piece.rot === 0 ? [N, S] : [E, W];
    case 'curve':
      return [turn(N, piece.rot), turn(N, piece.rot + 1)];
    case 'cross':
      return DIRS;
  }
}

/**
 * Куда выйдет паровоз, въехавший в клетку курсом `heading`: новый курс или null, если
 * с этой стороны въезда нет. Единственная функция про геометрию куска — её используют
 * логика, подсказки и боты (план 13.3.6).
 */
export function exitOf(piece: Piece, heading: Dir): Dir | null {
  const entry = opposite(heading);
  switch (piece.kind) {
    case 'straight':
      return axisOf(heading) === piece.rot ? heading : null;
    case 'cross':
      return heading;
    case 'curve': {
      const a = turn(N, piece.rot);
      const b = turn(N, piece.rot + 1);
      if (entry === a) return b;
      if (entry === b) return a;
      return null;
    }
  }
}

/** Положение куска, при котором он проводит поезд из курса `from` в курс `to`, или null */
export function rotFor(kind: PieceKind, from: Dir, to: Dir): number | null {
  for (let rot = 0; rot < ROTATIONS[kind]; rot++) {
    if (exitOf({ kind, rot }, from) === to) return rot;
  }
  return null;
}
