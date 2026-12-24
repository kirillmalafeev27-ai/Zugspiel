import { palette } from '../../config/palette';
import {
  MeshBuilder,
  brass,
  enamel,
  felt,
  mixCss,
  paint,
  turned,
  woodGrain,
  type Material,
  type V2,
  type V3,
} from '../../shared/woodKit';
import { arm, head, uniformCap } from './people';

const P = palette.loco;
const H = palette.hero;

/** Подвижные части паровоза */
export const LOCO_BONE = {
  body: 0,
  wheel1: 1,
  wheel2: 2,
  wheel3: 3,
  pilot: 4,
  rods: 5,
  driver: 6,
  head: 7,
  armL: 8,
  armR: 9,
  flag: 10,
  scarf: 11,
  chimney: 12,
  /** дышло другого борта: пальцы смотрят в противоположную сторону */
  rodsFar: 13,
} as const;

/** Размеры паровоза в клетках. Нос смотрит вдоль +x, начало координат — середина на полотне. */
export const LOCO = {
  front: 0.5,
  back: -0.48,
  wheelR: 0.112,
  pilotR: 0.074,
  axles: [-0.3, -0.07, 0.16] as const,
  pilotX: 0.37,
  /** низ колёс стоит в пазу */
  railZ: 0.05,
  crank: 0.052,
  chimney: [0.31, 0, 0.8] as V3,
  /** сухопарник: латунный колпак на котле, на нём играет блик */
  dome: [0.1, 0, 0.62] as V3,
  driver: [-0.285, 0, 0.24] as V3,
  headZ: 0.63,
  shoulder: 0.46,
} as const;
export const AXLE_Z = LOCO.railZ + LOCO.wheelR;

/** Колесо: ось вдоль y, наружная сторона — к +y */
export function wheel(
  m: MeshBuilder,
  r: number,
  thick: number,
  look: { rim: string; spoke: string },
  pin = 0,
): void {
  m.group({ at: [0, -thick / 2, 0], rx: -Math.PI / 2 }, () => {
    const ri = r * 0.76;
    m.use(enamel(look.rim, { rough: 0.24 }));
    m.lathe(
      [
        [ri, 0],
        [r, 0],
        [r, thick],
        [ri, thick],
        [ri, 0],
      ],
      { round: 0.006, seg: 30 },
    );
    m.cylinder(ri * 1.01, thick * 0.45, 0.002, 26);
    m.use(enamel(look.spoke, { rough: 0.3, grain: 0.2 }));
    const n = 5;
    for (let i = 0; i < n; i++) {
      m.group({ rz: (i / n) * Math.PI * 2 }, () =>
        m.group({ at: [ri * 0.5, 0, thick * 0.3] }, () => m.box(ri, r * 0.17, thick * 0.55, 0.005)),
      );
    }
    m.use(brass(P.brass));
    m.group({ at: [0, 0, thick * 0.5] }, () => m.cylinder(r * 0.24, thick * 0.72, 0.007, 16));
    if (pin) m.group({ at: [pin, 0, thick * 0.5] }, () => m.cylinder(0.014, thick * 0.9, 0.004, 10));
  });
}

export const wheelLook = { rim: P.wheels, spoke: palette.metal.spoke };

function axle(
  m: MeshBuilder,
  x: number,
  z: number,
  r: number,
  y: number,
  pin = 0,
  sides: readonly number[] = [1, -1],
): void {
  for (const s of sides) {
    m.group({ at: [x, s * y, z], rz: s > 0 ? 0 : Math.PI }, () =>
      wheel(m, r, 0.052, wheelLook, s > 0 ? pin : -pin),
    );
  }
  m.use(enamel(P.wheels));
  m.group({ at: [x, -y, z], rx: -Math.PI / 2 }, () => m.cylinder(0.018, y * 2, 0.002, 8));
}

/** Лежачая точёная деталь вдоль +x */
function along(m: MeshBuilder, x: number, z: number, fn: () => void, y = 0): void {
  m.group({ at: [x, y, z], ry: Math.PI / 2 }, fn);
}

/** Латунный буфер, смотрит вдоль +x */
export function buffer(m: MeshBuilder, x: number, y: number, z: number, dir: number): void {
  m.group({ at: [x, y, z], ry: (dir * Math.PI) / 2 }, () => {
    turned(
      m,
      [
        [0, 0],
        [0.016, 0],
        [0.016, 0.034],
        [0.04, 0.038],
        [0.043, 0.05],
        [0, 0.056],
      ],
      brass(P.brass),
      0.006,
      18,
    );
  });
}

export function locoMesh(): MeshBuilder {
  const m = new MeshBuilder();
  buildLoco(m);
  return m;
}

/** Насколько колёса и дышла отстоят от оси паровоза */
export const LOCO_SIDE = { wheel: 0.172, rod: 0.216 } as const;

