import type { Dir } from '../core/pieces';

export interface OnRail {
  x: number;
  y: number;
  /** курс: 0 — вправо, растёт по часовой (y смотрит вниз) */
  a: number;
}

export const angleOf = (d: Dir): number => ((d - 1) * Math.PI) / 2;

interface Segment extends OnRail {
  /** −1 — налево, 0 — прямо, 1 — направо */
  turn: -1 | 0 | 1;
  from: number;
  length: number;
}

const ARC = Math.PI / 4;

/** Путь паровоза в клетках экрана: прямые и четвертинки окружности, как у настоящих рельсов */
export class RailPath {
  private readonly segments: Segment[] = [];
  private end: OnRail;
  length = 0;
  /** замкнутая петля — для заставки меню */
  loop = false;

  constructor(private readonly start: OnRail) {
    this.end = { ...start };
  }

  get count(): number {
    return this.segments.length;
  }

  /** Добавить клетку: въезд курсом `from`, выезд курсом `to` */
  push(from: Dir, to: Dir): void {
    const turn = (to === from ? 0 : (to - from + 4) % 4 === 1 ? 1 : -1) as -1 | 0 | 1;
    const seg: Segment = { ...this.end, turn, from: this.length, length: turn === 0 ? 1 : ARC };
    this.segments.push(seg);
    this.length += seg.length;
    this.end = along(seg, seg.length);
  }

  /** Расстояние вдоль пути до доли `f` клетки номер `i` */
  distance(i: number, f: number): number {
    const seg = this.segments[i];
    if (!seg) return this.length + (i - this.segments.length + f);
    return seg.from + seg.length * f;
  }

  at(s: number): OnRail {
    let d = s;
    if (this.loop) d = ((s % this.length) + this.length) % this.length;
    if (d <= 0) return along({ ...this.start, turn: 0 }, d);
    if (d >= this.length) return along({ ...this.end, turn: 0 }, d - this.length);
    let lo = 0;
    let hi = this.segments.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.segments[mid]!.from <= d) lo = mid;
      else hi = mid - 1;
    }
    const seg = this.segments[lo]!;
    return along(seg, d - seg.from);
  }

  /** Жёсткая тележка: середина между двумя шкворнями, повёрнута вдоль них */
  bogie(centre: number, reach: number): OnRail {
    const f = this.at(centre + reach);
    const b = this.at(centre - reach);
    return { x: (f.x + b.x) / 2, y: (f.y + b.y) / 2, a: Math.atan2(f.y - b.y, f.x - b.x) };
  }
}

function along(s: OnRail & { turn: -1 | 0 | 1 }, d: number): OnRail {
  if (s.turn === 0) return { x: s.x + Math.cos(s.a) * d, y: s.y + Math.sin(s.a) * d, a: s.a };
  const t = d / 0.5;
  const side = s.a + (s.turn * Math.PI) / 2;
  const cx = s.x + Math.cos(side) * 0.5;
  const cy = s.y + Math.sin(side) * 0.5;
  const phi = side + Math.PI + s.turn * t;
  return { x: cx + Math.cos(phi) * 0.5, y: cy + Math.sin(phi) * 0.5, a: s.a + s.turn * t };
}
