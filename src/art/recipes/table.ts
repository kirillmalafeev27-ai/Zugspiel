import { palette } from '../../config/palette';
import { KIND } from '../../shared/toy3d/mesh';
import {
  MeshBuilder,
  brass,
  enamel,
  felt,
  mixCss,
  mulberry32,
  paint,
  turned,
  woodGrain,
  type V3,
} from '../../shared/woodKit';

/** Столешница: широкие светлые доски под маслом. Размеры и левый верхний угол — в клетках. */
export function tableMesh(x0: number, y0: number, w: number, h: number, seed: number): MeshBuilder {
  const rng = mulberry32(seed);
  const m = new MeshBuilder();
  const board = 2.3;
  let y = y0 - rng() * board;
  while (y < y0 + h) {
    const d = board * (0.86 + rng() * 0.28);
    const tone = rng();
    m.use({
      kind: KIND.wood,
      color: mixCss(palette.table, palette.tableGrain, 0.12 + tone * 0.45),
      rough: 0.36,
      coat: 0.55,
      grain: 0.62,
      seed: rng(),
      axis: 'x',
    });
    const [a, b] = [y + 0.012, y + d - 0.012];
    // стыки досок бегут вразбежку
    const split = x0 + w * (0.2 + rng() * 0.6);
    for (const [l, r] of [
      [x0, split - 0.008],
      [split + 0.008, x0 + w],
    ] as const) {
      const s = rng() * 9;
      m.grid(Math.ceil(r - l), 2, (i, j) => {
        const u = i / Math.ceil(r - l);
        return {
          p: [l + (r - l) * u, a + ((b - a) * j) / 2, 0],
          n: [0, 0, 1],
          tex: [l + (r - l) * u + s, (j / 2) * (b - a) + s, s],
        };
      });
    }
    y += d;
  }
  // тёмные щели между досками
  m.use(woodGrain(mixCss(palette.tableGrain, palette.deep.table, 0.72), { axis: 'x', grain: 0.3 }));
  m.grid(1, 1, (i, j) => ({ p: [x0 + w * i, y0 + h * j, -0.012], n: [0, 0, 1] }));
  return m;
}

/** Катушка ниток, которыми прошит коврик, с воткнутой иголкой */
export function spoolMesh(): MeshBuilder {
  const m = new MeshBuilder();
  const wood = enamel(palette.cars.cream, { rough: 0.3, grain: 0.8 });
  turned(
    m,
    [
      [0, 0],
      [0.17, 0],
      [0.17, 0.045],
      [0.1, 0.075],
      [0.1, 0.33],
      [0.17, 0.36],
      [0.17, 0.4],
      [0.05, 0.405],
      [0.05, 0.36],
      [0, 0.36],
    ],
    wood,
    0.012,
    32,
  );
  m.use(felt(palette.felt.stitch, { grain: 0.9 }));
  for (let i = 0; i < 10; i++)
    m.group({ at: [0, 0, 0.09 + i * 0.0245] }, () => m.torus(0.128 + (i % 2) * 0.006, 0.0165, 32, 8));
  m.use(brass(palette.metal.needle, { rough: 0.12 }));
  m.tube(
    [
      [0.12, 0.1, 0.12],
      [0.19, 0.17, 0.42],
    ],
    0.007,
    6,
  );
  // хвостик нити лежит на столе
  m.use(felt(palette.felt.stitch, { grain: 0.9 }));
  const tail: V3[] = [];
  for (let i = 0; i <= 26; i++) {
    const u = i / 26;
    tail.push([0.12 + u * 0.62, 0.1 + Math.sin(u * 7) * 0.09 * u + u * 0.12, Math.max(0.012, 0.1 - u * 0.5)]);
  }
  m.tube(tail, 0.011, 6);
  return m;
}

/** Баночка эмали с кистью — краска, которой расписаны игрушки */
export function paintPotMesh(color: string, brush: boolean): MeshBuilder {
  const m = new MeshBuilder();
  turned(
    m,
    [
      [0, 0],
      [0.2, 0],
      [0.2, 0.02],
      [0.19, 0.03],
      [0.19, 0.24],
      [0.205, 0.25],
      [0.205, 0.275],
      [0.17, 0.275],
      [0.17, 0.235],
      [0, 0.235],
    ],
    brass(palette.metal.tin, { rough: 0.28 }),
    0.006,
    34,
  );
  m.use(enamel(color, { rough: 0.05, grain: 0.1 }));
  m.group({ at: [0, 0, 0.225] }, () => m.cylinder(0.172, 0.014, 0.004, 32));
  // потёк по борту и этикетка
  m.use(enamel(color, { rough: 0.06, grain: 0 }));
  m.tube(
    [
      [0.06, 0.19, 0.272],
      [0.064, 0.2, 0.22],
      [0.066, 0.202, 0.13],
    ],
    (t) => 0.02 + t * 0.006,
    10,
  );
  m.group({ at: [0.066, 0.2, 0.125] }, () => m.ellipsoid(0.03, 0.016, 0.034, 12));
  if (brush) {
    m.use(enamel(palette.people.blue, { axis: 'x', rough: 0.2 }));
    m.tube(
      [
        [-0.05, -0.03, 0.25],
        [-0.42, -0.3, 0.56],
      ],
      (t) => 0.02 - t * 0.006,
      12,
    );
    m.use(brass(palette.metal.ferrule));
    m.tube(
      [
        [0.03, 0.028, 0.183],
        [-0.055, -0.034, 0.254],
      ],
      0.026,
      12,
    );
  }
  return m;
}

/** Кубики с буквами: ими занимались на прошлом уроке */
export function toyBlockMesh(color: string, seed: number): MeshBuilder {
  const m = new MeshBuilder();
  const rng = mulberry32(seed);
  m.group({ rz: (rng() - 0.5) * 1.2 }, () => {
    m.use(enamel(color, { rough: 0.2, seed: rng() })).box(0.3, 0.3, 0.3, 0.03, 3);
    m.use(paint(palette.people.white, { grain: 0.4 }));
    m.group({ at: [0, 0, 0.292] }, () => m.box(0.21, 0.21, 0.014, 0.02, 2));
    m.group({ at: [0, 0.145, 0.15], rx: -Math.PI / 2 }, () => m.box(0.21, 0.21, 0.014, 0.02, 2));
  });
  return m;
}