/**
 * Паровоз внутри чужой сборки: там его можно повернуть. `sides` — на каких бортах есть колёса и
 * дышла: на экране тем ближние крутятся отдельно.
 */
export function buildLoco(m: MeshBuilder, sides: readonly number[] = [1, -1]): void {
  const green = enamel(P.body, { seed: 0.2, rough: 0.13 });
  const dark = enamel(P.cab, { seed: 0.6, rough: 0.16 });
  const gold = brass(P.brass, { rough: 0.17 });
  const black = enamel(P.chimney, { rough: 0.2, grain: 0.3 });

  // рама и площадка
  m.use(enamel(P.wheels, { rough: 0.35 }));
  m.group({ at: [0, 0, 0.13] }, () => m.box(0.86, 0.22, 0.1, 0.012));
  m.use(dark);
  m.group({ at: [-0.02, 0, 0.225] }, () => m.box(0.92, 0.42, 0.026, 0.01));
  // латунный кант площадки
  m.use(gold);
  for (const s of [1, -1])
    m.tube(
      [
        [-0.47, s * 0.212, 0.238],
        [0.43, s * 0.212, 0.238],
      ],
      0.0075,
      6,
    );

  // котёл
  const bz = 0.4;
  along(m, -0.12, bz, () => {
    turned(
      m,
      [
        [0, 0],
        [0.15, 0],
        [0.158, 0.03],
        [0.16, 0.24],
        [0.156, 0.46],
        [0, 0.46],
      ],
      green,
      0.012,
      40,
    );
    m.use(gold);
    for (const x of [0.05, 0.2, 0.355]) m.group({ at: [0, 0, x] }, () => m.torus(0.158, 0.0105, 40, 8));
    // дымовая коробка
    turned(
      m,
      [
        [0, 0.4],
        [0.151, 0.4],
        [0.153, 0.51],
        [0.118, 0.552],
        [0, 0.562],
      ],
      black,
      0.022,
      36,
    );
    m.use(gold);
    m.group({ at: [0, 0, 0.549] }, () => m.torus(0.094, 0.0085, 30, 8));
    m.group({ at: [0, 0, 0.566] }, () => m.ellipsoid(0.02));
  });
  // седло котла
  m.use(dark);
  m.group({ at: [0.16, 0, 0.245] }, () => m.box(0.5, 0.24, 0.1, 0.02));

  // сухопарник
  m.group({ at: [0.085, 0, bz + 0.142] }, () =>
    turned(
      m,
      [
        [0, 0],
        [0.07, 0],
        [0.06, 0.018],
        [0.055, 0.065],
        [0.036, 0.1],
        [0, 0.112],
      ],
      gold,
      0.018,
      26,
    ),
  );
  // свисток
  m.group({ at: [-0.075, 0.03, bz + 0.13] }, () => {
    turned(
      m,
      [
        [0, 0],
        [0.012, 0],
        [0.012, 0.05],
        [0.022, 0.055],
        [0.022, 0.085],
        [0, 0.092],
      ],
      gold,
      0.005,
      14,
    );
  });

  // труба: пружинит на каждом «чух»
  m.withBone(LOCO_BONE.chimney, () => {
    m.group({ at: [LOCO.chimney[0], 0, bz + 0.135] }, () => {
      turned(
        m,
        [
          [0, 0],
          [0.064, 0],
          [0.046, 0.026],
          [0.043, 0.13],
          [0.056, 0.18],
          [0.088, 0.235],
          [0.09, 0.262],
          [0.07, 0.27],
          [0.052, 0.225],
          [0, 0.18],
        ],
        black,
        0.01,
        30,
      );
      m.use(gold);
      m.group({ at: [0, 0, 0.246] }, () => m.torus(0.0885, 0.0095, 30, 8));
      m.group({ at: [0, 0, 0.026] }, () => m.torus(0.05, 0.007, 24, 6));
    });
  });

  // фонарь впереди: матовое стекло, не огонь
  along(m, 0.4, bz + 0.175, () => {
    turned(
      m,
      [
        [0, 0],
        [0.036, 0],
        [0.042, 0.02],
        [0.042, 0.052],
        [0, 0.052],
      ],
      gold,
      0.006,
      20,
    );
    m.use(enamel(palette.ivory.lamp, { rough: 0.06, grain: 0 }));
    m.group({ at: [0, 0, 0.05] }, () => m.ellipsoid(0.034, 0.034, 0.014, 18));
  });

  // передний брус и буфера
  m.use(dark);
  m.group({ at: [0.435, 0, 0.13] }, () => m.box(0.036, 0.4, 0.082, 0.01));
  m.use(enamel(palette.ivory.beam, { grain: 0.2 }));
  for (const s of [1, -1]) m.group({ at: [0.452, s * 0.13, 0.135] }, () => m.box(0.008, 0.07, 0.072, 0.003));
  for (const s of [1, -1]) buffer(m, 0.45, s * 0.13, 0.171, 1);
  // метельник
  m.use(gold);
  for (let i = -2; i <= 2; i++)
    m.tube(
      [
        [0.455, i * 0.05, 0.15],
        [0.49 - Math.abs(i) * 0.012, i * 0.058, 0.07],
      ],
      0.0075,
      6,
    );

  // будка: открытая, чтобы машинист был виден
  cab(m, dark, gold);

  // сцепка сзади
  m.use(gold);
  m.tube(
    [
      [-0.455, 0, 0.19],
      [-0.5, 0, 0.19],
      [-0.515, 0, 0.215],
    ],
    0.012,
    8,
  );

  // колёса
  const y = LOCO_SIDE.wheel;
  LOCO.axles.forEach((x, i) =>
    m.withBone(LOCO_BONE.wheel1 + i, () => axle(m, x, AXLE_Z, LOCO.wheelR, y, LOCO.crank, sides)),
  );
  m.withBone(LOCO_BONE.pilot, () => axle(m, LOCO.pilotX, LOCO.railZ + LOCO.pilotR, LOCO.pilotR, y, 0, sides));
  // дышла: в исходной позе палец ближнего борта смотрит вдоль +x, дальнего — назад
  for (const side of sides) {
    m.withBone(side > 0 ? LOCO_BONE.rods : LOCO_BONE.rodsFar, () => {
      m.use(gold);
      const a = LOCO.axles[0] + side * LOCO.crank;
      const b = LOCO.axles[2] + side * LOCO.crank;
      m.group({ at: [(a + b) / 2, side * LOCO_SIDE.rod, AXLE_Z - 0.012] }, () =>
        m.box(b - a + 0.05, 0.014, 0.024, 0.006),
      );
    });
  }

  driver(m);
}

