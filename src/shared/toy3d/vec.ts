/** Крошечная векторная арифметика для деревянного кита. Оси: x — вправо, y — к зрителю, z — вверх. */
export type V2 = [number, number];
export type V3 = [number, number, number];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix3 = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Аффинное преобразование: три столбца поворота-масштаба и сдвиг, [xx,xy,xz, yx,yy,yz, zx,zy,zz, tx,ty,tz] */
export type Mat = readonly number[];
export const IDENTITY: Mat = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

export const applyPoint = (m: Mat, p: V3): V3 => [
  m[0]! * p[0] + m[3]! * p[1] + m[6]! * p[2] + m[9]!,
  m[1]! * p[0] + m[4]! * p[1] + m[7]! * p[2] + m[10]!,
  m[2]! * p[0] + m[5]! * p[1] + m[8]! * p[2] + m[11]!,
];

/** a ∘ b: сначала b, потом a */
export function compose(a: Mat, b: Mat): Mat {
  const out: number[] = [];
  for (let c = 0; c < 4; c++) {
    const x = b[c * 3]!;
    const y = b[c * 3 + 1]!;
    const z = b[c * 3 + 2]!;
    const t = c === 3 ? 1 : 0;
    out.push(
      a[0]! * x + a[3]! * y + a[6]! * z + a[9]! * t,
      a[1]! * x + a[4]! * y + a[7]! * z + a[10]! * t,
      a[2]! * x + a[5]! * y + a[8]! * z + a[11]! * t,
    );
  }
  return out;
}

export const translation = (x: number, y: number, z = 0): Mat => [1, 0, 0, 0, 1, 0, 0, 0, 1, x, y, z];
export const scaling = (x: number, y = x, z = x): Mat => [x, 0, 0, 0, y, 0, 0, 0, z, 0, 0, 0];

export function rotation(axis: 'x' | 'y' | 'z', angle: number): Mat {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  if (axis === 'x') return [1, 0, 0, 0, c, s, 0, -s, c, 0, 0, 0];
  if (axis === 'y') return [c, 0, -s, 0, 1, 0, s, 0, c, 0, 0, 0];
  return [c, s, 0, -s, c, 0, 0, 0, 1, 0, 0, 0];
}

export interface Pose {
  at?: V3;
  /** повороты вокруг z, затем y, затем x — в локальных осях (радианы) */
  rz?: number;
  ry?: number;
  rx?: number;
  scale?: number | V3;
}

export function poseMat(p: Pose): Mat {
  let m: Mat = p.at ? translation(p.at[0], p.at[1], p.at[2]) : IDENTITY;
  if (p.rz) m = compose(m, rotation('z', p.rz));
  if (p.ry) m = compose(m, rotation('y', p.ry));
  if (p.rx) m = compose(m, rotation('x', p.rx));
  if (p.scale !== undefined) {
    m = compose(m, typeof p.scale === 'number' ? scaling(p.scale) : scaling(...p.scale));
  }
  return m;
}

/** sRGB #rrggbb → [0..1] без перевода в линейное пространство */
export const rgb = (css: string): V3 => {
  const n = parseInt(css.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
export const toCss = (c: V3): string =>
  '#' +
  c
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
export const mixCss = (a: string, b: string, t: number): string => toCss(mix3(rgb(a), rgb(b), t));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
