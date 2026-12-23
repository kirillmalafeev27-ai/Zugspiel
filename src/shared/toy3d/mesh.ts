import earcut from 'earcut';
import {
  IDENTITY,
  add,
  applyPoint,
  compose,
  cross,
  dot,
  len,
  mul,
  norm,
  poseMat,
  rgb,
  sub,
  type Mat,
  type Pose,
  type V2,
  type V3,
} from './vec';

/** Материалы деревянного кита — номера совпадают с ветками шейдера (glsl.ts) */
export const KIND = {
  /** дерево без краски: годовые кольца и волокна */
  wood: 0,
  /** эмаль: краска под лаком */
  paint: 1,
  brass: 2,
  felt: 3,
  cotton: 4,
  /** лаковая гладь пруда */
  lacquer: 5,
  /** светится само (огонь семафора) */
  glow: 6,
  /** бук рельсов: светлое дерево с тёмными чёрточками */
  beech: 7,
  /** фанера: на торцах видны слои */
  plywood: 8,
} as const;
export type Kind = (typeof KIND)[keyof typeof KIND];

export interface Material {
  kind: Kind;
  color: string;
  /** шероховатость 0..1 */
  rough: number;
  /** сила лака 0..1 */
  coat: number;
  /** заметность рисунка дерева или кисти 0..1 */
  grain: number;
  seed: number;
  /** вдоль какой локальной оси идут волокна */
  axis: 'x' | 'y' | 'z';
}

/** Вершины сцены: позиция, координата текстуры, нормаль, цвет, материал, номер подвижной части */
export interface MeshData {
  vertices: ArrayBuffer;
  indices: Uint32Array;
  vertexCount: number;
  min: V3;
  max: V3;
}
export const STRIDE = 44;

export interface Shape {
  outer: V2[];
  holes?: V2[][];
}

const signedArea = (p: readonly V2[]): number => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length]!;
    a += p[i]![0] * q[1] - q[0] * p[i]![1];
  }
  return a / 2;
};

/** Скруглить углы профиля дугами радиуса r — это и есть фаска точёной детали */
export function roundProfile(points: readonly V2[], r: number, segs = 3): V2[] {
  if (r <= 0) return points.map((p) => [...p]);
  const out: V2[] = [];
  points.forEach((p, i) => {
    const a = points[i - 1];
    const b = points[i + 1];
    if (!a || !b) {
      out.push([...p]);
      return;
    }
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]);
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    if (la < 1e-6 || lb < 1e-6) return;
    const ua: V2 = [(a[0] - p[0]) / la, (a[1] - p[1]) / la];
    const ub: V2 = [(b[0] - p[0]) / lb, (b[1] - p[1]) / lb];
    const cos = ua[0] * ub[0] + ua[1] * ub[1];
    if (cos < -0.985) {
      out.push([...p]);
      return;
    }
    const half = Math.acos(Math.max(-1, Math.min(1, cos))) / 2;
    const cut = Math.min(r / Math.tan(half), la * 0.48, lb * 0.48);
    const s: V2 = [p[0] + ua[0] * cut, p[1] + ua[1] * cut];
    const e: V2 = [p[0] + ub[0] * cut, p[1] + ub[1] * cut];
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      const u = 1 - t;
      // квадратичная дуга через угол — на малых радиусах неотличима от окружности
      out.push([
        u * u * s[0] + 2 * u * t * p[0] + t * t * e[0],
        u * u * s[1] + 2 * u * t * p[1] + t * t * e[1],
      ]);
    }
  });
  return out;
}

/** Сколько граней взять вместо seg при текущей подробности */
const facets = (seg: number, least = 8): number =>
  Math.max(Math.min(seg, least), Math.round(seg * MeshBuilder.detail));

export class MeshBuilder {
  /**
   * Подробность круглых деталей: мелкой фигурке на телефоне хватает половины граней,
   * а сборка сеток идёт заметно быстрее.
   */
  static detail = 1;
  private readonly pos: number[] = [];
  private readonly loc: number[] = [];
  private readonly nrm: number[] = [];
  private readonly col: number[] = [];
  private readonly mat: number[] = [];
  private readonly part: number[] = [];
  private readonly idx: number[] = [];
  private m: Mat = IDENTITY;
  private material: Material = {
    kind: KIND.paint,
    color: '#ffffff',
    rough: 0.3,
    coat: 1,
    grain: 0,
    seed: 0,
    axis: 'z',
  };
  private rgbNow: V3 = [1, 1, 1];
  /** номер подвижной части для живого рендера */
  bone = 0;

