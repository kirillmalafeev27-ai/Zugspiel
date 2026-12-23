import { palette } from '../../config/palette';
import { sidesOf, type Piece } from '../../core/pieces';
import {
  MeshBuilder,
  beech,
  brass,
  felt,
  glow,
  mixCss,
  stitchLine,
  woodGrain,
  type V2,
  type V3,
} from '../../shared/woodKit';

/** Размеры доски рельсов в клетках: полуширина, высота, пазы. Колёса паровоза стоят в этих пазах. */
export const RAIL = {
  half: 0.31,
  top: 0.1,
  bevel: 0.024,
  groove: 0.158,
  grooveHalf: 0.05,
  grooveDepth: 0.055,
  lip: 0.01,
} as const;

const { half: W, top: T, bevel: B, groove: G, grooveHalf: GH, grooveDepth: GD, lip: L } = RAIL;

/** Профиль доски поперёк пути: x — от оси, z — высота */
function profile(outerBevel = true): V2[] {
  const arc = (x: number, dir: number): V2[] =>
    [0, 1, 2, 3].map((k) => {
      const a = (k / 3) * (Math.PI / 2);
      return [x + dir * (B - B * Math.cos(a)), T - B + B * Math.sin(a)];
    });
  const left: V2[] = outerBevel ? [[-W, 0], ...arc(-W, 1)] : [[-W, T]];
  const right: V2[] = outerBevel ? [...arc(W, -1).reverse(), [W, 0]] : [[W, T]];
  const groove = (c: number): V2[] => [
    [c - GH - L, T],
    [c - GH, T - L],
    [c - GH + 0.002, T - GD],
    [c + GH - 0.002, T - GD],
    [c + GH, T - L],
    [c + GH + L, T],
  ];
  return [...left, ...groove(-G), ...groove(G), ...right];
}

/** Протянуть профиль вдоль пути. `at(t)` — точка оси и направление «вправо» */
function sweep(m: MeshBuilder, at: (t: number) => { c: V2; side: V2 }, steps: number): void {
  const pts = profile();
  const look = (dark: boolean): void => {
    m.use(
      beech(dark ? palette.track.groove : palette.track.wood, { seed: seedNow, grain: dark ? 0.5 : 0.9 }),
    );
  };
  // торцы чуть заовалены: между кусками виден тонкий шов
  const rows: { t: number; drop: number }[] = [
    { t: 0.004, drop: 0.012 },
    { t: 0.016, drop: 0 },
  ];
  for (let i = 1; i < steps; i++) rows.push({ t: i / steps, drop: 0 });
  rows.push({ t: 0.984, drop: 0 }, { t: 0.996, drop: 0.012 });

  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k]!;
    const b = pts[k + 1]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / l;
    const nz = (b[0] - a[0]) / l;
    // дно и стенки пазов — тёмные
    const deep = Math.min(a[1], b[1]) < T - L - 0.001 && Math.abs((a[0] + b[0]) / 2) < W - B;
    look(deep);
    m.grid(1, rows.length - 1, (i, j) => {
      const p = i === 0 ? a : b;
      const row = rows[j]!;
      const f = at(row.t);
      const z = p[1] > T - B - 0.001 ? p[1] - row.drop : p[1];
      return {
        p: [f.c[0] + f.side[0] * p[0], f.c[1] + f.side[1] * p[0], z],
        n: [f.side[0] * nx, f.side[1] * nx, nz],
      };
    });
  }
  // торцы
  look(false);
  for (const end of [0, 1]) {
    const f = at(end ? 0.996 : 0.004);
    const g = at(end ? 0.97 : 0.03);
    const n: V3 = [f.c[0] - g.c[0], f.c[1] - g.c[1], 0];
    const l = Math.hypot(n[0], n[1]);
    m.grid(pts.length - 1, 1, (i, j) => {
      const p = pts[i]!;
      const z = j === 0 ? 0 : Math.max(0, p[1] - 0.012);
      return { p: [f.c[0] + f.side[0] * p[0], f.c[1] + f.side[1] * p[0], z], n: [n[0] / l, n[1] / l, 0] };
    });
  }
}

let seedNow = 0;

/** Половинка круглого замка у торца: два соседних куска складывают целый кружок */
function lock(m: MeshBuilder, dir: number): void {
  const seg = 12;
  const r = 0.066;
  const out: V2 = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ][dir] as V2;
  const c: V2 = [out[0] * 0.5, out[1] * 0.5];
  const base = Math.atan2(-out[1], -out[0]);
  const pts: V2[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = base - Math.PI / 2 + (i / seg) * Math.PI;
    pts.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]);
  }
  m.use(
    woodGrain(mixCss(palette.track.dark, palette.track.wood, 0.25), { seed: seedNow, axis: 'z', coat: 0.4 }),
  );
  m.group({ at: [0, 0, T - 0.012] }, () => m.extrude({ outer: pts }, 0.018, 0.006));
  m.use(woodGrain(palette.track.groove, { seed: seedNow, grain: 0.3 }));
  m.tube(
    pts.map(([x, y]): V3 => [x, y, T + 0.001]),
    0.006,
    5,
  );
}

