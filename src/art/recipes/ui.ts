import { palette } from '../../config/palette';
import {
  MeshBuilder,
  brass,
  circle,
  enamel,
  mixCss,
  paint,
  plywood,
  roundRect,
  turned,
  woodGrain,
  type Material,
  type V2,
  type V3,
} from '../../shared/woodKit';
import { glyphs } from '../glyphs';
import { driver } from './loco';
import { carMesh } from './cars';
import { personMesh } from './people';

/**
 * Доски, бруски и таблички интерфейса. Снимаются строго сверху; единица — 64 CSS-пикселя,
 * начало координат — середина элемента, y смотрит вниз экрана.
 */
export const UI_PX = 64;

const F = palette.frame;
const BRASS = brass(palette.loco.brass);
const BIRCH = palette.ui.birch;
const GOLD_LINE = brass(palette.loco.brass, { rough: 0.3 });

const plate = (
  m: MeshBuilder,
  w: number,
  h: number,
  r: number,
  t: number,
  look: Material,
  bevel: number,
  z = 0,
): void => {
  m.group({ at: [0, 0, z] }, () =>
    m.use(look).extrude({ outer: roundRect(w, h, r, 6) }, t, bevel, { segs: 4 }),
  );
};
/** Рамка: прямоугольное кольцо шириной t */
const rim = (
  m: MeshBuilder,
  w: number,
  h: number,
  r: number,
  t: number,
  height: number,
  look: Material,
  bevel: number,
  z = 0,
): void => {
  m.group({ at: [0, 0, z] }, () =>
    m.use(look).extrude(
      {
        outer: roundRect(w, h, r, 6),
        holes: [roundRect(w - t * 2, h - t * 2, Math.max(0.02, r - t * 0.7), 6)],
      },
      height,
      // фаски с двух сторон не должны встретиться: иначе кольцо зарастает
      Math.min(bevel, t * 0.42),
      { segs: 3 },
    ),
  );
};

/** Латунный шуруп со шлицем */
function screw(m: MeshBuilder, x: number, y: number, z: number, r: number, turn: number): void {
  m.group({ at: [x, y, z], rz: turn }, () => {
    m.use(BRASS);
    m.lathe(
      [
        [0, 0],
        [r, 0],
        [r * 0.92, r * 0.34],
        [r * 0.5, r * 0.6],
        [0, r * 0.66],
      ],
      { round: r * 0.16, seg: 22 },
    );
    m.use(enamel(palette.metal.slot, { grain: 0, rough: 0.6, coat: 0 }));
    m.group({ at: [0, 0, r * 0.52] }, () => m.box(r * 1.5, r * 0.22, r * 0.2, r * 0.05, 1));
  });
}

/** Латунный уголок, как у рамки коврика */
function corner(
  m: MeshBuilder,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  a: number,
  t: number,
): void {
  m.group({ at: [x, y, z] }, () => {
    m.use(BRASS);
    const pts: V2[] = [
      [0, 0],
      [a, 0],
      [a, t],
      [t, t],
      [t, a],
      [0, a],
    ];
    const turnedPts = pts.map(([px, py]): V2 => [px * sx, py * sy]);
    m.extrude({ outer: turnedPts }, 0.022, 0.007, { segs: 2 });
    m.use(enamel(palette.metal.slot, { grain: 0, rough: 0.6, coat: 0 }));
    for (const [px, py] of [
      [a * 0.74, t * 0.5],
      [t * 0.5, a * 0.74],
      [t * 0.5, t * 0.5],
    ] as const)
      m.group({ at: [px * sx, py * sy, 0.018] }, () => m.cylinder(0.014, 0.006, 0.002, 12));
  });
}

