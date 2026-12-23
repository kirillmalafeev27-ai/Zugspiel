import Phaser from 'phaser';
import type { Layers } from './layers';
import { soft } from './softTextures';

/** Сила тёплого пятна лампы: больше — и светлый стол выгорает добела */
const LAMP = 0.2;

interface Mote {
  image: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  depth: number;
}

/**
 * Вечер в мастерской: настольная лампа слева сверху, сумерки по краям, отсвет окна справа и
 * пылинки в луче. Слой тихий: он не меняет цветов в центре, где идёт игра.
 */
export class Atmosphere {
  private readonly vignette: Phaser.GameObjects.Image;
  private readonly lamp: Phaser.GameObjects.Image;
  private readonly window: Phaser.GameObjects.Image;
  private readonly motes: Mote[] = [];
  private clock = 0;
  private rect = { x: 0, y: 0, w: 1, h: 1 };
  calm = false;

  constructor(scene: Phaser.Scene, layers: Layers, rng: () => number, rich: boolean) {
    this.vignette = scene.make
      .image({ key: soft.vignette, add: false })
      .setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.window = scene.make
      .image({ key: soft.window, add: false })
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.13);
    this.lamp = scene.make
      .image({ key: soft.lamp, add: false })
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(LAMP);
    layers.light.add([this.window, this.vignette, this.lamp]);
    if (!rich) return;
    for (let i = 0; i < 26; i++) {
      const image = scene.make.image({ key: soft.mote, add: false }).setBlendMode(Phaser.BlendModes.ADD);
      layers.light.add(image);
      const depth = 0.4 + rng() * 0.9;
      this.motes.push({
        image,
        x: rng(),
        y: rng(),
        vx: (rng() - 0.35) * 0.01,
        vy: (rng() - 0.6) * 0.012,
        phase: rng() * 9,
        depth,
      });
    }
  }

  /** Видимый прямоугольник мира, виртуальные единицы */
  fit(x: number, y: number, w: number, h: number): void {
    this.rect = { x, y, w, h };
    const over = 1.06;
    this.vignette.setPosition(x + w / 2, y + h / 2).setDisplaySize(w * over, h * over);
    const d = Math.max(w, h) * 1.15;
    this.lamp.setPosition(x + w * 0.24, y + h * 0.16).setDisplaySize(d, d);
    this.window.setPosition(x + w * 0.82, y + h * 0.72).setDisplaySize(d * 0.62, d * 0.62);
  }

  update(dt: number): void {
    this.clock += dt;
    const { x, y, w, h } = this.rect;
    const t = this.calm ? 0 : this.clock;
    // лампа едва заметно дышит
    this.lamp.setAlpha(LAMP + Math.sin(t * 1.1) * 0.012 + Math.sin(t * 2.7) * 0.008);
    for (const m of this.motes) {
      if (!this.calm) {
        m.x = (m.x + m.vx * dt + 1) % 1;
        m.y = (m.y + m.vy * dt + 1) % 1;
      }
      const px = x + (m.x + Math.sin(t * 0.3 + m.phase) * 0.012) * w;
      const py = y + (m.y + Math.cos(t * 0.23 + m.phase) * 0.012) * h;
      // ярче всего пыль светится в луче лампы
      const near = Math.max(0, 1 - Math.hypot((m.x - 0.28) / 0.55, (m.y - 0.25) / 0.6));
      const edge = Math.min(1, m.x * 12, m.y * 12, (1 - m.x) * 12, (1 - m.y) * 12);
      m.image
        .setPosition(px, py)
        .setDisplaySize(15 * m.depth, 15 * m.depth)
        .setAlpha((0.12 + near * 0.62) * edge * (0.75 + 0.25 * Math.sin(t + m.phase)));
    }
  }
}
