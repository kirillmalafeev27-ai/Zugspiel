import { palette } from '../../config/palette';
import {
  MeshBuilder,
  brass,
  enamel,
  mixCss,
  mulberry32,
  paint,
  woodGrain,
  type Material,
  type V2,
} from '../../shared/woodKit';

const P = palette.house;

/** Окошко на стене, смотрящей на зрителя (нормаль +y). Начало координат — центр окна на стене. */
export function frontWindow(m: MeshBuilder, w: number, h: number, frame: string, shutter?: string): void {
  m.group({ rx: -Math.PI / 2 }, () => {
    // после поворота z смотрит на зрителя, y — вниз
    m.use(enamel(P.window, { rough: 0.08, grain: 0.1 })).box(w, h, 0.014, 0.004);
    m.use(paint(frame));
    m.group({ at: [0, -h / 2, 0] }, () => m.box(w + 0.03, 0.02, 0.026, 0.006));
    m.group({ at: [0, h / 2 + 0.004, 0] }, () => m.box(w + 0.05, 0.026, 0.038, 0.006));
    m.group({ at: [-w / 2, 0, 0] }, () => m.box(0.018, h, 0.026, 0.006));
    m.group({ at: [w / 2, 0, 0] }, () => m.box(0.018, h, 0.026, 0.006));
    m.box(0.012, h, 0.022, 0.004);
    m.box(w, 0.012, 0.022, 0.004);
    if (shutter) {
      m.use(enamel(shutter, { grain: 0.5 }));
      for (const s of [-1, 1])
        m.group({ at: [s * (w / 2 + 0.042), 0, 0] }, () => m.box(0.05, h + 0.01, 0.018, 0.006));
    }
  });
}

/** Двускатная крыша из дранки: конёк вдоль x, скаты — рядами дощечек внахлёст */
export function gableRoof(
  m: MeshBuilder,
  look: Material,
  {
    w,
    d,
    z,
    rise,
    over = 0.06,
    rows = 4,
  }: { w: number; d: number; z: number; rise: number; over?: number; rows?: number },
): void {
  const run = d / 2 + over;
  const slope = Math.atan2(rise, d / 2);
  const len = run / Math.cos(slope) + 0.01;
  const top = z + rise + 0.012;
  for (const s of [1, -1]) {
    for (let i = 0; i < rows; i++) {
      const row = len / rows;
      const mid = (i + 0.5) * row;
      const y = Math.cos(slope) * mid * s;
      const zz = top - Math.sin(slope) * mid;
      m.use({ ...look, seed: (look.seed + i * 0.13 + (s > 0 ? 0.4 : 0)) % 1 });
      m.group({ at: [0, y, zz - 0.012], rx: -s * (slope + 0.07) }, () =>
        m.box(w + over * 2, row * 1.22, 0.03, 0.01),
      );
    }
  }
  m.use({ ...look, color: mixCss(look.color, '#ffffff', 0.1) });
  m.group({ at: [0, 0, top - 0.012], ry: Math.PI / 2 }, () =>
    m.group({ at: [0, 0, -(w / 2 + over + 0.006)] }, () =>
      m.cylinder(0.024, w + over * 2 + 0.012, 0.008, 12),
    ),
  );
}

/** Стены с фронтонами под двускатную крышу */
export function gableWalls(
  m: MeshBuilder,
  look: Material,
  w: number,
  d: number,
  h: number,
  rise: number,
): void {
  const side: V2[] = [
    [-d / 2, 0],
    [d / 2, 0],
    [d / 2, h],
    [0, h + rise],
    [-d / 2, h],
  ];
  m.use(look);
  // фигура лежит в плоскости y–z, доска тянется вдоль x
  m.group({ at: [-w / 2, 0, 0], rz: Math.PI / 2, rx: Math.PI / 2 }, () =>
    m.extrude({ outer: side }, w, 0.014),
  );
}

function chimney(m: MeshBuilder, x: number, y: number, z: number): void {
  m.use(paint(mixCss(P.roof, '#c8a58a', 0.35)));
  m.group({ at: [x, y, z] }, () => m.box(0.085, 0.085, 0.2, 0.01));
  m.use(paint(P.frame));
  m.group({ at: [x, y, z + 0.19] }, () => m.box(0.11, 0.11, 0.03, 0.01));
}