/** Цветок-роспись: лепестки-мазки */
function flower(
  m: MeshBuilder,
  x: number,
  y: number,
  z: number,
  r: number,
  color: string,
  heart: string,
): void {
  m.group({ at: [x, y, z] }, () => {
    m.use(enamel(color, { grain: 0.2, rough: 0.3 }));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.2;
      m.group({ at: [Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, 0], rz: a }, () =>
        m.ellipsoid(r * 0.42, r * 0.3, 0.006, 14),
      );
    }
    m.use(enamel(heart, { grain: 0 })).ellipsoid(r * 0.26, r * 0.26, 0.012, 14);
  });
}
function leaf(m: MeshBuilder, x: number, y: number, z: number, l: number, turn: number, color: string): void {
  m.group({ at: [x, y, z], rz: turn }, () =>
    m.use(enamel(color, { grain: 0.2, rough: 0.3 })).ellipsoid(l, l * 0.34, 0.005, 14),
  );
}

/** Росчерк из цветка и листьев — им расписаны таблички */
function ornament(m: MeshBuilder, x: number, z: number, size: number, dir: number): void {
  const { blue, purple, brown } = palette.people;
  m.tube(
    Array.from({ length: 9 }, (_, i) => {
      const u = i / 8;
      return [x + dir * size * (0.5 + u * 1.7), Math.sin(u * Math.PI * 1.6) * size * 0.34, z + 0.001];
    }),
    size * 0.045,
    6,
  );
  leaf(m, x + dir * size * 1.05, size * 0.42, z, size * 0.36, dir * 0.7, blue);
  leaf(m, x + dir * size * 1.35, -size * 0.3, z, size * 0.32, -dir * 0.6, blue);
  leaf(m, x + dir * size * 1.95, -size * 0.36, z, size * 0.28, dir * 0.5, purple);
  flower(m, x, 0, z, size * 0.72, purple, palette.cars.cream);
  m.group({ at: [x + dir * size * 2.2, -size * 0.08, z] }, () =>
    m.use(enamel(brown, { grain: 0 })).ellipsoid(size * 0.14, size * 0.14, 0.008, 10),
  );
}

/** Билетик: углы вырезаны внутрь */
function ticket(w: number, h: number, r: number): V2[] {
  const out: V2[] = [];
  const x = w / 2;
  const y = h / 2;
  const arc = (cx: number, cy: number, from: number): void => {
    for (let i = 0; i <= 6; i++) {
      const a = from - (i / 6) * (Math.PI / 2);
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  arc(x, -y, Math.PI);
  arc(x, y, -Math.PI / 2);
  arc(-x, y, 0);
  arc(-x, -y, Math.PI / 2);
  return out;
}

export interface TraySlot {
  x: number;
  y: number;
  size: number;
}
/** Ячейки лотка: крупная для текущего куска и две помельче. Размеры — в долях высоты лотка. */
export function traySlots(w: number, h: number): TraySlot[] {
  const pad = h * 0.13;
  const big = h - pad * 2;
  const small = big * 0.68;
  const gap = (w - pad * 2 - big - small * 2) / 2;
  const x0 = -w / 2 + pad;
  return [
    { x: x0 + big / 2, y: 0, size: big },
    { x: x0 + big + gap + small / 2, y: (big - small) / 2, size: small },
    { x: x0 + big + gap * 2 + small * 1.5, y: (big - small) / 2, size: small },
  ];
}

/** Пятиконечная звезда с выпуклыми гранями */
function starShape(r: number, k = 0.48): V2[] {
  return Array.from({ length: 10 }, (_, i): V2 => {
    const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
    const d = i % 2 ? r * k : r;
    return [Math.cos(a) * d, Math.sin(a) * d];
  });
}
export function starMesh(on: boolean): MeshBuilder {
  const m = new MeshBuilder();
  const look = on ? BRASS : woodGrain(F.dark, { rough: 0.6, coat: 0.2, axis: 'x' });
  m.use(on ? enamel(F.dark, { grain: 0.3 }) : woodGrain(mixCss(F.dark, palette.black, 0.25), { axis: 'x' }));
  m.extrude({ outer: starShape(0.5, 0.52) }, 0.06, 0.02, { segs: 3 });
  m.group({ at: [0, 0, 0.05] }, () => {
    // грани сходятся к середине: звезда огранена, и латунь ловит свет
    const pts = starShape(on ? 0.42 : 0.4, 0.5);
    const top = on ? 0.13 : 0.02;
    m.use(look);
    for (let i = 0; i < 10; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % 10]!;
      const u: [number, number, number] = [a[0], a[1], -top];
      const v: [number, number, number] = [b[0], b[1], -top];
      const n: [number, number, number] = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ];
      const l = Math.hypot(...n) * (n[2] < 0 ? -1 : 1);
      const k: [number, number, number] = [n[0] / l, n[1] / l, n[2] / l];
      m.tri(m.vertex([a[0], a[1], 0], k), m.vertex([b[0], b[1], 0], k), m.vertex([0, 0, top], k));
    }
  });
  return m;
}