  get vertexCount(): number {
    return this.pos.length / 3;
  }
  get triangleCount(): number {
    return this.idx.length / 3;
  }

  use(material: Material): this {
    this.material = material;
    this.rgbNow = rgb(material.color);
    return this;
  }

  /** Строить внутри `fn` в сдвинутой и повёрнутой системе координат */
  group(pose: Pose, fn: () => void): this {
    const saved = this.m;
    this.m = compose(saved, poseMat(pose));
    fn();
    this.m = saved;
    return this;
  }

  /** Строить часть, которая потом двигается отдельно */
  withBone(bone: number, fn: () => void): this {
    const saved = this.bone;
    this.bone = bone;
    fn();
    this.bone = saved;
    return this;
  }

  vertex(p: V3, n: V3, tex: V3 = p, color: V3 = this.rgbNow): number {
    const m = this.m;
    const w = applyPoint(m, p);
    this.pos.push(w[0], w[1], w[2]);
    const { axis } = this.material;
    if (axis === 'x') this.loc.push(tex[1], tex[2], tex[0]);
    else if (axis === 'y') this.loc.push(tex[2], tex[0], tex[1]);
    else this.loc.push(tex[0], tex[1], tex[2]);
    // повороты с умеренным масштабом: нормали хватает переноса той же матрицей
    const wn = norm([
      m[0]! * n[0] + m[3]! * n[1] + m[6]! * n[2],
      m[1]! * n[0] + m[4]! * n[1] + m[7]! * n[2],
      m[2]! * n[0] + m[5]! * n[1] + m[8]! * n[2],
    ]);
    this.nrm.push(wn[0], wn[1], wn[2]);
    this.col.push(color[0], color[1], color[2], this.material.grain);
    this.mat.push(this.material.kind / 16, this.material.rough, this.material.coat, this.material.seed);
    this.part.push(this.bone);
    return this.vertexCount - 1;
  }

  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.idx.push(a, b, c, a, c, d);
  }

  /**
   * Точёная деталь: профиль [радиус, высота] снизу вверх крутится вокруг оси z.
   * `round` — радиус скругления кромок.
   */
  lathe(profile: readonly V2[], { round = 0.012, seg = 28, crease = 0.72, arcs = 3 } = {}): this {
    seg = facets(seg);
    const pts = roundProfile(profile, round, MeshBuilder.detail < 0.8 ? Math.min(arcs, 2) : arcs);
    const n = pts.length;
    const normals: V2[] = [];
    for (let i = 0; i < n - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      normals.push([(b[1] - a[1]) / l, -(b[0] - a[0]) / l]);
    }
    const ring = (p: V2, nn: V2): number => {
      const base = this.vertexCount;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        this.vertex([p[0] * c, p[0] * s, p[1]], [nn[0] * c, nn[0] * s, nn[1]]);
      }
      return base;
    };
    let prev = -1;
    for (let i = 0; i < n - 1; i++) {
      const here = normals[i]!;
      const before = normals[i - 1];
      const after = normals[i + 1];
      const smoothIn = before && before[0] * here[0] + before[1] * here[1] > crease;
      const smoothOut = after && after[0] * here[0] + after[1] * here[1] > crease;
      const avg = (a: V2, b: V2): V2 => {
        const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
        return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
      };
      const bottom = smoothIn && prev >= 0 ? prev : ring(pts[i]!, here);
      const top = ring(pts[i + 1]!, smoothOut ? avg(here, after) : here);
      for (let k = 0; k < seg; k++) this.quad(bottom + k, bottom + k + 1, top + k + 1, top + k);
      prev = top;
    }
    return this;
  }

  /** Цилиндр вдоль z с фаской, основание на z = 0 */
  cylinder(r: number, h: number, round = 0.012, seg = 28): this {
    return this.lathe(
      [
        [0, 0],
        [r, 0],
        [r, h],
        [0, h],
      ],
      { round, seg },
    );
  }

  /** Эллипсоид с центром в начале координат */
  ellipsoid(rx: number, ry = rx, rz = rx, seg = 20): this {
    seg = facets(seg);
    const rows = Math.max(5, Math.round(seg * 0.6));
    const base = this.vertexCount;
    for (let i = 0; i <= rows; i++) {
      const v = (i / rows) * Math.PI;
      for (let k = 0; k <= seg; k++) {
        const u = (k / seg) * Math.PI * 2;
        const n: V3 = [Math.sin(v) * Math.cos(u), Math.sin(v) * Math.sin(u), -Math.cos(v)];
        this.vertex([n[0] * rx, n[1] * ry, n[2] * rz], norm([n[0] / rx, n[1] / ry, n[2] / rz]));
      }
    }
    const w = seg + 1;
    for (let i = 0; i < rows; i++)
      for (let k = 0; k < seg; k++) {
        const a = base + i * w + k;
        this.quad(a, a + 1, a + w + 1, a + w);
      }
    return this;
  }

  /** Брусок со скруглёнными рёбрами: центр по x и y, основание на z = 0 */
  box(w: number, d: number, h: number, r = 0.02, segs = 2): this {
    const half: V3 = [w / 2, d / 2, h / 2];
    const rr = Math.min(r, half[0] * 0.98, half[1] * 0.98, half[2] * 0.98);
    const inner: V3 = [half[0] - rr, half[1] - rr, half[2] - rr];
    // линии сетки грани: на фаске — по углам, посередине — плоскость
    const ticks: V2[] = [];
    for (let k = segs; k >= 0; k--) ticks.push([-1, Math.tan((k / segs) * (Math.PI / 4))]);
    for (let k = 0; k <= segs; k++) ticks.push([1, Math.tan((k / segs) * (Math.PI / 4))]);
    const faces: [number, number, number, number][] = [
      [0, 1, 2, 1],
      [1, 0, 2, -1],
      [1, 2, 0, 1],
      [2, 1, 0, -1],
      [2, 0, 1, 1],
      [0, 2, 1, -1],
    ];
    const n = ticks.length;
    for (const [u, v, k, sign] of faces) {
      const base = this.vertexCount;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const tu = ticks[i]!;
          const tv = ticks[j]!;
          const c: V3 = [0, 0, 0];
          const nn: V3 = [0, 0, 0];
          c[u] = tu[0] * inner[u]!;
          c[v] = tv[0] * inner[v]!;
          c[k] = sign * inner[k]!;
          nn[u] = tu[0] * tu[1];
          nn[v] = tv[0] * tv[1];
          nn[k] = sign;
          const q = norm(nn);
          const p = add(c, mul(q, rr));
          this.vertex([p[0], p[1], p[2] + half[2]], q);
        }
      }
      for (let j = 0; j < n - 1; j++)
        for (let i = 0; i < n - 1; i++) {
          const a = base + j * n + i;
          this.quad(a, a + 1, a + n + 1, a + n);
        }
    }
    return this;
  }

  /** Трубка по точкам с круглыми концами */
  tube(points: readonly V3[], radius: number | ((t: number) => number), seg = 10, flat = 1): this {
    seg = facets(seg, 5);
    const n = points.length;
    const r = typeof radius === 'number' ? () => radius : radius;
    const tangents = points.map((_, i) =>
      norm(sub(points[Math.min(n - 1, i + 1)]!, points[Math.max(0, i - 1)]!)),
    );
    let side =
      Math.abs(tangents[0]![2]) < 0.9 ? cross(tangents[0]!, [0, 0, 1]) : cross(tangents[0]!, [0, 1, 0]);
    side = norm(side);
    const w = seg + 1;
    const base = this.vertexCount;
    let rows = 0;
    const ring = (c: V3, t: V3, rad: number, lift: number, along: number): void => {
      side = norm(sub(side, mul(t, dot(side, t))));
      const up = cross(side, t);
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2;
        const dir = add(mul(side, Math.cos(a)), mul(up, Math.sin(a) * flat));
        const nn = norm(add(mul(dir, Math.cos(lift)), mul(t, Math.sin(lift))));
        this.vertex(add(c, mul(dir, rad)), nn, [Math.cos(a) * rad, Math.sin(a) * rad, along]);
      }
      rows++;
    };
    let along = 0;
    const cap = 3;
    for (let k = 0; k < cap; k++) {
      const a = (1 - k / cap) * (Math.PI / 2);
      const rad = r(0);
      ring(add(points[0]!, mul(tangents[0]!, -Math.sin(a) * rad)), tangents[0]!, Math.cos(a) * rad, -a, 0);
    }
    for (let i = 0; i < n; i++) {
      if (i > 0) along += len(sub(points[i]!, points[i - 1]!));
      ring(points[i]!, tangents[i]!, r(i / (n - 1)), 0, along);
    }
    for (let k = 1; k <= cap; k++) {
      const a = (k / cap) * (Math.PI / 2);
      const rad = r(1);
      const t = tangents[n - 1]!;
      ring(add(points[n - 1]!, mul(t, Math.sin(a) * rad)), t, Math.cos(a) * rad, a, along);
    }
    for (let i = 0; i < rows - 1; i++)
      for (let k = 0; k < seg; k++) {
        const a = base + i * w + k;
        this.quad(a, a + w, a + w + 1, a + 1);
      }
    return this;
  }

  /** Кольцо вокруг оси z */
  torus(R: number, r: number, seg = 28, sides = 10): this {
    seg = facets(seg);
    sides = facets(sides, 5);
    const base = this.vertexCount;
    for (let i = 0; i <= seg; i++) {
      const u = (i / seg) * Math.PI * 2;
      for (let k = 0; k <= sides; k++) {
        const v = (k / sides) * Math.PI * 2;
        const n: V3 = [Math.cos(u) * Math.cos(v), Math.sin(u) * Math.cos(v), Math.sin(v)];
        this.vertex(
          [Math.cos(u) * (R + r * Math.cos(v)), Math.sin(u) * (R + r * Math.cos(v)), r * Math.sin(v)],
          n,
        );
      }
    }
    const w = sides + 1;
    for (let i = 0; i < seg; i++)
      for (let k = 0; k < sides; k++) {
        const a = base + i * w + k;
        this.quad(a, a + w, a + w + 1, a + 1);
      }
    return this;
  }

  /**
   * Плоская фигура, выпиленная из доски толщиной h: лежит в плоскости xy, кромка скруглена.
   * Углы острее ~40° остаются гранями, остальные — гладкие.
   */
  extrude(shape: Shape, h: number, bevel = 0.015, { segs = 3, bottom = false } = {}): this {
    const loops: V2[][] = [];
    const outer = signedArea(shape.outer) < 0 ? [...shape.outer].reverse() : shape.outer;
    loops.push(outer);
    for (const hole of shape.holes ?? []) loops.push(signedArea(hole) > 0 ? [...hole].reverse() : hole);

    const flat: number[] = [];
    const holeStarts: number[] = [];
    const topPts: V2[] = [];

    loops.forEach((loop, li) => {
      if (li > 0) holeStarts.push(flat.length / 2);
      const n = loop.length;
      const edgeN: V2[] = loop.map((p, i) => {
        const q = loop[(i + 1) % n]!;
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
      });
      const miter: V2[] = loop.map((_, i) => {
        const a = edgeN[(i - 1 + n) % n]!;
        const b = edgeN[i]!;
        const s: V2 = [a[0] + b[0], a[1] + b[1]];
        const l2 = s[0] * s[0] + s[1] * s[1];
        const k = l2 > 0.12 ? 2 / l2 : 2 / 0.12;
        return [s[0] * k, s[1] * k];
      });
      const at = (i: number, inset: number): V2 => [
        loop[i]![0] - miter[i]![0] * inset,
        loop[i]![1] - miter[i]![1] * inset,
      ];
      // ступени стенки: низ, верх стенки, дуга фаски
      const rows: { inset: number; z: number; tilt: number }[] = [{ inset: 0, z: 0, tilt: 0 }];
      for (let k = 0; k <= segs; k++) {
        const a = (k / segs) * (Math.PI / 2);
        rows.push({ inset: bevel * (1 - Math.cos(a)), z: h - bevel + bevel * Math.sin(a), tilt: a });
      }
      let along = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const e = edgeN[i]!;
        const sharp = (x: V2, y: V2): boolean => x[0] * y[0] + x[1] * y[1] < 0.77;
        const prevE = edgeN[(i - 1 + n) % n]!;
        const nextE = edgeN[j]!;
        const avg = (a: V2, b: V2): V2 => {
          const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
          return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
        };
        const n0 = sharp(prevE, e) ? e : avg(prevE, e);
        const n1 = sharp(nextE, e) ? e : avg(nextE, e);
        const l = Math.hypot(loop[j]![0] - loop[i]![0], loop[j]![1] - loop[i]![1]);
        const base = this.vertexCount;
        for (const row of rows) {
          const c = Math.cos(row.tilt);
          const s = Math.sin(row.tilt);
          const a = at(i, row.inset);
          const b = at(j, row.inset);
          this.vertex([a[0], a[1], row.z], [n0[0] * c, n0[1] * c, s], [a[0], a[1], row.z]);
          this.vertex([b[0], b[1], row.z], [n1[0] * c, n1[1] * c, s], [b[0], b[1], row.z]);
        }
        for (let k = 0; k < rows.length - 1; k++) {
          const a = base + k * 2;
          this.quad(a, a + 1, a + 3, a + 2);
        }
        along += l;
      }
      void along;
      for (let i = 0; i < n; i++) {
        const p = at(i, bevel);
        topPts.push(p);
        flat.push(p[0], p[1]);
      }
    });

    const tris = earcut(flat, holeStarts);
    const cover = (z: number, nz: number): void => {
      const base = this.vertexCount;
      for (const p of topPts) this.vertex([p[0], p[1], z], [0, 0, nz]);
      for (let i = 0; i < tris.length; i += 3)
        this.tri(base + tris[i]!, base + tris[i + 1]!, base + tris[i + 2]!);
    };
    cover(h, 1);
    if (bottom) cover(0, -1);
    return this;
  }

  /** Лента (стружка): точки оси и направление «поперёк» в каждой; цвет может меняться вдоль */
  ribbon(points: readonly { p: V3; side: V3; w: number; color?: V3 }[]): this {
    const base = this.vertexCount;
    points.forEach((q, i) => {
      const a = points[Math.max(0, i - 1)]!.p;
      const b = points[Math.min(points.length - 1, i + 1)]!.p;
      const t = norm(sub(b, a));
      const n = norm(cross(q.side, t));
      const c = q.color ?? this.rgbNow;
      // лёгкий жёлоб: края чуть отогнуты, и лента ловит свет
      const bend = mul(n, q.w * 0.12);
      const s = mul(q.side, q.w / 2);
      this.vertex(sub(sub(q.p, s), bend), norm(sub(n, mul(q.side, 0.35))), [-q.w / 2, 0, i * 0.05], c);
      this.vertex(add(q.p, bend), n, [0, 0, i * 0.05], c);
      this.vertex(sub(add(q.p, s), bend), norm(add(n, mul(q.side, 0.35))), [q.w / 2, 0, i * 0.05], c);
    });
    for (let i = 0; i < points.length - 1; i++) {
      const a = base + i * 3;
      this.quad(a, a + 1, a + 4, a + 3);
      this.quad(a + 1, a + 2, a + 5, a + 4);
    }
    return this;
  }

  /** Произвольная сетка (nu+1)×(nv+1) точек с нормалями */
  grid(nu: number, nv: number, f: (i: number, j: number) => { p: V3; n: V3; tex?: V3; color?: V3 }): this {
    const base = this.vertexCount;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const v = f(i, j);
        this.vertex(v.p, v.n, v.tex ?? v.p, v.color ?? this.rgbNow);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i;
        this.quad(a, a + 1, a + nu + 2, a + nu + 1);
      }
    return this;
  }

  build(): MeshData {
    const n = this.vertexCount;
    const vertices = new ArrayBuffer(n * STRIDE);
    const f32 = new Float32Array(vertices);
    const i16 = new Int16Array(vertices);
    const u8 = new Uint8Array(vertices);
    const min: V3 = [Infinity, Infinity, Infinity];
    const max: V3 = [-Infinity, -Infinity, -Infinity];
    const byte = (x: number): number => Math.max(0, Math.min(255, Math.round(x * 255)));
    for (let i = 0; i < n; i++) {
      const o = (i * STRIDE) / 4;
      for (let k = 0; k < 3; k++) {
        const p = this.pos[i * 3 + k]!;
        f32[o + k] = p;
        f32[o + 3 + k] = this.loc[i * 3 + k]!;
        i16[o * 2 + 12 + k] = Math.round(this.nrm[i * 3 + k]! * 32767);
        if (p < min[k]!) min[k] = p;
        if (p > max[k]!) max[k] = p;
      }
      const b = i * STRIDE;
      for (let k = 0; k < 4; k++) {
        u8[b + 32 + k] = byte(this.col[i * 4 + k]!);
        u8[b + 36 + k] = byte(this.mat[i * 4 + k]!);
      }
      u8[b + 40] = this.part[i]!;
    }
    return { vertices, indices: Uint32Array.from(this.idx), vertexCount: n, min, max };
  }
}

/** Прямоугольник со скруглёнными углами — для табличек и досок */
export function roundRect(w: number, h: number, r: number, segs = 5): V2[] {
  const out: V2[] = [];
  const corners: [number, number, number][] = [
    [w / 2 - r, h / 2 - r, 0],
    [-w / 2 + r, h / 2 - r, 1],
    [-w / 2 + r, -h / 2 + r, 2],
    [w / 2 - r, -h / 2 + r, 3],
  ];
  for (const [cx, cy, q] of corners)
    for (let k = 0; k <= segs; k++) {
      const a = (q + k / segs) * (Math.PI / 2);
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  return out;
}

export const circle = (r: number, seg = 24): V2[] =>
  Array.from({ length: seg }, (_, i) => {
    const a = (i / seg) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
