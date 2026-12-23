import { circle, type Shape, type V2 } from '../shared/woodKit';

/**
 * Буквы Rubik 900 как выпиленные контуры. Строка рисуется на канву, поле расстояний обходится
 * «шагающими квадратами», контуры сглаживаются — и из них лобзиком выпиливаются бруски.
 */
export interface Glyph {
  shapes: Shape[];
  /** середина буквы по x, в единицах высоты заглавной */
  x: number;
  width: number;
}

const EM = 160;
const cache = new Map<string, { shapes: Shape[]; advance: number; left: number; width: number }>();

/** Контуры одной буквы: единица — высота заглавной буквы, начало — середина буквы на средней линии */
function outline(
  ch: string,
  font: string,
): { shapes: Shape[]; advance: number; left: number; width: number } {
  const key = font + ch;
  const known = cache.get(key);
  if (known) return known;
  const w = EM * 2;
  const h = EM * 2;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.font = `900 ${EM}px ${font}`;
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#fff';
  const advance = g.measureText(ch).width;
  const x0 = (w - advance) / 2;
  const y0 = EM * 1.35;
  g.filter = 'blur(1.2px)';
  g.fillText(ch, x0, y0);
  const data = g.getImageData(0, 0, w, h).data;
  const at = (x: number, y: number): number =>
    x < 0 || y < 0 || x >= w || y >= h ? 0 : data[(y * w + x) * 4 + 3]! / 255;

  // шагающие квадраты: отрезки границы собираются в замкнутые контуры
  const next = new Map<number, number>();
  const points: V2[] = [];
  const ids = new Map<string, number>();
  const node = (k: string, p: V2): number => {
    let id = ids.get(k);
    if (id === undefined) {
      id = points.length;
      points.push(p);
      ids.set(k, id);
    }
    return id;
  };
  const T = 0.5;
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const a = at(x, y);
      const b = at(x + 1, y);
      const d = at(x + 1, y + 1);
      const e = at(x, y + 1);
      const code = (a > T ? 1 : 0) | (b > T ? 2 : 0) | (d > T ? 4 : 0) | (e > T ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const mix = (p: number, q: number): number => (T - p) / (q - p);
      const top = (): number => node(`h${x},${y}`, [x + mix(a, b), y]);
      const right = (): number => node(`v${x + 1},${y}`, [x + 1, y + mix(b, d)]);
      const bottom = (): number => node(`h${x},${y + 1}`, [x + mix(e, d), y + 1]);
      const left = (): number => node(`v${x},${y}`, [x, y + mix(a, e)]);
      const seg = (p: number, q: number): void => void next.set(p, q);
      switch (code) {
        case 1:
          seg(left(), top());
          break;
        case 2:
          seg(top(), right());
          break;
        case 3:
          seg(left(), right());
          break;
        case 4:
          seg(right(), bottom());
          break;
        case 5:
          seg(left(), top());
          seg(right(), bottom());
          break;
        case 6:
          seg(top(), bottom());
          break;
        case 7:
          seg(left(), bottom());
          break;
        case 8:
          seg(bottom(), left());
          break;
        case 9:
          seg(bottom(), top());
          break;
        case 10:
          seg(top(), right());
          seg(bottom(), left());
          break;
        case 11:
          seg(bottom(), right());
          break;
        case 12:
          seg(right(), left());
          break;
        case 13:
          seg(right(), top());
          break;
        case 14:
          seg(top(), left());
          break;
      }
    }
  }
  const loops: V2[][] = [];
  while (next.size) {
    const start = next.keys().next().value!;
    const loop: V2[] = [];
    let p: number | undefined = start;
    while (p !== undefined && next.has(p)) {
      loop.push(points[p]!);
      const q: number = next.get(p)!;
      next.delete(p);
      p = q;
    }
    if (loop.length > 12) loops.push(simplify(loop, 0.55));
  }

  const cap = EM * 0.7;
  const toUnit = ([x, y]: V2): V2 => [(x - x0 - advance / 2) / cap, (y - (y0 - cap / 2)) / cap];
  const area = (l: V2[]): number =>
    l.reduce((s, p, i) => {
      const q = l[(i + 1) % l.length]!;
      return s + p[0] * q[1] - q[0] * p[1];
    }, 0) / 2;
  const units = loops.map((l) => l.map(toUnit));
  // обход держит букву слева, а ось y смотрит вниз — у внешних контуров площадь отрицательная
  const outer = units.filter((l) => area(l) < 0);
  const holes = units.filter((l) => area(l) > 0);
  const inside = (p: V2, poly: V2[]): boolean => {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i]!;
      const b = poly[j]!;
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0])
        hit = !hit;
    }
    return hit;
  };
  const shapes = outer.map((o) => ({ outer: o, holes: holes.filter((x) => inside(x[0]!, o)) }));
  const xs = outer.flat().map((p) => p[0]);
  const minX = xs.length ? Math.min(...xs) : 0;
  const maxX = xs.length ? Math.max(...xs) : 0;
  const out = { shapes, advance: advance / cap, left: minX, width: maxX - minX };
  cache.set(key, out);
  return out;
}

/** Упрощение Дугласа — Пекера: прямые остаются прямыми, дуги — дугами из нескольких хорд */
function simplify(loop: V2[], eps: number): V2[] {
  const keep = new Uint8Array(loop.length);
  const walk = (a: number, b: number): void => {
    let best = -1;
    let far = eps;
    const p = loop[a]!;
    const q = loop[b % loop.length]!;
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const l = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) {
      const r = loop[i]!;
      const d = Math.abs((r[0] - p[0]) * dy - (r[1] - p[1]) * dx) / l;
      if (d > far) {
        far = d;
        best = i;
      }
    }
    if (best > 0) {
      keep[best] = 1;
      walk(a, best);
      walk(best, b);
    }
  };
  // две опорные точки: самая левая и самая правая
  let lo = 0;
  let hi = 0;
  loop.forEach((p, i) => {
    if (p[0] < loop[lo]![0]) lo = i;
    if (p[0] > loop[hi]![0]) hi = i;
  });
  const turned = [...loop.slice(lo), ...loop.slice(0, lo)];
  loop.splice(0, loop.length, ...turned);
  const mid = (hi - lo + loop.length) % loop.length;
  keep[0] = 1;
  keep[mid] = 1;
  walk(0, mid);
  walk(mid, loop.length);
  return loop.filter((_, i) => keep[i]);
}

/** Строка из букв: x — середина каждой, единица — высота заглавной; строка отцентрована */
export function glyphs(
  text: string,
  { font = 'Rubik', spacing = 0.06 } = {},
): { list: Glyph[]; width: number } {
  const list: Glyph[] = [];
  let x = 0;
  for (const ch of text) {
    if (ch === ' ') {
      x += 0.36;
      continue;
    }
    const o = outline(ch, font);
    list.push({ shapes: o.shapes, x: x - o.left, width: o.width });
    x += o.width + spacing;
  }
  const width = Math.max(0, x - spacing);
  for (const g of list) g.x -= width / 2;
  return { list, width };
}

export { circle };