export type Skin =
  | 'board'
  | 'sign'
  | 'plaque'
  | 'bar'
  | 'bar:good'
  | 'bar:bad'
  | 'tray'
  | 'pegs'
  | 'clock'
  | 'button:blue'
  | 'button:birch'
  | 'button:purple'
  | 'round'
  | 'round:birch'
  | 'card'
  | 'photo'
  | 'bubble'
  | 'groove'
  | 'chip'
  | 'drawer'
  | 'ticket'
  | 'window'
  | 'meadow';

/** Поля вокруг ярлыка на ящичке: справа — место для ручки */
const DRAWER_LABEL = { left: 0.16, right: 0.56 } as const;
/** Рельсы на заднике: на сколько единиц они выше нижнего края */
export const MEADOW_RAIL = 0.3;

/** Доска нужного размера; w и h — в единицах по 64 CSS-пикселя */
export function skinMesh(skin: Skin, w: number, h: number): MeshBuilder {
  const m = new MeshBuilder();
  const seed = ((w * 7.13 + h * 3.7) % 1) + 0.1;
  switch (skin) {
    case 'board': {
      plate(m, w, h, 0.2, 0.1, plywood(mixCss(F.wood, F.light, 0.2), { axis: 'x', seed, grain: 0.9 }), 0.03);
      rim(m, w, h, 0.2, 0.13, 0.1, woodGrain(F.wood, { axis: 'x', seed: seed + 0.3 }), 0.036, 0.08);
      for (const [i, sx, sy] of [
        [0, -1, -1],
        [1, 1, -1],
        [2, -1, 1],
        [3, 1, 1],
      ] as const)
        screw(m, sx * (w / 2 - 0.075), sy * (h / 2 - 0.075), 0.172, 0.052, i * 0.9 + 0.4);
      break;
    }
    case 'sign': {
      plate(m, w, h, 0.13, 0.12, enamel(palette.station.sign, { axis: 'x', seed, grain: 0.35 }), 0.04);
      rim(m, w - 0.13, h - 0.13, 0.09, 0.028, 0.012, enamel(palette.ivory.rim, { grain: 0.2 }), 0.004, 0.116);
      break;
    }
    case 'plaque': {
      m.use(enamel(palette.ui.plaque, { axis: 'x', seed, grain: 0.4 })).extrude(
        { outer: ticket(w, h, 0.1) },
        0.09,
        0.022,
        { segs: 3 },
      );
      m.group({ at: [0, 0, 0.085] }, () =>
        m
          .use(enamel(palette.people.blue, { grain: 0.2 }))
          .extrude(
            { outer: ticket(w - 0.1, h - 0.1, 0.1), holes: [ticket(w - 0.14, h - 0.14, 0.1)] },
            0.012,
            0.003,
            { segs: 1 },
          ),
      );
      if (w > 3.6) {
        const size = Math.min(0.17, h * 0.3);
        for (const s of [-1, 1]) {
          m.use(enamel(palette.people.brown, { grain: 0 }));
          ornament(m, s * (w / 2 - 0.27), 0.092, size, -s);
        }
      }
      break;
    }
    case 'bar':
    case 'bar:good':
    case 'bar:bad': {
      const look =
        skin === 'bar'
          ? woodGrain(BIRCH, { axis: 'x', seed, grain: 0.9, rough: 0.34 })
          : // крашеная морилкой дощечка: цвет смысла, а волокна и блик — деревянные
            woodGrain(
              skin === 'bar:good'
                ? mixCss(palette.good, palette.ui.goodStain, 0.52)
                : mixCss(palette.bad, palette.ui.badStain, 0.36),
              { axis: 'x', seed, grain: 1.5, rough: 0.3 },
            );
      plate(m, w, h, 0.15, 0.19, look, 0.058);
      break;
    }
    case 'tray': {
      plate(m, w, h, 0.16, 0.05, woodGrain(F.dark, { axis: 'x', seed: 0.2 }), 0.02);
      rim(m, w, h, 0.16, h * 0.085, 0.2, woodGrain(F.wood, { axis: 'x', seed: 0.5 }), 0.034);
      for (const [i, s] of traySlots(w, h).entries()) {
        const look = paint(mixCss(palette.felt.dark, palette.deep.slot, i ? 0.45 : 0.22), {
          rough: 0.95,
          coat: 0,
          grain: 0.4,
        });
        m.group({ at: [s.x, s.y, 0.04] }, () => plate(m, s.size, s.size, 0.07, 0.03, look, 0.012));
      }
      break;
    }
    case 'pegs': {
      plate(m, w, h, 0.14, 0.1, enamel(palette.cars.blue, { axis: 'x', seed }), 0.034);
      rim(m, w - 0.1, h - 0.1, 0.1, 0.024, 0.01, enamel(palette.ivory.rim, { grain: 0.2 }), 0.003, 0.097);
      break;
    }
    case 'clock': {
      const r = Math.min(w, h) / 2;
      m.use(BRASS);
      m.lathe(
        [
          [0, 0],
          [r, 0],
          [r, 0.07],
          [r * 0.9, 0.12],
          [r * 0.82, 0.075],
          [0, 0.075],
        ],
        { round: 0.012, seg: 48 },
      );
      m.group({ at: [0, 0, 0.072] }, () =>
        m.use(enamel(palette.station.clock, { grain: 0, rough: 0.1 })).cylinder(r * 0.82, 0.012, 0.003, 48),
      );
      m.use(enamel(palette.station.sign, { grain: 0 }));
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const big = i % 3 === 0;
        m.group({ at: [Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, 0.084], rz: a }, () =>
          m.box(r * (big ? 0.14 : 0.09), r * (big ? 0.07 : 0.04), 0.004, 0.001, 1),
        );
      }
      break;
    }
    case 'button:blue':
    case 'button:birch':
    case 'button:purple': {
      const look =
        skin === 'button:birch'
          ? woodGrain(BIRCH, { axis: 'x', seed, grain: 0.9, rough: 0.34 })
          : enamel(skin === 'button:blue' ? palette.people.blue : palette.people.purple, {
              axis: 'x',
              seed,
              grain: 0.45,
              rough: 0.13,
            });
      const r = Math.min(h * 0.36, 0.3);
      plate(m, w, h, r, 0.08, woodGrain(F.dark, { axis: 'x', seed: 0.4 }), 0.03);
      plate(m, w - 0.09, h - 0.09, r - 0.03, 0.2, look, 0.075, 0.05);
      if (skin !== 'button:birch')
        rim(
          m,
          w - 0.26,
          h - 0.26,
          r - 0.08,
          0.022,
          0.008,
          enamel(palette.ivory.line, { grain: 0.2 }),
          0.002,
          0.247,
        );
      break;
    }
    case 'round':
    case 'round:birch': {
      const r = Math.min(w, h) / 2;
      turned(
        m,
        [
          [0, 0],
          [r, 0],
          [r, 0.07],
          [r * 0.94, 0.1],
          [0, 0.1],
        ],
        woodGrain(F.dark, { seed: 0.7 }),
        0.02,
        48,
      );
      const look =
        skin === 'round'
          ? enamel(palette.people.blue, { seed, rough: 0.13 })
          : woodGrain(BIRCH, { seed, grain: 0.7 });
      m.group({ at: [0, 0, 0.09] }, () =>
        turned(
          m,
          [
            [0, 0],
            [r * 0.9, 0],
            [r * 0.88, 0.09],
            [r * 0.7, 0.15],
            [r * 0.4, 0.165],
            [0, 0.16],
          ],
          look,
          0.03,
          48,
        ),
      );
      break;
    }
    case 'card': {
      plate(m, w, h, 0.22, 0.1, enamel(palette.ui.card, { axis: 'x', seed, grain: 0.7, rough: 0.3 }), 0.03);
      rim(m, w, h, 0.22, 0.17, 0.19, woodGrain(F.wood, { axis: 'x', seed: seed + 0.2 }), 0.05, 0.02);
      const a = Math.min(0.42, w * 0.2);
      for (const sx of [-1, 1])
        for (const sy of [-1, 1])
          corner(m, (sx * w) / 2 - sx * 0.012, (sy * h) / 2 - sy * 0.012, 0.207, -sx, -sy, a, 0.145);
      break;
    }
    case 'photo': {
      rim(m, w, h, 0.09, 0.12, 0.12, enamel(palette.house.wall, { axis: 'x', seed, grain: 0.4 }), 0.03);
      break;
    }
    case 'bubble': {
      plate(
        m,
        w,
        h,
        0.24,
        0.1,
        enamel(palette.ui.bubble, { axis: 'x', seed, grain: 0.5, rough: 0.28 }),
        0.04,
      );
      rim(
        m,
        w - 0.12,
        h - 0.12,
        0.18,
        0.026,
        0.01,
        enamel(palette.people.blue, { grain: 0.2 }),
        0.003,
        0.097,
      );
      break;
    }
    case 'groove': {
      // полозок регулятора: доска с прорезью
      plate(m, w, h, h * 0.48, 0.08, woodGrain(F.dark, { axis: 'x', seed }), 0.026);
      rim(m, w, h, h * 0.48, h * 0.26, 0.06, woodGrain(F.wood, { axis: 'x', seed: seed + 0.4 }), 0.02, 0.05);
      break;
    }
    case 'drawer': {
      // ящичек комода: рамка, филёнка и латунная ручка справа
      plate(m, w, h, 0.1, 0.06, woodGrain(F.dark, { axis: 'x', seed: 0.4 }), 0.02);
      plate(m, w - 0.06, h - 0.06, 0.08, 0.13, woodGrain(F.light, { axis: 'x', seed, grain: 1 }), 0.03, 0.04);
      // бумажный ярлык в латунной рамке — на нём название
      const label = w - DRAWER_LABEL.left - DRAWER_LABEL.right;
      m.group({ at: [(DRAWER_LABEL.left - DRAWER_LABEL.right) / 2, 0, 0] }, () => {
        plate(
          m,
          label,
          h - 0.24,
          0.03,
          0.012,
          paint(palette.ui.plaque, { axis: 'x', seed, grain: 0.6 }),
          0.003,
          0.166,
        );
        rim(m, label + 0.05, h - 0.19, 0.055, 0.04, 0.03, GOLD_LINE, 0.012, 0.166);
      });
      m.group({ at: [w / 2 - DRAWER_LABEL.right / 2 - 0.03, 0, 0.165] }, () =>
        turned(
          m,
          [
            [0, 0],
            [0.1, 0],
            [0.095, 0.02],
            [0.045, 0.045],
            [0.05, 0.09],
            [0.098, 0.13],
            [0.09, 0.18],
            [0, 0.2],
          ],
          BRASS,
          0.016,
          30,
        ),
      );
      break;
    }
    case 'ticket': {
      // картонный билет: по бокам полукруглые просечки, слева — корешок с перфорацией
      const r = h * 0.17;
      const side = (dir: number): V2[] =>
        Array.from({ length: 13 }, (_, i): V2 => {
          const a = (i / 12 - 0.5) * Math.PI;
          return [dir * (w / 2 - Math.cos(a) * r), dir * Math.sin(a) * r];
        });
      const c = 0.05;
      const outline: V2[] = [
        [w / 2 - c, -h / 2],
        [w / 2, -h / 2 + c],
        ...side(1),
        [w / 2, h / 2 - c],
        [w / 2 - c, h / 2],
        [-w / 2 + c, h / 2],
        [-w / 2, h / 2 - c],
        ...side(-1),
        [-w / 2, -h / 2 + c],
        [-w / 2 + c, -h / 2],
      ];
      m.use(paint(palette.ui.plaque, { axis: 'x', seed, grain: 0.5 })).extrude(
        { outer: outline },
        0.07,
        0.014,
        {
          segs: 2,
        },
      );
      const ink = enamel(palette.people.blue, { grain: 0.3, rough: 0.5, coat: 0.2 });
      const stub = -w / 2 + h * 0.98;
      // печать: цветная полоса корешка и две тонкие линейки
      m.use(ink);
      for (const s of [-1, 1])
        m.group({ at: [(stub + w / 2) / 2 - 0.03, s * (h / 2 - 0.085), 0.068] }, () =>
          m.box(w / 2 - stub - 0.3, 0.022, 0.006, 0.002, 1),
        );
      m.use(enamel(palette.deep.table, { grain: 0, coat: 0, rough: 1 }));
      const holes = Math.max(4, Math.round(h / 0.1));
      for (let i = 0; i < holes; i++)
        m.group({ at: [stub, ((i + 0.5) / holes - 0.5) * (h - 0.06), 0.066] }, () =>
          m.cylinder(0.016, 0.006, 0.001, 10),
        );
      break;
    }
    case 'meadow': {
      // задник игрушечного театра: небо, облака и холмы выпилены из фанеры и стоят слоями
      const { sky, cloud, far, near, grass } = palette.diorama;
      const flat = { rough: 0.62, coat: 0.12, grain: 0.7 };
      plate(m, w, h, 0.02, 0.02, paint(sky, { axis: 'x', seed, ...flat }), 0.004);
      const cloudAt = (x: number, y: number, s: number): void => {
        m.use(paint(cloud, { axis: 'x', seed: seed + x, ...flat }));
        m.group({ at: [x * w, y * h, 0.05], scale: [s, s, 1] }, () => {
          for (const [dx, dy, r] of [
            [-0.4, 0.05, 0.13],
            [-0.16, -0.06, 0.21],
            [0.15, -0.02, 0.17],
            [0.38, 0.06, 0.12],
          ] as const)
            m.group({ at: [dx, dy, 0] }, () => m.cylinder(r, 0.04, 0.01, 36));
          m.group({ at: [0, 0.115, 0] }, () =>
            m.extrude({ outer: roundRect(0.98, 0.13, 0.06, 6) }, 0.04, 0.01),
          );
        });
      };
      cloudAt(-0.36, -0.24, 0.8);
      cloudAt(0.08, -0.3, 1);
      cloudAt(0.4, -0.16, 0.62);
      const hills = (y: number, amp: number, waves: number, turn: number, z: number, color: string): void => {
        const crest = Array.from({ length: 49 }, (_, i): V2 => {
          const u = i / 48;
          const a = u * waves * Math.PI * 2 + turn;
          return [(u - 0.5) * w, y * h + (Math.sin(a) + Math.sin(a * 2.3 + 1) * 0.35) * amp];
        });
        m.use(paint(color, { axis: 'x', seed: seed + z, ...flat }));
        m.group({ at: [0, 0, z] }, () =>
          m.extrude({ outer: [...crest, [w / 2, h / 2], [-w / 2, h / 2]] }, 0.05, 0.014, { segs: 2 }),
        );
      };
      const k = w / 5.4;
      hills(0.08, 0.13, 1.5 * k, 0.6, 0.1, far);
      hills(0.2, 0.08, 1.1 * k, 3.4, 0.17, near);
      // рельсы сбоку: шпалы, брус и насыпь под ними
      const rail = h / 2 - MEADOW_RAIL;
      m.use(paint(grass, { axis: 'x', seed, ...flat }));
      m.group({ at: [0, rail + 0.19, 0.2] }, () => m.box(w, 0.26, 0.05, 0.02, 2));
      m.use(woodGrain(F.dark, { axis: 'y', seed }));
      const ties = Math.round(w / 0.3);
      for (let i = 0; i < ties; i++)
        m.group({ at: [((i + 0.5) / ties - 0.5) * w, rail + 0.1, 0.24] }, () =>
          m.box(0.13, 0.07, 0.03, 0.012, 2),
        );
      m.group({ at: [0, rail + 0.0375, 0] }, () =>
        plate(
          m,
          w,
          0.075,
          0.01,
          0.06,
          woodGrain(palette.track.light, { axis: 'x', seed, grain: 0.8 }),
          0.014,
          0.23,
        ),
      );
      break;
    }
    case 'window': {
      // рама диорамы: состав едет за ней
      rim(m, w, h, 0.16, 0.11, 0.16, woodGrain(F.wood, { axis: 'x', seed: seed + 0.1 }), 0.045);
      rim(m, w - 0.2, h - 0.2, 0.08, 0.024, 0.05, GOLD_LINE, 0.008);
      break;
    }
    case 'chip': {
      plate(m, w, h, h * 0.42, 0.09, enamel(palette.people.white, { axis: 'x', seed, grain: 0.4 }), 0.034);
      break;
    }
  }
  return m;
}

