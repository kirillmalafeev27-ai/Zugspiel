/**
 * Тест читаемости поля (план 8.4), только в dev-сборке: `/?scene=board`. На фетре лежат прямой,
 * поворот и крестовина, рядом призрак и семафор во всех трёх состояниях. Контрасты считаются по
 * WCAG с настоящего кадра: пиксели предмета против пикселей фона рядом с ним.
 */
import '../ui/fonts.css';
import { keys } from '../art/manifest';
import { RAIL } from '../art/recipes/track';
import { SEMAPHORE } from '../art/recipes/semaphore';
import { levelById } from '../config/levels';
import type { Level, Placed, Terrain } from '../core/board';
import type { SignalColor } from '../core/events';
import type { Piece } from '../core/pieces';
import { Round } from '../game/Round';
import { ARM } from '../render/HintsView';
import { ToyEngine, HEIGHT_Y, type Tile } from '../shared/toy3d/engine';
import { Stage } from './Stage';

const COLS = 7;
const ROWS = 9;
const at = (c: number, r: number): number => r * COLS + c;

const level: Level = (() => {
  const terrain = new Array<Terrain>(COLS * ROWS).fill('felt');
  terrain[at(3, 8)] = 'depot';
  terrain[at(3, 0)] = 'station';
  return {
    id: 99,
    seed: 5,
    cols: COLS,
    rows: ROWS,
    terrain,
    depot: at(3, 8),
    start: at(3, 7),
    startHeading: 0,
    station: { cell: at(3, 0), axis: 1 },
    platforms: [],
    ponds: [],
    pathLength: 9,
  };
})();

const laid: readonly [number, Piece][] = [
  [at(1, 2), { kind: 'straight', rot: 0 }],
  [at(3, 2), { kind: 'curve', rot: 1 }],
  [at(5, 2), { kind: 'cross', rot: 0 }],
];
const GHOST = at(1, 4);
const signals: readonly { cell: number; color: SignalColor }[] = [
  { cell: at(3, 5), color: 'green' },
  { cell: at(4, 5), color: 'yellow' },
  { cell: at(5, 5), color: 'red' },
];

export interface Contrasts {
  railToFelt: number;
  grooveToRail: number;
  ghostToFelt: number;
  armGreen: number;
  armYellow: number;
  armRed: number;
}

export async function showBoard(box: HTMLElement, q: URLSearchParams): Promise<void> {
  await Promise.all([
    document.fonts.load('900 32px Rubik', 'Bahnhof'),
    document.fonts.load('900 32px Rubik', 'Паровоз'),
  ]);
  const engine = ToyEngine.create();
  if (!engine) throw new Error('нет WebGL2');
  const w = box.clientWidth;
  const h = box.clientHeight;
  const field = { x: 0, y: 8, w, h: h - 16 };
  const stage = await Stage.create(box, engine, { w, h, landscape: false, field, menuField: field }, false);
  const { scene, shop } = stage;
  shop.samples = Number(q.get('samples') ?? 16);
  scene.look = { calm: true, low: false, hints: false };
  await stage.bake(stage.need(level, 'de', false));
  const round = new Round(levelById(5), level, { tMedSec: 5, accuracy: 0.8 });
  const pieces: (Placed | null)[] = round.state.pieces.slice();
  laid.forEach(([cell, p], i) => (pieces[cell] = { ...p, passed: 0, serial: i }));
  round.patch((s) => ({
    ...s,
    pieces,
    queue: { ...s.queue, current: 'straight' },
    intent: { kind: 'lay', cell: GHOST, order: [0, 1], index: 0 },
  }));
  scene.showRound(round);
  scene.exhibit(signals);
  await new Promise((r) => setTimeout(r, 400));

  const measure = async (): Promise<Contrasts> => {
    const image = await scene.picture();
    const c = document.createElement('canvas');
    c.width = image.width;
    c.height = image.height;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(image, 0, 0);
    const shot = new Shot(g.getImageData(0, 0, c.width, c.height), c.width / w);
    const px = (cell: number, u: number, v: number, z: number): [number, number] => {
      const r = scene.cellRect(cell);
      return [r.x + (u + 0.5) * r.w, r.y + (v + 0.5) * r.h - z * HEIGHT_Y * r.w];
    };

    const wood = new Mean();
    const groove = new Mean();
    const felt = new Mean();
    const steps = Array.from({ length: 41 }, (_, i) => -0.4 + i * 0.02);
    for (const [cell, p] of laid) {
      for (const t of steps) {
        // точка пути и направление вбок; у крестовины меряется вертикальная ветка за перекрёстком
        const { x, y, nx, ny } = along(p, t);
        if (p.kind === 'cross' && Math.abs(t) < RAIL.half + 0.03) continue;
        for (const d of [-0.07, -0.035, 0, 0.035, 0.07])
          wood.add(shot.at(px(cell, x + nx * d, y + ny * d, RAIL.top)));
        for (const s of [-1, 1]) {
          for (const d of [-0.02, 0, 0.02])
            groove.add(
              shot.at(
                px(
                  cell,
                  x + nx * (s * RAIL.groove + d),
                  y + ny * (s * RAIL.groove + d),
                  RAIL.top - RAIL.grooveDepth,
                ),
              ),
            );
          const d = s * (RAIL.half + 0.1);
          if (p.kind !== 'cross') felt.add(shot.at(px(cell, x + nx * d, y + ny * d, 0)));
        }
      }
    }

    const ghost = shot.mask(
      shop.art.tile(keys.ghost({ kind: 'straight', rot: 0 })),
      px(GHOST, 0, 0, 0),
      scene.cellPx,
      0,
    );
    const arm = (color: SignalColor): number => {
      const { cell } = signals.find((s) => s.color === color)!;
      const [sx, sy] = SEMAPHORE.spot;
      const [, py, pz] = SEMAPHORE.pivot;
      const [, ly, lz] = SEMAPHORE.lamp;
      // собственный огонь и щиток семафора — не фон: кайма меряется там, где под крылом фетр
      const lamp = px(cell, sx, sy + ly, lz);
      const own = scene.cellPx * 0.24;
      const m = shot.mask(
        shop.art.tile(keys.arm),
        px(cell, sx, sy + py, pz),
        scene.cellPx,
        ARM[color],
        (x, y) => Math.hypot(x - lamp[0], y - lamp[1]) < own,
      );
      return ratio(m.object, m.around);
    };
    return {
      railToFelt: ratio(wood, felt),
      grooveToRail: ratio(wood, groove),
      ghostToFelt: ratio(ghost.object, ghost.around),
      armGreen: arm('green'),
      armYellow: arm('yellow'),
      armRed: arm('red'),
    };
  };
  const result = await measure();
  Object.assign(window, { __board: { result, measure, scene } });
  const list = document.createElement('pre');
  list.style.cssText =
    'position:absolute;left:8px;bottom:8px;margin:0;padding:8px 12px;border-radius:8px;background:#2b3a55e6;color:#fff;font:14px/1.5 monospace';
  list.textContent = Object.entries(result)
    .map(([k, v]) => `${v >= 3 ? '✓' : '✗'} ${k.padEnd(13)} ${v.toFixed(2)} : 1`)
    .join('\n');
  if (!q.has('bare')) box.append(list);
  document.title = 'ready';
}