function cab(m: MeshBuilder, dark: Material, gold: Material): void {
  const green = enamel(P.body, { seed: 0.8, rough: 0.14 });
  m.use(woodGrain(palette.plain.floor, { axis: 'y', grain: 0.6 }));
  m.group({ at: [-0.3, 0, 0.245] }, () => m.box(0.33, 0.37, 0.016, 0.004));
  // передняя стенка с круглыми окнами
  m.use(green);
  m.group({ at: [-0.135, 0, 0.245] }, () => m.box(0.03, 0.42, 0.33, 0.012));
  for (const s of [1, -1]) {
    m.group({ at: [-0.151, s * 0.13, 0.48], ry: -Math.PI / 2 }, () => {
      m.use(enamel(palette.lacquer.glass, { rough: 0.04, grain: 0 })).cylinder(0.044, 0.004, 0.002, 22);
      m.use(gold).torus(0.046, 0.0085, 22, 8);
    });
    // бока с латунным поручнем
    m.use(green);
    const side: V2[] = [
      [-0.32, 0],
      [0, 0],
      [0, 0.3],
      [-0.04, 0.27],
      [-0.1, 0.2],
      [-0.22, 0.175],
      [-0.32, 0.175],
    ];
    m.group(
      { at: [-0.14, s * 0.197 + (s > 0 ? -0.013 : -0.013), 0.245], rx: -Math.PI / 2, scale: [1, -1, 1] },
      () => m.extrude({ outer: side }, 0.026, 0.007, { bottom: true }),
    );
    m.use(gold);
    m.tube(
      [
        [-0.46, s * 0.197, 0.425],
        [-0.36, s * 0.197, 0.425],
        [-0.26, s * 0.197, 0.444],
        [-0.19, s * 0.197, 0.51],
        [-0.145, s * 0.197, 0.552],
      ],
      0.0095,
      8,
    );
    // латунный номер на боку
    m.group(
      { at: [-0.36, s * 0.211, 0.335], rx: s > 0 ? -Math.PI / 2 : Math.PI / 2, scale: [1.35, 0.85, 1] },
      () => m.cylinder(0.034, 0.01, 0.003, 20),
    );
  }
  m.use(green);
  m.group({ at: [-0.462, 0, 0.245] }, () => m.box(0.026, 0.42, 0.165, 0.01));
  m.use(gold);
  m.tube(
    [
      [-0.462, -0.2, 0.413],
      [-0.462, 0.2, 0.413],
    ],
    0.0095,
    8,
  );
  // козырёк над стёклами
  m.use(dark);
  m.group({ at: [-0.15, 0, 0.572], ry: 0.06 }, () => m.box(0.11, 0.47, 0.022, 0.01));
  // уголь в бункере
  m.use(enamel(palette.lacquer.coal, { rough: 0.35, grain: 0.8 }));
  const lumps: [number, number, number][] = [
    [-0.425, -0.12, 0.034],
    [-0.42, -0.05, 0.03],
    [-0.43, 0.03, 0.036],
    [-0.418, 0.1, 0.031],
    [-0.4, 0.15, 0.026],
    [-0.405, -0.155, 0.025],
    [-0.412, 0.0, 0.028],
  ];
  for (const [x, yy, r] of lumps)
    m.group({ at: [x, yy, 0.385 + r * 0.4], rz: x * 40, rx: yy * 9 }, () =>
      m.box(r * 1.7, r * 1.5, r * 1.4, r * 0.4),
    );
}

