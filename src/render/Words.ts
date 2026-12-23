import type Phaser from 'phaser';
import type { ArtFactory } from '../art/ArtFactory';
import { DIGIT_SIZE, WORD_SIZE } from '../art/words';
import { balance } from '../config/balance';
import type { Sfx } from '../i18n/sfx.de';
import { ease, type Animator } from './anim';
import { GROUND_Y, UNIT } from './space';

/** Прямоугольник в единицах мира */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const overlap = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) *
  Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/**
 * Слова-звуки из деревянных букв. На экране не больше трёх, и ни одно не ложится на паровоз,
 * клетку обрыва и семафор: место подбирается вокруг события (план 9.1.4).
 */
export class Words {
  private readonly live: { image: Phaser.GameObjects.Image; shade: Phaser.GameObjects.Image; id: number }[] =
    [];
  private serial = 0;
  calm = false;
  /** границы, за которые слово не вылезает */
  bounds: Rect = { x0: -1e6, y0: -1e6, x1: 1e6, y1: 1e6 };

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly art: ArtFactory,
    private readonly layer: Phaser.GameObjects.Layer,
    private readonly anim: Animator,
  ) {}

  show(
    word: Sfx | `digit${number}`,
    x: number,
    y: number,
    avoid: readonly Rect[],
    { size = 1, hold = 1 } = {},
  ): void {
    const key = `word:${word}`;
    if (!this.art.has(key)) return;
    while (this.live.length >= balance.anim.maxWords) this.remove(this.live[0]!.id);
    const image = this.art.image(this.scene, key, 0, 0);
    const shade = this.art.image(this.scene, `${key}:shadow`, 0, 0);
    const letter = word.startsWith('digit') ? DIGIT_SIZE : WORD_SIZE;
    // длинное слово («SCHNELLER!») ужимается, чтобы уместиться на поле целиком
    const room = Math.min(
      1,
      ((this.bounds.x1 - this.bounds.x0) * 0.62) / (image.displayWidth * letter * size),
    );
    const k = letter * size * room;
    const base = image.scale * k;
    const shadeBase = shade.scale * k;
    image.setScale(base);
    const w = image.displayWidth;
    const h = image.displayHeight;
    const at = this.spot(x, y, w, h, avoid);
    this.layer.add([shade, image]);
    const id = this.serial++;
    this.live.push({ image, shade, id });
    const ms = balance.anim.wordMs * hold;
    const tilt = ((id % 3) - 1) * 0.05;
    this.anim.run(
      ms,
      (u) => {
        const pop = this.calm ? 1 : u < 0.16 ? ease.outBack(u / 0.16) : 1;
        const fade = u > 0.74 ? 1 - (u - 0.74) / 0.26 : 1;
        const alpha = fade * (this.calm ? Math.min(1, u / 0.1) : 1);
        const y = at.y - (this.calm ? 0 : u * UNIT * 0.32);
        const turn = this.calm ? 0 : tilt;
        image
          .setScale(base * Math.max(0.01, pop))
          .setRotation(turn)
          .setPosition(at.x, y)
          .setAlpha(alpha);
        // тень отстаёт: слово парит над столом
        shade
          .setScale(shadeBase * Math.max(0.01, pop) * 1.03)
          .setRotation(turn)
          .setPosition(at.x + UNIT * 0.05, y + UNIT * 0.1)
          .setAlpha(alpha * 0.85);
      },
      { ease: ease.linear, done: () => this.remove(id), key: `word${id}` },
    );
  }

  private spot(x: number, y: number, w: number, h: number, avoid: readonly Rect[]): { x: number; y: number } {
    const rise = UNIT * 0.32;
    const b = this.bounds;
    const busy = [
      ...avoid,
      ...this.live.map(({ image: i }) => ({
        x0: i.x - i.displayWidth / 2,
        x1: i.x + i.displayWidth / 2,
        y0: i.y - i.displayHeight,
        y1: i.y + i.displayHeight,
      })),
    ];
    let best = { x, y };
    let bad = Infinity;
    for (const dy of [-1.15, -1.75, -2.4, 0.95, 1.6, -3.1, 2.3]) {
      for (const dx of [0, -1.2, 1.2, -2.2, 2.2]) {
        const cx = Math.min(b.x1 - w / 2, Math.max(b.x0 + w / 2, x + dx * UNIT));
        const cy = Math.min(b.y1 - h / 2, Math.max(b.y0 + h / 2 + rise, y + dy * UNIT * GROUND_Y));
        const rect = { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2 - rise, y1: cy + h / 2 };
        const cover = busy.reduce((s, r) => s + overlap(rect, r), 0);
        const cost = cover * 20 + (Math.hypot(cx - x, cy - y) / UNIT) * 900;
        if (cost < bad) {
          bad = cost;
          best = { x: cx, y: cy };
        }
      }
    }
    return best;
  }

  private remove(id: number): void {
    const i = this.live.findIndex((l) => l.id === id);
    if (i < 0) return;
    this.anim.cancel(`word${id}`);
    this.live[i]!.image.destroy();
    this.live[i]!.shade.destroy();
    this.live.splice(i, 1);
  }

  get count(): number {
    return this.live.length;
  }
  clear(): void {
    for (const l of [...this.live]) this.remove(l.id);
  }
}