/** Точка на оси куска (доли клетки от середины) и направление поперёк пути */
function along(p: Piece, t: number): { x: number; y: number; nx: number; ny: number } {
  if (p.kind !== 'curve') return { x: 0, y: t, nx: 1, ny: 0 };
  // дуга вокруг угла клетки
  const a = Math.PI - (t + 0.5) * (Math.PI / 2);
  const x = 0.5 + Math.cos(a) * 0.5;
  const y = -0.5 + Math.sin(a) * 0.5;
  const c = Math.cos((p.rot * Math.PI) / 2);
  const s = Math.sin((p.rot * Math.PI) / 2);
  const nx = -Math.cos(a);
  const ny = -Math.sin(a);
  return { x: x * c - y * s, y: x * s + y * c, nx: nx * c - ny * s, ny: nx * s + ny * c };
}

type Rgb = [number, number, number];

/** Среднее по пикселям — в линейном свете, как велит WCAG */
class Mean {
  private sum: Rgb = [0, 0, 0];
  count = 0;
  add(rgb: Rgb | null): void {
    if (!rgb) return;
    rgb.forEach((v, i) => (this.sum[i]! += v));
    this.count++;
  }
  get luminance(): number {
    const n = Math.max(1, this.count);
    const [r, g, b] = this.sum.map((v) => {
      const s = v / n / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }) as Rgb;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
}
const ratio = (a: Mean, b: Mean): number => {
  const [hi, lo] = [a.luminance, b.luminance].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

class Shot {
  constructor(
    private readonly image: ImageData,
    /** физических пикселей в одном CSS */
    private readonly k: number,
  ) {}

  at([x, y]: readonly [number, number]): Rgb | null {
    const px = Math.round(x * this.k);
    const py = Math.round(y * this.k);
    const { width, height, data } = this.image;
    if (px < 0 || py < 0 || px >= width || py >= height) return null;
    const i = (py * width + px) * 4;
    return [data[i]!, data[i + 1]!, data[i + 2]!];
  }

  /** Пиксели предмета — по его собственной маске; фон — кайма рядом, куда предмет не заходит */
  mask(
    tile: Tile,
    origin: readonly [number, number],
    cellPx: number,
    turn: number,
    skip: (x: number, y: number) => boolean = () => false,
  ): { object: Mean; around: Mean } {
    const copy = document.createElement('canvas');
    copy.width = tile.w;
    copy.height = tile.h;
    const g = copy.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(tile.page, tile.x, tile.y, tile.w, tile.h, 0, 0, tile.w, tile.h);
    const src = g.getImageData(0, 0, tile.w, tile.h);
    const alpha = (x: number, y: number): number =>
      x < 0 || y < 0 || x >= tile.w || y >= tile.h ? 0 : src.data[(y * tile.w + x) * 4 + 3]!;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const scale = cellPx / tile.ppu;
    const object = new Mean();
    const around = new Mean();
    const near = Math.round(tile.ppu * 0.035);
    const far = Math.round(tile.ppu * 0.065);
    const ring = Array.from({ length: 12 }, (_, i) => [Math.cos(i * 0.5236), Math.sin(i * 0.5236)] as const);
    for (let y = -far; y < tile.h + far; y++)
      for (let x = -far; x < tile.w + far; x++) {
        const dx = (x - tile.ox) * scale;
        const dy = (y - tile.oy) * scale;
        const point = [origin[0] + dx * c - dy * s, origin[1] + dx * s + dy * c] as const;
        if (alpha(x, y) >= 250) object.add(this.at(point));
        else if (
          alpha(x, y) === 0 &&
          !skip(point[0], point[1]) &&
          ring.every(([a, b]) => alpha(Math.round(x + a * near), Math.round(y + b * near)) === 0) &&
          ring.some(([a, b]) => alpha(Math.round(x + a * far), Math.round(y + b * far)) > 0)
        )
          around.add(this.at(point));
      }
    return { object, around };
  }
}