// ─────────────────────────── предметы ───────────────────────────

/** Ящик, куда летят ненужные куски: снимается в три четверти */
export function crateBoxMesh(): MeshBuilder {
  const m = new MeshBuilder();
  const w = 0.96;
  const d = 0.62;
  const h = 0.44;
  const t = 0.05;
  const wood = (seed: number): Material =>
    woodGrain(mixCss(F.light, F.wood, 0.4), { axis: 'x', seed, grain: 1 });
  m.use(woodGrain(F.dark, { axis: 'x' })).box(w - 0.04, d - 0.04, 0.05, 0.01);
  // доски бортов с просветами
  for (let i = 0; i < 3; i++) {
    const z = 0.02 + i * 0.145;
    for (const s of [-1, 1]) {
      m.use(wood(0.1 + i * 0.27 + s * 0.05));
      m.group({ at: [0, (s * (d - t)) / 2, z] }, () => m.box(w, t, 0.125, 0.012));
      m.use(woodGrain(mixCss(F.light, F.wood, 0.55), { axis: 'y', seed: 0.4 + i * 0.2, grain: 1 }));
      m.group({ at: [(s * (w - t)) / 2, 0, z] }, () => m.box(t, d - t * 1.6, 0.125, 0.012));
    }
  }
  m.use(woodGrain(F.wood, { axis: 'z', seed: 0.9 }));
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      m.group({ at: [sx * (w / 2 - 0.05), sy * (d / 2 - 0.02), 0] }, () =>
        m.box(0.1, 0.05, h + 0.015, 0.012),
      );
  m.use(BRASS);
  for (const sx of [-1, 1])
    for (let i = 0; i < 3; i++)
      m.group({ at: [sx * (w / 2 - 0.05), d / 2 + 0.006, 0.08 + i * 0.145] }, () =>
        m.ellipsoid(0.014, 0.008, 0.014, 10),
      );
  // внутри — стружка
  m.use(woodGrain(palette.plain.shavings, { grain: 0.6 }));
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4;
    m.group(
      {
        at: [Math.cos(a) * 0.32 * Math.sqrt(i / 16), Math.sin(a) * 0.17 * Math.sqrt(i / 16), 0.14],
        rz: a,
        rx: 0.5 + (i % 3) * 0.6,
      },
      () => m.torus(0.05, 0.011, 14, 5),
    );
  }
  return m;
}