function door(m: MeshBuilder, x: number, y: number, h: number, color: string): void {
  m.group({ at: [x, y, h / 2], rx: -Math.PI / 2 }, () => {
    m.use(paint(P.frame)).box(0.15, h + 0.02, 0.016, 0.006);
    m.use(enamel(color, { axis: 'y' }));
    m.group({ at: [0, 0.006, 0.006] }, () => m.box(0.115, h - 0.01, 0.018, 0.006));
    m.use(brass(palette.loco.brass));
    m.group({ at: [0.036, 0.02, 0.026] }, () => m.ellipsoid(0.011));
  });
}

/** Крыши чуть светлее палитры в бликах: на тёмном фетре скат не должен сливаться в пятно */
const ROOF = mixCss(P.roof, '#c4b3a4', 0.14);

/** Крашеная подставка: натуральное дерево на поле — только у рельсов */
export const BASE_COLOR = mixCss(P.frame, P.wall, 0.3);
function base(m: MeshBuilder, w: number, d: number, seed: number): void {
  m.use(enamel(BASE_COLOR, { seed, axis: 'x', rough: 0.34 }));
  m.box(w, d, 0.035, 0.014);
}

/** Домик с цветными ставнями */
function cottage(m: MeshBuilder, seed: number, shutter: string): void {
  const w = 0.62;
  const d = 0.42;
  const h = 0.4;
  const rise = 0.17;
  base(m, 0.74, 0.6, seed);
  m.group({ at: [0, 0, 0.03] }, () => {
    gableWalls(m, paint(P.wall, { seed }), w, d, h, rise);
    gableRoof(m, enamel(ROOF, { seed, axis: 'x', rough: 0.24 }), { w, d, z: h, rise, over: 0.035, rows: 3 });
    chimney(m, 0.17, -0.09, h + 0.06);
    door(m, 0, d / 2, 0.24, palette.people.brown);
    for (const x of [-0.19, 0.19])
      m.group({ at: [x, d / 2, 0.215] }, () => frontWindow(m, 0.09, 0.13, P.frame, shutter));
  });
}

/** Фахверковый домик: тёмные брусья по белой стене */
function halfTimbered(m: MeshBuilder, seed: number): void {
  const w = 0.52;
  const d = 0.5;
  const h = 0.4;
  base(m, 0.68, 0.64, seed);
  m.group({ at: [0, 0, 0.03] }, () => {
    m.group({ rz: Math.PI / 2 }, () => {
      gableWalls(m, paint(P.wall, { seed }), d, w, h, 0.34);
      gableRoof(m, enamel(ROOF, { seed, axis: 'x', rough: 0.3 }), {
        w: d,
        d: w,
        z: h,
        rise: 0.34,
        over: 0.055,
      });
    });
    // брусья на фронтоне, смотрящем на зрителя
    m.use(woodGrain(P.frame, { seed, axis: 'x', grain: 0.6 }));
    const beam = (x0: number, z0: number, x1: number, z1: number, t = 0.032): void => {
      const l = Math.hypot(x1 - x0, z1 - z0);
      const a = Math.atan2(z1 - z0, x1 - x0);
      m.group({ at: [(x0 + x1) / 2, d / 2, (z0 + z1) / 2], ry: -a }, () =>
        m.group({ rx: -Math.PI / 2 }, () => m.box(l, t, 0.016, 0.006)),
      );
    };
    beam(-w / 2, 0.02, w / 2, 0.02);
    beam(-w / 2, 0.21, w / 2, 0.21);
    beam(-w / 2, h, w / 2, h);
    beam(-w / 2 + 0.016, 0.02, -w / 2 + 0.016, h);
    beam(w / 2 - 0.016, 0.02, w / 2 - 0.016, h);
    beam(-0.1, h, 0, h + 0.27, 0.026);
    beam(0.1, h, 0, h + 0.27, 0.026);
    beam(-w / 2, 0.22, -0.1, h - 0.01, 0.026);
    beam(w / 2, 0.22, 0.1, h - 0.01, 0.026);
    m.group({ at: [-0.13, d / 2, 0.12] }, () => frontWindow(m, 0.09, 0.09, P.frame));
    m.group({ at: [0, d / 2, 0.305] }, () => frontWindow(m, 0.1, 0.1, P.frame));
    door(m, 0.11, d / 2, 0.19, palette.people.blue);
    chimney(m, 0.12, -0.12, h + 0.16);
  });
}

