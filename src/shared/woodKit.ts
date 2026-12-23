/**
 * Деревянный кит (план 7.4) — общий модуль серии. Игрушки здесь не рисуются, а строятся: функции
 * кита складывают объёмные детали в MeshBuilder, а мини-рендер (toy3d/engine.ts) снимает их при
 * запуске под одной и той же лампой. Фаски, блики эмали, волокна и мягкие тени получаются сами.
 */
import { mulberry32, type Rng } from '../core/rng';
import { KIND, MeshBuilder, circle, roundRect, type Material, type Shape } from './toy3d/mesh';
import { add, clamp, lerp, mix3, mixCss, mul, norm, rgb, smooth, type V2, type V3 } from './toy3d/vec';

export { mulberry32, MeshBuilder, circle, roundRect, type Rng, type Material, type Shape, type V2, type V3 };
export { mixCss };

/** Радиус фаски по умолчанию, в клетках */
export const bevel = 0.016;

// ─────────────────────────── материалы ───────────────────────────

interface Look {
  rough?: number;
  coat?: number;
  grain?: number;
  seed?: number;
  axis?: 'x' | 'y' | 'z';
}

const material = (kind: Material['kind'], color: string, base: Required<Look>, over: Look): Material => ({
  kind,
  color,
  ...base,
  ...over,
});

/** Дерево без краски: годовые кольца и волокна, полуматовое масло */
export const woodGrain = (color: string, look: Look = {}): Material =>
  material(KIND.wood, color, { rough: 0.42, coat: 0.55, grain: 0.85, seed: 0.3, axis: 'z' }, look);

/** Бук — только у рельсов */
export const beech = (color: string, look: Look = {}): Material =>
  material(KIND.beech, color, { rough: 0.36, coat: 0.6, grain: 0.85, seed: 0.3, axis: 'y' }, look);

/** Фанера: на торцах видны слои */
export const plywood = (color: string, look: Look = {}): Material =>
  material(KIND.plywood, color, { rough: 0.4, coat: 0.5, grain: 0.7, seed: 0.3, axis: 'x' }, look);

/** Глянцевая эмаль: краска под лаком, блик лампы и окна */
export const enamel = (color: string, look: Look = {}): Material =>
  material(KIND.paint, color, { rough: 0.16, coat: 1, grain: 0.45, seed: 0.5, axis: 'z' }, look);

/** Матовая краска — лица, стены домиков */
export const paint = (color: string, look: Look = {}): Material =>
  material(KIND.paint, color, { rough: 0.38, coat: 0.6, grain: 0.4, seed: 0.5, axis: 'z' }, look);

export const brass = (color: string, look: Look = {}): Material =>
  material(KIND.brass, color, { rough: 0.2, coat: 1, grain: 0.5, seed: 0.5, axis: 'z' }, look);

/** Фетр: пушистый, без блеска */
export const felt = (color: string, look: Look = {}): Material =>
  material(KIND.felt, color, { rough: 1, coat: 0, grain: 0.5, seed: 0.5, axis: 'z' }, look);

/** Лаковая гладь поверх фетра — пруд */
export const varnish = (color: string, look: Look = {}): Material =>
  material(KIND.lacquer, color, { rough: 0.05, coat: 1, grain: 0.5, seed: 0.5, axis: 'z' }, look);

export const cotton = (color: string, look: Look = {}): Material =>
  material(KIND.cotton, color, { rough: 1, coat: 0, grain: 0.5, seed: 0.5, axis: 'z' }, look);

/** Светится само — только огни семафора */
export const glow = (color: string): Material =>
  material(KIND.glow, color, { rough: 0.12, coat: 1, grain: 0, seed: 0, axis: 'z' }, {});

// ─────────────────────────── формы ───────────────────────────

/** Неровная замкнутая форма: точки по эллипсу с разбросом радиуса, сглаживание Чайкина */
export function blob(rng: Rng, w: number, h: number, { points = 10, wobble = 0.12, passes = 3 } = {}): V2[] {
  const pts: V2[] = Array.from({ length: points }, (_, i) => {
    const a = (i / points) * Math.PI * 2;
    const k = 1 + (rng() - 0.5) * 2 * wobble;
    return [(Math.cos(a) * w * k) / 2, (Math.sin(a) * h * k) / 2];
  });
  return chaikin(pts, passes);
}

