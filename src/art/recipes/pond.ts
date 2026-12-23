import { palette } from '../../config/palette';
import {
  MeshBuilder,
  chaikin,
  enamel,
  felt,
  inset,
  mixCss,
  mulberry32,
  stitchLine,
  turned,
  varnish,
  type Rng,
  type V2,
} from '../../shared/woodKit';

/** Смещения клеток пруда относительно первой */
export type PondShape = readonly V2[];

/** Обвести группу клеток одним контуром (клетка — единичный квадрат вокруг своей точки) */
export function outlineOf(cells: PondShape, margin: number): V2[] {
  const has = (x: number, y: number): boolean => cells.some((c) => c[0] === x && c[1] === y);
  const next = new Map<string, V2>();
  const key = (p: V2): string => `${p[0]},${p[1]}`;
  for (const [x, y] of cells) {
    const a: V2 = [x - 0.5, y - 0.5];
    const b: V2 = [x + 0.5, y - 0.5];
    const c: V2 = [x + 0.5, y + 0.5];
    const d: V2 = [x - 0.5, y + 0.5];
    if (!has(x, y - 1)) next.set(key(a), b);
    if (!has(x + 1, y)) next.set(key(b), c);
    if (!has(x, y + 1)) next.set(key(c), d);
    if (!has(x - 1, y)) next.set(key(d), a);
  }
  const start = next.keys().next().value!;
  const out: V2[] = [];
  let k: string = start;
  do {
    const p = next.get(k)!;
    out.push(p);
    k = key(p);
  } while (k !== start);
  // углы ступенькой: сдвиг внутрь по обеим соседним сторонам
  const n = out.length;
  return out.map((p, i) => {
    const a = out[(i - 1 + n) % n]!;
    const b = out[(i + 1) % n]!;
    const d1: V2 = [Math.sign(p[0] - a[0]), Math.sign(p[1] - a[1])];
    const d2: V2 = [Math.sign(b[0] - p[0]), Math.sign(b[1] - p[1])];
    // внутренняя нормаль обхода по часовой (y вниз): (−dy, dx)
    const n1: V2 = [-d1[1], d1[0]];
    const n2: V2 = [-d2[1], d2[0]];
    const same = n1[0] === n2[0] && n1[1] === n2[1];
    return [p[0] + (n1[0] + (same ? 0 : n2[0])) * margin, p[1] + (n1[1] + (same ? 0 : n2[1])) * margin];
  });
}

/** Берег: контур клеток, разбитый на точки, слегка неровный и сглаженный */
function shore(rng: Rng, cells: PondShape, margin: number): V2[] {
  const box = outlineOf(cells, margin);
  const pts: V2[] = [];
  box.forEach((a, i) => {
    const b = box[(i + 1) % box.length]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(2, Math.round(l / 0.3));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const w = 0.05;
      pts.push([a[0] + (b[0] - a[0]) * t + (rng() - 0.5) * w, a[1] + (b[1] - a[1]) * t + (rng() - 0.5) * w]);
    }
  });
  return chaikin(pts, 3);
}

/** Пруд: синий фетр под лаком, пришитый к коврику светлой строчкой, камыши у берега */
export function pondMesh(cells: PondShape, seed: number): MeshBuilder {
  const rng = mulberry32(seed);
  const m = new MeshBuilder();
  const P = palette.pond;
  const bank = shore(rng, cells, 0.075);
  m.use(felt(P.rim, { seed: rng() })).extrude({ outer: bank }, 0.028, 0.012);
  const water = inset(bank, 0.085);
  m.use(varnish(P.felt, { seed: rng() }));
  m.group({ at: [0, 0, 0.012] }, () => m.extrude({ outer: water }, 0.026, 0.012));
  stitchLine(m, inset(bank, 0.042), felt(P.varnish, { rough: 0.8 }), {
    length: 0.075,
    gap: 0.05,
    r: 0.0095,
    z: 0.028,
    closed: true,
  });

  // камыши: два-три кустика у берега
  const n = bank.length;
  const clumps = 2;
  for (let c = 0; c < clumps; c++) {
    const at = bank[Math.floor(((c + 0.2 + rng() * 0.5) / clumps) * n) % n]!;
    const mid = inset(bank, 0.12)[Math.floor(((c + 0.2 + rng() * 0.5) / clumps) * n) % n]!;
    const px = at[0] * 0.55 + mid[0] * 0.45;
    const py = at[1] * 0.55 + mid[1] * 0.45;
    for (let i = 0; i < 4; i++) {
      const a = rng() * 6.28;
      const x = px + Math.cos(a) * 0.045;
      const y = py + Math.sin(a) * 0.035;
      const h = 0.2 + rng() * 0.15;
      m.group({ at: [x, y, 0.02], rx: (rng() - 0.5) * 0.3, ry: (rng() - 0.5) * 0.34 }, () => {
        m.use(enamel(mixCss(palette.tree.crown, palette.tree.curl, rng()), { grain: 0.4 }));
        m.cylinder(0.0085, h, 0.003, 8);
        if (i < 3) {
          m.group({ at: [0, 0, h - 0.015] }, () =>
            turned(
              m,
              [
                [0, 0],
                [0.02, 0],
                [0.022, 0.05],
                [0.014, 0.072],
                [0, 0.075],
              ],
              enamel(palette.people.brown, { grain: 0.8, rough: 0.4 }),
              0.01,
              12,
            ),
          );
        }
      });
    }
  }
  return m;
}

/** Деревянная уточка: клюв не оранжевый — этот цвет занят шарфом героя */
export function duckMesh(left = false): MeshBuilder {
  const m = new MeshBuilder();
  m.group({ rz: left ? Math.PI - 0.25 : 0.25 }, () => duck(m));
  return m;
}

function duck(m: MeshBuilder): void {
  const W = palette.people;
  const body = enamel(W.white, { rough: 0.12, grain: 0.3, axis: 'x' });
  m.use(body);
  m.group({ at: [0, 0, 0.075] }, () => m.ellipsoid(0.15, 0.094, 0.082, 26));
  m.group({ at: [-0.14, 0, 0.115], ry: 0.55 }, () => m.ellipsoid(0.055, 0.045, 0.03, 16));
  m.use(enamel(W.brown, { rough: 0.16, axis: 'x' }));
  for (const s of [-1, 1])
    m.group({ at: [-0.025, s * 0.066, 0.09], ry: 0.12, rz: s * 0.08 }, () =>
      m.ellipsoid(0.098, 0.036, 0.046, 18),
    );
  m.use(enamel(W.white, { grain: 0 }));
  m.group({ at: [0.088, 0, 0.14], ry: 0.35 }, () => m.cylinder(0.04, 0.03, 0.01, 20));
  m.use(enamel(W.blue, { rough: 0.1 }));
  m.group({ at: [0.107, 0, 0.205] }, () => m.ellipsoid(0.062, 0.056, 0.06, 22));
  m.use(enamel(mixCss(W.brown, W.white, 0.35), { rough: 0.2, grain: 0 }));
  m.group({ at: [0.17, 0, 0.196] }, () => m.ellipsoid(0.034, 0.027, 0.012, 14));
  m.use(enamel(palette.face.eye, { rough: 0.05, grain: 0 }));
  for (const s of [-1, 1])
    m.group({ at: [0.137, s * 0.043, 0.222] }, () => m.ellipsoid(0.0095, 0.0085, 0.011, 10));
}