/** Восьмигранная зайфенская церковь — её вытачивают из дерева уже двести лет */
function church(m: MeshBuilder, seed: number): void {
  base(m, 0.78, 0.74, seed);
  const oct = (r: number, h: number, look: Material, round = 0.012): void => {
    m.group({ rz: Math.PI / 8 }, () =>
      m.use(look).extrude(
        {
          outer: Array.from({ length: 8 }, (_, i) => [
            Math.cos((i / 8) * Math.PI * 2) * r,
            Math.sin((i / 8) * Math.PI * 2) * r,
          ]),
        },
        h,
        round,
      ),
    );
  };
  const cone = (r0: number, r1: number, z0: number, z1: number, look: Material): void => {
    m.use(look);
    for (let i = 0; i < 8; i++) {
      const a = ((i - 0.5) / 8) * Math.PI * 2 + Math.PI / 8 + Math.PI / 8;
      const b = a + Math.PI / 4;
      const p = (r: number, t: number, z: number): [number, number, number] => [
        Math.cos(t) * r,
        Math.sin(t) * r,
        z,
      ];
      const mid = (a + b) / 2;
      const k = Math.atan2(z1 - z0, (r0 - r1) * Math.cos(Math.PI / 8));
      const n: [number, number, number] = [
        Math.cos(mid) * Math.sin(k),
        Math.sin(mid) * Math.sin(k),
        Math.cos(k),
      ];
      m.grid(1, 1, (u, v) => ({ p: v === 0 ? p(r0, u ? b : a, z0) : p(r1, u ? b : a, z1), n }));
    }
  };
  const wall = paint(P.wall, { seed });
  const roof = enamel(ROOF, { seed, rough: 0.24 });
  m.group({ at: [0, 0, 0.03] }, () => {
    oct(0.32, 0.36, wall);
    m.group({ at: [0, 0, 0.35] }, () => oct(0.37, 0.035, roof, 0.01));
    cone(0.36, 0.13, 0.38, 0.62, roof);
    m.group({ at: [0, 0, 0.58] }, () => oct(0.12, 0.17, wall));
    m.group({ at: [0, 0, 0.74] }, () => oct(0.15, 0.025, roof, 0.008));
    cone(0.145, 0.012, 0.76, 0.98, roof);
    m.group({ at: [0, 0, 0.99] }, () => m.use(brass(palette.loco.brass)).ellipsoid(0.03));
    m.group({ at: [0, 0, 1.0] }, () => m.use(brass(palette.loco.brass)).cylinder(0.008, 0.09, 0.003, 8));
    const y = 0.32 * Math.cos(Math.PI / 8);
    door(m, 0, y, 0.18, palette.people.brown);
    for (const s of [-1, 1]) {
      m.group({ rz: (s * Math.PI) / 4 }, () =>
        m.group({ at: [0, y, 0.2] }, () => frontWindow(m, 0.07, 0.15, P.frame)),
      );
    }
    m.group({ at: [0, 0.12 * Math.cos(Math.PI / 8), 0.665] }, () => frontWindow(m, 0.045, 0.07, P.frame));
  });
}

export const HOUSE_KINDS = 5;

export function houseMesh(kind: number, seed: number): MeshBuilder {
  const m = new MeshBuilder();
  const s = mulberry32(seed)();
  if (kind === 0) cottage(m, s, palette.people.blue);
  else if (kind === 1) halfTimbered(m, s);
  else if (kind === 2) church(m, s);
  else if (kind === 3) m.group({ rz: -0.1 }, () => cottage(m, s, palette.people.purple));
  else m.group({ rz: 0.12 }, () => halfTimbered(m, s));
  return m;
}
