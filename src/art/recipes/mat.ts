import { palette } from '../../config/palette';
import { MeshBuilder, brass, felt, mulberry32, stitch, woodGrain, type V2 } from '../../shared/woodKit';

/** Ширина деревянной рамки коврика, в клетках */
export const FRAME_W = 0.2;
export const FRAME_H = 0.13;

/**
 * Коврик: фетр в деревянной рамке. Клетки прошиты строчкой — это и есть сетка. Начало
 * координат — середина левой дальней клетки, как у клеток поля.
 */
export function matMesh(cols: number, rows: number, seed: number): MeshBuilder {
  const rng = mulberry32(seed);
  const m = new MeshBuilder();
  const cx = (cols - 1) / 2;
  const cy = (rows - 1) / 2;

  m.use(felt(palette.felt.base, { seed: rng() }));
  // фетр лежит чуть волнами: свет лампы скользит по нему
  const wave = (x: number, y: number): number =>
    0.012 * Math.sin(x * 1.3 + 0.6) * Math.cos(y * 1.1) + 0.006 * Math.sin(x * 2.9 + y * 2.3);
  const n = 4;
  m.grid(cols * n, rows * n, (i, j) => {
    const x = -0.5 + i / n;
    const y = -0.5 + j / n;
    const e = 0.02;
    const dx = (wave(x + e, y) - wave(x - e, y)) / (2 * e);
    const dy = (wave(x, y + e) - wave(x, y - e)) / (2 * e);
    const l = Math.hypot(dx, dy, 1);
    return { p: [x, y, 0], n: [-dx / l, -dy / l, 1 / l], tex: [x, y, 0.3] };
  });

  // строчка: по пять стежков на сторону клетки
  const thread = felt(palette.felt.stitch, { rough: 0.8, seed: 0.2 });
  const per = 5;
  const half = 0.062;
  const sew = (a: V2, b: V2): void => {
    const jx = (rng() - 0.5) * 0.012;
    const jy = (rng() - 0.5) * 0.012;
    stitch(m, [a[0] + jx, a[1] + jy], [b[0] - jx, b[1] - jy], thread, 0.0115, 0.002);
  };
  for (let c = 0; c <= cols; c++) {
    if (c === 0 || c === cols) continue;
    for (let k = 0; k < rows * per; k++) {
      const y = -0.5 + (k + 0.5) / per;
      sew([c - 0.5, y - half], [c - 0.5, y + half]);
    }
  }
  for (let r = 1; r < rows; r++) {
    for (let k = 0; k < cols * per; k++) {
      const x = -0.5 + (k + 0.5) / per;
      sew([x - half, r - 0.5], [x + half, r - 0.5]);
    }
  }

  // рамка: четыре рейки и латунные уголки
  const W = cols + FRAME_W * 2;
  const H = rows + FRAME_W * 2;
  const wood = palette.frame.wood;
  for (const s of [-1, 1]) {
    m.use(woodGrain(wood, { axis: 'x', seed: 0.3 + s * 0.2 }));
    m.group({ at: [cx, cy + s * (rows / 2 + FRAME_W / 2), 0] }, () => m.box(W, FRAME_W, FRAME_H, 0.034, 3));
    m.use(woodGrain(wood, { axis: 'y', seed: 0.6 + s * 0.2 }));
    m.group({ at: [cx + s * (cols / 2 + FRAME_W / 2), cy, 0] }, () =>
      m.box(FRAME_W, H - FRAME_W * 2 + 0.02, FRAME_H, 0.034, 3),
    );
  }
  m.use(brass(palette.loco.brass, { rough: 0.24 }));
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const x = cx + sx * (W / 2 - FRAME_W * 0.5);
      const y = cy + sy * (H / 2 - FRAME_W * 0.5);
      m.group({ at: [x - sx * 0.09, y, FRAME_H - 0.006] }, () => m.box(0.36, FRAME_W * 0.74, 0.016, 0.006));
      m.group({ at: [x, y - sy * 0.09, FRAME_H - 0.0055] }, () => m.box(FRAME_W * 0.74, 0.36, 0.016, 0.006));
      for (const [ox, oy] of [
        [0, 0],
        [-sx * 0.2, 0],
        [0, -sy * 0.2],
      ] as const) {
        m.group({ at: [x + ox, y + oy, FRAME_H + 0.009] }, () => m.ellipsoid(0.026, 0.026, 0.012, 14));
      }
    }
  }
  return m;
}