/** Кусок рельсов на одну клетку: центр — в начале координат */
export function trackMesh(piece: Piece, seed: number): MeshBuilder {
  const m = new MeshBuilder();
  seedNow = seed;
  if (piece.kind === 'straight') {
    // волокна идут вдоль доски
    const vertical = piece.rot === 0;
    m.group({ rz: vertical ? 0 : Math.PI / 2 }, () =>
      sweep(m, (t) => ({ c: [0, 0.5 - t], side: [1, 0] }), 2),
    );
  } else if (piece.kind === 'curve') {
    // rot 0 соединяет дальнюю и правую стороны: центр дуги — правый дальний угол
    m.group({ rz: (piece.rot * Math.PI) / 2 }, () =>
      sweep(
        m,
        (t) => {
          const a = Math.PI - t * (Math.PI / 2);
          return {
            c: [0.5 + Math.cos(a) * 0.5, -0.5 + Math.sin(a) * 0.5],
            side: [-Math.cos(a), -Math.sin(a)],
          };
        },
        14,
      ),
    );
  } else {
    crossing(m);
  }
  for (const side of sidesOf(piece)) lock(m, side);
  return m;
}

/** Крестовина: доски и пазы пересекаются на одной высоте */
function crossing(m: MeshBuilder): void {
  const plank = (x: number): number => {
    const a = Math.abs(x);
    if (a > W + 1e-6) return 0;
    const d = W - a;
    return d >= B ? T : T - B + Math.sqrt(Math.max(0, B * B - (B - d) * (B - d)));
  };
  const cut = (x: number): number => {
    const d = Math.abs(Math.abs(x) - G);
    if (d >= GH + L) return 1;
    if (d >= GH) return T - (GH + L - d);
    return d >= GH - 0.003 ? T - L - ((GH - d) / 0.003) * (GD - L) : T - GD;
  };
  const marks = new Set<number>([0, 0.496, 0.484]);
  for (let k = 0; k <= 3; k++) marks.add(W - B * (1 - Math.cos((k / 3) * (Math.PI / 2))));
  marks.add(W + 0.002);
  for (const d of [GH + L, GH, GH - 0.003]) {
    marks.add(G - d);
    marks.add(G + d);
  }
  const line = [...marks].flatMap((v) => (v === 0 ? [0] : [v, -v])).sort((a, b) => a - b);
  const heightAt = (x: number, y: number): number => {
    const inV = Math.abs(x) <= W + 1e-6;
    const inH = Math.abs(y) <= W + 1e-6;
    if (!inV && !inH) return 0;
    let z = Math.max(inV ? plank(x) : 0, inH ? plank(y) : 0);
    if (inV) z = Math.min(z, cut(x));
    if (inH) z = Math.min(z, cut(y));
    const end = Math.max(Math.abs(x), Math.abs(y));
    return end > 0.49 ? Math.max(0, z - 0.012) : z;
  };
  for (let i = 0; i < line.length - 1; i++) {
    for (let j = 0; j < line.length - 1; j++) {
      const xs = [line[i]!, line[i + 1]!];
      const ys = [line[j]!, line[j + 1]!];
      const z = [
        heightAt(xs[0]!, ys[0]!),
        heightAt(xs[1]!, ys[0]!),
        heightAt(xs[1]!, ys[1]!),
        heightAt(xs[0]!, ys[1]!),
      ];
      if (z.every((v) => v === 0)) continue;
      const dzx = (z[1]! + z[2]! - z[0]! - z[3]!) / 2 / (xs[1]! - xs[0]!);
      const dzy = (z[2]! + z[3]! - z[0]! - z[1]!) / 2 / (ys[1]! - ys[0]!);
      const l = Math.hypot(dzx, dzy, 1);
      const n: V3 = [-dzx / l, -dzy / l, 1 / l];
      const mid = (z[0]! + z[1]! + z[2]! + z[3]!) / 4;
      const cx = Math.abs((xs[0]! + xs[1]!) / 2);
      const cy = Math.abs((ys[0]! + ys[1]!) / 2);
      const deep =
        mid < T - L - 0.002 && Math.min(cx, cy) < W - B && (cx < W - B || cy < W - B) && mid > 0.03;
      const outer = (cx > W - B && cy > W - B) || Math.max(cx, cy) > 0.483;
      m.use(
        beech(deep && !outer ? palette.track.groove : palette.track.wood, {
          seed: seedNow,
          grain: deep && !outer ? 0.5 : 0.9,
          axis: cx > cy ? 'x' : 'y',
        }),
      );
      m.grid(1, 1, (u, v) => ({
        p: [xs[u]!, ys[v]!, u === 0 ? (v === 0 ? z[0]! : z[3]!) : v === 0 ? z[1]! : z[2]!],
        n,
      }));
    }
  }
  // торцы четырёх концов
  m.use(beech(palette.track.wood, { seed: seedNow, axis: 'y' }));
  for (let q = 0; q < 4; q++) {
    m.group({ rz: (q * Math.PI) / 2 }, () => {
      const pts = profile();
      m.grid(pts.length - 1, 1, (i, j) => {
        const p = pts[i]!;
        return { p: [p[0], 0.496, j === 0 ? 0 : Math.max(0, p[1] - 0.012)], n: [0, 1, 0] };
      });
    });
  }
}