/** Сглаживание Чайкина: каждый угол срезается дважды за проход */
export function chaikin(points: readonly V2[], passes: number): V2[] {
  let p = [...points];
  for (let k = 0; k < passes; k++) {
    p = p.flatMap((a, i): V2[] => {
      const b = p[(i + 1) % p.length]!;
      return [
        [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25],
        [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75],
      ];
    });
  }
  return p;
}

/** Сдвинуть контур внутрь (d > 0) или наружу */
export function inset(poly: readonly V2[], d: number): V2[] {
  const n = poly.length;
  const area = poly.reduce((a, p, i) => {
    const q = poly[(i + 1) % n]!;
    return a + p[0] * q[1] - q[0] * p[1];
  }, 0);
  const s = area > 0 ? 1 : -1;
  return poly.map((p, i) => {
    const a = poly[(i - 1 + n) % n]!;
    const b = poly[(i + 1) % n]!;
    const t = norm([b[0] - a[0], b[1] - a[1], 0]);
    return [p[0] - t[1] * d * s, p[1] + t[0] * d * s];
  });
}

/** Точёная фигура: профиль [радиус, высота], «повёрнутый на станке» */
export const turned = (
  m: MeshBuilder,
  profile: readonly V2[],
  look: Material,
  round = 0.012,
  seg = 28,
): void => {
  m.use(look).lathe(profile, { round, seg });
};

/** Стежок нитью: маленькая дуга-капсула, концы уходят в ткань */
export function stitch(m: MeshBuilder, a: V2, b: V2, look: Material, r = 0.011, z = 0.004): void {
  const at = (t: number, up: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), z + up];
  m.use(look).tube(
    [at(0, -r * 0.4), at(0.22, r * 0.75), at(0.5, r), at(0.78, r * 0.75), at(1, -r * 0.4)],
    r,
    6,
  );
}