/** Кубик уровня: номер сверху, спереди — место для звёзд */
export function levelCubeMesh(label: string, color: string, stars: number, open: boolean): MeshBuilder {
  const m = new MeshBuilder();
  const s = 0.94;
  const body = open
    ? enamel(color, { rough: 0.15, seed: label.charCodeAt(0) / 57 })
    : woodGrain(mixCss(F.dark, F.wood, 0.35), { axis: 'x', grain: 1 });
  m.use(body).box(s, s, s * 0.8, 0.07, 4);
  const top = s * 0.8;
  m.use(
    open ? paint(BIRCH, { grain: 0.5 }) : woodGrain(mixCss(F.wood, F.dark, 0.3), { axis: 'x', grain: 0.8 }),
  );
  m.group({ at: [0, 0, top - 0.02] }, () => m.box(s * 0.74, s * 0.74, 0.034, 0.05, 3));
  m.use(
    open ? enamel(color, { rough: 0.15 }) : woodGrain(mixCss(F.dark, palette.black, 0.15), { axis: 'x' }),
  );
  if (label === '∞') {
    // бесконечный путь — гладкая петля, как рельсы из кольца поворотов
    const loop = Array.from({ length: 65 }, (_, i): V3 => {
      const a = (i / 64) * Math.PI * 2 + Math.PI / 2;
      const d = 1 + Math.sin(a) ** 2;
      return [(Math.cos(a) * 0.27) / d, (Math.sin(a) * Math.cos(a) * 0.36) / d, top + 0.025];
    });
    m.tube(loop, 0.05, 12, 0.8);
  } else {
    const { list, width } = glyphs(label);
    const k = Math.min(0.46, (s * 0.56) / width);
    for (const g of list)
      m.group({ at: [g.x * k, 0, top + 0.01], scale: [k, k, 1] }, () => {
        for (const shape of g.shapes) m.extrude(shape, 0.05, 0.03, { segs: 3 });
      });
  }
  // звёзды на передней грани
  for (let i = 0; i < 3; i++) {
    const on = i < stars;
    m.group({ at: [(i - 1) * 0.27, s / 2 - 0.004, top * 0.48], rx: -Math.PI / 2, scale: 0.27 }, () => {
      m.use(
        on
          ? BRASS
          : open
            ? enamel(mixCss(color, palette.deep.carved, 0.45), { grain: 0.2, coat: 0.3, rough: 0.5 })
            : woodGrain(mixCss(F.dark, palette.black, 0.35)),
      );
      m.extrude({ outer: starShape(0.46, 0.5) }, on ? 0.12 : 0.05, on ? 0.05 : 0.02, { segs: 3 });
    });
  }
  return m;
}

