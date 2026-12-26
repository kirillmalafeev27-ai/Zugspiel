import type Phaser from 'phaser';
import { fade, palette } from '../config/palette';
import { ink, paper } from '../shared/toy3d/sheet';

/** Мягкие пятна света и тени: рисуются один раз на Canvas 2D */
export const soft = {
  /** свечение клетки фетра */
  cell: 'soft:cell',
  /** ореол огня */
  halo: 'soft:halo',
  /** широкое пятно света на фетре */
  pool: 'soft:pool',
  /** пылинка в луче лампы */
  mote: 'soft:mote',
  /** тёплая лампа и тёмные углы комнаты */
  lamp: 'soft:lamp',
  vignette: 'soft:vignette',
  /** отсвет вечернего окна с переплётом */
  window: 'soft:window',
  sparkle: 'soft:sparkle',
  /** звёздочка-блик на латуни и лаке */
  glint: 'soft:glint',
  /** дорожка света на воде */
  ripple: 'soft:ripple',
} as const;

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

const G = palette.glow;
/** Белая маска: цвет ей даёт тот, кто рисует */
const mask = (alpha: number): string => fade(palette.white, alpha);

const radial =
  (stops: readonly [number, string][], cx = 0.5, cy = 0.5, r = 0.5): Draw =>
  (g, w, h) => {
    const grad = g.createRadialGradient(cx * w, cy * h, 0, cx * w, cy * h, r * Math.max(w, h));
    for (const [at, color] of stops) grad.addColorStop(at, color);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  };

const DRAW: Record<keyof typeof soft, { w: number; h: number; draw: Draw }> = {
  cell: {
    w: 160,
    h: 160,
    draw: (g, w, h) => {
      // мягкий скруглённый квадрат: размытие тенью, чтобы работало и без filter
      g.shadowColor = palette.white;
      g.shadowBlur = 26;
      g.shadowOffsetX = w * 2;
      g.fillStyle = palette.white;
      for (let i = 0; i < 2; i++) {
        g.beginPath();
        g.roundRect(-w * 2 + 34, 34, w - 68, h - 68, 22);
        g.fill();
      }
    },
  },
  halo: {
    w: 128,
    h: 128,
    // середина почти пустая: линза светится сама, иначе сложение цветов уводит зелёный в бирюзу
    draw: radial([
      [0, mask(0.12)],
      [0.12, mask(0.16)],
      [0.22, mask(0.62)],
      [0.36, mask(0.3)],
      [0.6, mask(0.09)],
      [1, mask(0)],
    ]),
  },
  pool: {
    w: 128,
    h: 128,
    draw: radial([
      [0, mask(0.75)],
      [0.5, mask(0.3)],
      [1, mask(0)],
    ]),
  },
  mote: {
    w: 24,
    h: 24,
    draw: radial([
      [0, fade(G.mote[0], 1)],
      [0.3, fade(G.mote[1], 0.5)],
      [1, fade(G.mote[1], 0)],
    ]),
  },
  lamp: {
    w: 256,
    h: 256,
    draw: radial(
      [
        [0, fade(G.lamp[0], 0.55)],
        [0.3, fade(G.lamp[1], 0.3)],
        [0.7, fade(G.lamp[2], 0.07)],
        [1, fade(G.lamp[2], 0)],
      ],
      0.5,
      0.5,
      0.5,
    ),
  },
  vignette: {
    w: 512,
    h: 512,
    draw: radial(
      [
        [0, G.dusk[0]],
        [0.4, G.dusk[1]],
        [0.58, G.dusk[2]],
        [0.76, G.dusk[3]],
        [0.9, G.dusk[4]],
        [1, G.dusk[5]],
      ],
      0.42,
      0.38,
      0.72,
    ),
  },
  window: {
    w: 256,
    h: 256,
    draw: (g, w) => {
      // свет вечернего окна лежит на столе косо и мягко: переплёт едва угадывается
      g.shadowColor = fade(G.window, 0.8);
      g.shadowBlur = 24;
      g.shadowOffsetX = w * 2;
      g.fillStyle = palette.white;
      // сдвиг за край — в самом преобразовании: наклон не должен утащить окно вверх
      g.setTransform(0.84, 0.13, -0.35, 0.84, 64 - w * 2, 10);
      for (const x of [56, 128]) for (const y of [48, 128]) g.fillRect(x, y, 58, 66);
    },
  },
  glint: {
    w: 96,
    h: 96,
    draw: (g, w, h) => {
      g.translate(w / 2, h / 2);
      const core = g.createRadialGradient(0, 0, 0, 0, 0, 20);
      core.addColorStop(0, fade(G.glint[0], 1));
      core.addColorStop(0.25, fade(G.glint[1], 0.6));
      core.addColorStop(1, fade(G.glint[2], 0));
      g.fillStyle = core;
      g.fillRect(-w / 2, -h / 2, w, h);
      for (const [a, len] of [
        [0, 46],
        [Math.PI / 2, 46],
        [Math.PI / 4, 18],
        [-Math.PI / 4, 18],
      ] as const) {
        g.save();
        g.rotate(a);
        const ray = g.createLinearGradient(-len, 0, len, 0);
        ray.addColorStop(0, fade(G.ray, 0));
        ray.addColorStop(0.5, fade(G.glint[0], 1));
        ray.addColorStop(1, fade(G.ray, 0));
        g.fillStyle = ray;
        g.beginPath();
        g.moveTo(-len, 0);
        g.quadraticCurveTo(0, -2.4, len, 0);
        g.quadraticCurveTo(0, 2.4, -len, 0);
        g.fill();
        g.restore();
      }
    },
  },
  ripple: {
    w: 96,
    h: 32,
    draw: (g, w, h) => {
      g.translate(w / 2, h / 2);
      g.scale(1, 0.16);
      const r = g.createRadialGradient(0, 0, 0, 0, 0, w / 2);
      r.addColorStop(0, mask(0.9));
      r.addColorStop(0.5, fade(G.ripple, 0.35));
      r.addColorStop(1, fade(G.ripple, 0));
      g.fillStyle = r;
      g.fillRect(-w / 2, -h * 3.2, w, h * 6.4);
    },
  },
  sparkle: {
    w: 48,
    h: 48,
    draw: (g, w, h) => {
      g.translate(w / 2, h / 2);
      g.fillStyle = fade(G.spark, 0.95);
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 ? 4 : 22;
        const a = (i / 8) * Math.PI * 2;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      g.fill();
    },
  },
};

/** `anew` — нарисовать ещё раз и те, что есть: их канвы опустели */
export function ensureSoftTextures(textures: Phaser.Textures.TextureManager, anew = false): void {
  for (const name of Object.keys(soft) as (keyof typeof soft)[]) {
    const key = soft[name];
    const { w, h, draw } = DRAW[name];
    if (!textures.exists(key)) {
      const c = paper(w, h);
      draw(ink(c), w, h);
      textures.addCanvas(key, c);
    } else if (anew) {
      const [source] = textures.get(key).source;
      const c = source!.image as HTMLCanvasElement;
      // новая ширина, даже прежняя, возвращает канву в исходное состояние
      c.width = w;
      draw(ink(c), w, h);
      source!.update();
    }
  }
}