/** Контур куска, отодвинутый от кромки на `out` */
function outline(piece: Piece, out: number): V2[] {
  const w = W + out;
  const e = 0.5 - 0.012;
  if (piece.kind === 'cross') {
    return [
      [-w, -e],
      [w, -e],
      [w, -w],
      [e, -w],
      [e, w],
      [w, w],
      [w, e],
      [-w, e],
      [-w, w],
      [-e, w],
      [-e, -w],
      [-w, -w],
    ];
  }
  if (piece.kind === 'straight') {
    const p: V2[] = [
      [-w, -e],
      [w, -e],
      [w, e],
      [-w, e],
    ];
    return piece.rot === 0 ? p : p.map(([x, y]): V2 => [-y, x]);
  }
  const p: V2[] = [];
  const n = 20;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI - 0.024 - (i / n) * (Math.PI / 2 - 0.048);
    p.push([0.5 + Math.cos(a) * (0.5 + w), -0.5 + Math.sin(a) * (0.5 + w)]);
  }
  for (let i = n; i >= 0; i--) {
    const a = Math.PI - 0.06 - (i / n) * (Math.PI / 2 - 0.12);
    p.push([0.5 + Math.cos(a) * (0.5 - w), -0.5 + Math.sin(a) * (0.5 - w)]);
  }
  const c = Math.cos((piece.rot * Math.PI) / 2);
  const s = Math.sin((piece.rot * Math.PI) / 2);
  return p.map(([x, y]): V2 => [x * c - y * s, x * s + y * c]);
}

/** Призрак: белая прерывистая строчка вокруг будущего куска */
export function ghostMesh(piece: Piece): MeshBuilder {
  const m = new MeshBuilder();
  stitchLine(m, outline(piece, 0.035), glow(palette.ghost), {
    length: 0.115,
    gap: 0.075,
    r: 0.021,
    z: 0.012,
    closed: true,
  });
  return m;
}

/** Строчка подсказки: по оси пути, светлой ниткой */
export function hintMesh(piece: Piece): MeshBuilder {
  const m = new MeshBuilder();
  const path: V2[] = [];
  if (piece.kind === 'curve') {
    const r = piece.rot * (Math.PI / 2);
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI - (i / 16) * (Math.PI / 2);
      const x = 0.5 + Math.cos(a) * 0.5;
      const y = -0.5 + Math.sin(a) * 0.5;
      path.push([x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)]);
    }
  } else
    path.push(
      ...(piece.rot === 0
        ? ([
            [0, -0.5],
            [0, 0.5],
          ] as V2[])
        : ([
            [-0.5, 0],
            [0.5, 0],
          ] as V2[])),
    );
  const thread = felt(mixCss(palette.felt.stitch, palette.people.white, 0.72), { rough: 0.7, grain: 0.3 });
  stitchLine(m, path, thread, { length: 0.15, gap: 0.1, r: 0.027, z: 0.008 });
  return m;
}

/** Рамка-курсор для клавиатуры: четыре латунных уголка */
export function cursorMesh(): MeshBuilder {
  const m = new MeshBuilder();
  m.use(brass(palette.loco.brass, { rough: 0.16 }));
  for (let q = 0; q < 4; q++) {
    m.group({ rz: (q * Math.PI) / 2 }, () => {
      m.tube(
        [
          [-0.455, -0.24, 0.03],
          [-0.455, -0.4, 0.03],
          [-0.44, -0.44, 0.03],
          [-0.4, -0.455, 0.03],
          [-0.24, -0.455, 0.03],
        ],
        0.024,
        8,
      );
    });
  }
  return m;
}