/** Навесной замочек для закрытых уровней */
export function lockMesh(): MeshBuilder {
  const m = new MeshBuilder();
  m.use(BRASS);
  m.box(0.36, 0.14, 0.28, 0.04, 3);
  m.tube(
    Array.from({ length: 13 }, (_, i) => {
      const a = Math.PI - (i / 12) * Math.PI;
      return [Math.cos(a) * 0.105, 0, 0.3 + Math.sin(a) * 0.13];
    }),
    0.028,
    12,
  );
  m.use(enamel(palette.lacquer.keyhole, { grain: 0, coat: 0.2 }));
  m.group({ at: [0, 0.071, 0.15], rx: -Math.PI / 2 }, () => m.cylinder(0.036, 0.006, 0.002, 18));
  m.group({ at: [0, 0.072, 0.105] }, () => m.box(0.026, 0.008, 0.06, 0.003, 1));
  return m;
}

/** Машинист по пояс — рассказчик подсказок. Лицом к зрителю. */
export function driverPortraitMesh(): MeshBuilder {
  const m = new MeshBuilder();
  m.group({ rz: Math.PI / 2 }, () => driver(m));
  return m;
}

/** Вагон для итогов: `seated` пассажиров уже выглянули */
export const carPictureMesh = (index: 0 | 1, seated: number): MeshBuilder => carMesh(index, seated);
export const personPictureMesh = (index: number): MeshBuilder => personMesh(index, 'wave');

/** Плоский кружок — ручка регулятора */
export function knobMesh(): MeshBuilder {
  const m = new MeshBuilder();
  turned(
    m,
    [
      [0, 0],
      [0.2, 0],
      [0.2, 0.05],
      [0.17, 0.1],
      [0.08, 0.12],
      [0, 0.12],
    ],
    enamel(palette.people.blue, { rough: 0.14 }),
    0.024,
    32,
  );
  m.group({ at: [0, 0, 0.116] }, () => m.use(BRASS).ellipsoid(0.045, 0.045, 0.02, 18));
  void circle;
  return m;
}