/** Строчка вдоль ломаной: стежки с просветами */
export function stitchLine(
  m: MeshBuilder,
  path: readonly V2[],
  look: Material,
  { length = 0.1, gap = 0.06, r = 0.011, z = 0.004, closed = false } = {},
): void {
  const pts = closed ? [...path, path[0]!] : path;
  const lens = [0];
  for (let i = 1; i < pts.length; i++) {
    lens.push(lens[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  }
  const total = lens[lens.length - 1]!;
  const count = Math.max(1, Math.round(total / (length + gap)));
  const step = total / count;
  const at = (s: number): V2 => {
    let i = 1;
    while (i < lens.length - 1 && lens[i]! < s) i++;
    const t = clamp((s - lens[i - 1]!) / (lens[i]! - lens[i - 1]! || 1), 0, 1);
    return [lerp(pts[i - 1]![0], pts[i]![0], t), lerp(pts[i - 1]![1], pts[i]![1], t)];
  };
  for (let i = 0; i < count; i++) {
    const s = (i + 0.5) * step;
    const half = (step * length) / (length + gap) / 2;
    stitch(m, at(s - half), at(s + half), look, r, z);
  }
}

/** Деревце из стружки: ярусы закрученных завитков на точёном стволике */
export function spanbaum(
  m: MeshBuilder,
  rng: Rng,
  size: { height: number; radius: number },
  colors: { crown: string; curl: string; trunk: string },
): void {
  const { height: h, radius } = size;
  turned(
    m,
    [
      [0, 0],
      [0.15, 0],
      [0.15, 0.03],
      [0.06, 0.06],
      [0.035, 0.1],
      [0.022, h * 0.97],
      [0, h],
    ],
    woodGrain(colors.trunk, { seed: rng() }),
    0.012,
    18,
  );
  const dark = rgb(mixCss(colors.crown, '#0c2a18', 0.3));
  const light = rgb(colors.curl);
  const tiers = Math.round(6 + h * 3.4);
  m.use({ ...enamel(colors.crown, { seed: rng() }), coat: 0.3, rough: 0.5, grain: 0.7 });
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const z0 = lerp(0.1, h * 0.9, Math.pow(t, 0.92));
    const reach = lerp(radius, 0.075, Math.pow(t, 0.82));
    const count = Math.max(6, Math.round(lerp(21, 6, Math.pow(t, 0.8))));
    const spin = rng() * 6.28;
    for (let k = 0; k < count; k++) {
      const a = spin + (k / count) * Math.PI * 2 + (rng() - 0.5) * 0.26;
      const out: V3 = [Math.cos(a), Math.sin(a), 0];
      // плоскость завитка чуть завалена набок — ни одна стружка не повторяет соседнюю
      const lean = (rng() - 0.5) * 0.7;
      const side = norm([-Math.sin(a), Math.cos(a), lean]);
      const r = reach * (0.8 + rng() * 0.34);
      const roll = clamp(r * 0.24, 0.026, 0.066) * (0.8 + rng() * 0.45);
      const w = clamp(((r * Math.PI * 2) / count) * 0.62, 0.03, 0.062);
      const tone = (rng() - 0.35) * 0.4;
      const pts: { p: V3; side: V3; w: number; color: V3 }[] = [];
      const colorAt = (u: number): V3 => mix3(dark, light, clamp(u + tone, 0, 1.15));
      // стебель: от стволика наружу, с прогибом
      const stem = 6;
      const lift = lerp(0.12, 0.05, t) * (0.6 + rng() * 0.8);
      for (let s = 0; s <= stem; s++) {
        const u = s / stem;
        const x = lerp(0.018, r - roll, u);
        const z = z0 + lift * Math.sin(u * 1.9) - u * u * 0.06;
        pts.push({ p: [out[0] * x, out[1] * x, z], side, w: w * lerp(0.6, 1, u), color: colorAt(u * 0.5) });
      }
      // завиток: лента сворачивается вверх и внутрь
      const base = pts[pts.length - 1]!.p;
      const cz = base[2] + roll;
      const cx = r - roll;
      const turns = 1.2 + rng() * 0.5;
      const seg = 15;
      for (let s = 1; s <= seg; s++) {
        const u = s / seg;
        const ang = -Math.PI / 2 + u * turns * Math.PI * 2;
        const rr = roll * lerp(1, 0.3, u);
        const x = cx + Math.cos(ang) * rr;
        const z = cz + Math.sin(ang) * rr;
        pts.push({
          p: [out[0] * x, out[1] * x, z],
          side,
          w: w * lerp(1, 0.8, u),
          color: colorAt(0.5 + 0.5 * Math.sin(Math.min(1, u * 1.6) * 1.57)),
        });
      }
      m.ribbon(pts);
    }
  }
}

/** Комочек пара, как из ваты */
export function cottonPuff(m: MeshBuilder, rng: Rng, r: number, color = '#ffffff'): void {
  m.use(cotton(color, { seed: rng() }));
  const parts = 6 + Math.floor(rng() * 3);
  for (let i = 0; i < parts; i++) {
    const a = (i / parts) * Math.PI * 2 + rng() * 0.6;
    const d = i === 0 ? 0 : r * (0.36 + rng() * 0.2);
    const s = r * (i === 0 ? 0.72 : 0.4 + rng() * 0.2);
    m.group({ at: [Math.cos(a) * d, Math.sin(a) * d * 0.7, r * 0.75 + (rng() - 0.35) * r * 0.55] }, () => {
      m.ellipsoid(s, s * 0.95, s * 0.86, 18);
    });
  }
}

/** Мягкие тени пекутся вместе с предметом: сколько света он отнимает у стола (см. BakeItem.shadow) */
export const softShadow = { shadow: true } as const;

/** Слово из деревянных брусков: у каждой буквы свой наклон, цвет и рисунок кисти */
export function woodLetters(
  m: MeshBuilder,
  glyphs: readonly { shapes: Shape[]; x: number }[],
  colors: readonly string[],
  { depth = 0.16, tilt = 0.07, seed = 1, side = '#d9b98a' } = {},
): void {
  const rng = mulberry32(seed);
  glyphs.forEach((g, i) => {
    const color = colors[i % colors.length]!;
    const s = rng();
    m.group({ at: [g.x, (rng() - 0.5) * 0.05, 0], rz: (rng() - 0.5) * 2 * tilt }, () => {
      for (const shape of g.shapes) {
        m.use(woodGrain(side, { seed: s, axis: 'x' })).extrude(shape, depth * 0.72, 0.004);
        m.group({ at: [0, 0, depth * 0.72] }, () => {
          m.use(enamel(color, { seed: s, axis: 'x', rough: 0.14 })).extrude(shape, depth * 0.28, 0.034, {
            segs: 4,
          });
        });
      }
    });
  });
}

export { add, clamp, lerp, mix3, mul, norm, rgb, smooth };