/** Герой серии: синяя фуражка, оранжевый шарф. Смотрит вдоль +x. */
export function driver(m: MeshBuilder): void {
  const [x, y, z] = LOCO.driver;
  const face = -Math.PI / 2;
  m.withBone(LOCO_BONE.driver, () => {
    m.group({ at: [x, y, z], rz: face }, () => {
      turned(
        m,
        [
          [0, 0],
          [0.108, 0],
          [0.114, 0.07],
          [0.1, 0.18],
          [0.074, 0.25],
          [0, 0.262],
        ],
        enamel(H.coat, { rough: 0.2 }),
        0.022,
        28,
      );
      m.use(brass(P.brass));
      for (const bz of [0.09, 0.15, 0.205])
        m.group({ at: [0, 0.112 - Math.max(0, bz - 0.08) * 0.19, bz] }, () =>
          m.ellipsoid(0.013, 0.01, 0.013, 10),
        );
      // шарф
      m.use(felt(H.scarf, { rough: 0.9 }));
      m.group({ at: [0, 0.004, 0.262], rx: 0.1 }, () => {
        m.torus(0.074, 0.034, 28, 12);
        m.group({ at: [0, 0, 0.026] }, () => m.torus(0.062, 0.026, 28, 10));
      });
      m.group({ at: [0.034, 0.088, 0.24], rx: 0.35, rz: -0.2 }, () => m.ellipsoid(0.03, 0.024, 0.032, 12));
    });
  });
  // хвост шарфа развевается на ходу
  m.withBone(LOCO_BONE.scarf, () => {
    m.use(felt(H.scarf, { rough: 0.9 }));
    const tail = (yy: number, l: number): void => {
      m.tube(
        [
          [x - 0.07, yy * 0.6, z + 0.262],
          [x - 0.12, yy, z + 0.25],
          [x - 0.12 - l * 0.5, yy * 1.35, z + 0.225],
          [x - 0.12 - l, yy * 1.5, z + 0.236],
        ],
        (t) => 0.02 + t * 0.012,
        10,
        0.45,
      );
    };
    tail(0.055, 0.17);
    tail(0.1, 0.11);
  });
  m.withBone(LOCO_BONE.head, () => {
    m.group({ at: [x, y, LOCO.headZ], rz: face, rx: 0 }, () => {
      const r = 0.112;
      m.group({ rx: 0.1 }, () => {
        head(m, r, H.skin, { hair: palette.hair.hero });
        uniformCap(m, r, H.cap);
        // уши
        m.use(paint(mixCss(H.skin, palette.people.cheek, 0.25), { grain: 0.1 }));
        for (const s of [-1, 1])
          m.group({ at: [s * r * 0.98, -r * 0.02, -r * 0.05] }, () =>
            m.ellipsoid(r * 0.16, r * 0.2, r * 0.26, 12),
          );
      });
    });
  });
  // руки опущены на борта; позы — поворотом вокруг плеч
  const hand = (s: number): void => {
    m.group({ at: [x, y, z], rz: face }, () =>
      arm(m, s, [s * 0.092, 0.012, LOCO.shoulder - z], 0.17, 0.034, H.coat, H.skin, 0.55, 0.5),
    );
  };
  m.withBone(LOCO_BONE.armL, () => hand(-1));
  m.withBone(LOCO_BONE.armR, () => hand(1));
  // флажок — появляется только на прибытии
  m.withBone(LOCO_BONE.flag, () => {
    const hx = x + 0.085;
    const hy = -0.19;
    const hz = LOCO.shoulder - 0.13;
    m.use(woodGrain(palette.plain.stick)).tube(
      [
        [hx, hy, hz],
        [hx + 0.2, hy - 0.03, hz - 0.03],
      ],
      0.009,
      8,
    );
    m.group({ at: [hx + 0.2, hy - 0.03, hz - 0.03], rz: 1.4 }, () => {
      m.use(enamel(palette.people.white, { grain: 0.1 })).box(0.15, 0.11, 0.008, 0.003);
      m.use(enamel(H.cap, { grain: 0.1 }));
      m.group({ at: [0, 0, 0.004] }, () => m.box(0.15, 0.04, 0.009, 0.003));
    });
  });
}
