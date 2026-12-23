import Phaser from 'phaser';
import { soft } from './softTextures';
import { UNIT } from './space';

export interface GlintSpot {
  /** точка в единицах мира; функция — если предмет движется */
  at: () => { x: number; y: number } | null;
  /** сколько секунд между вспышками */
  every: number;
  size: number;
}

interface Glint {
  spot: GlintSpot;
  image: Phaser.GameObjects.Image;
  t: number;
  life: number;
}
interface Ripple {
  image: Phaser.GameObjects.Image;
  x: number;
  y: number;
  phase: number;
  speed: number;
  reach: number;
}

/**
 * Живой блеск: латунь ловит свет лампы короткими звёздочками, по лаку пруда ходят дорожки света.
 * Это блики, а не огни: они белые и тихие — цветной свет в игре только у семафора.
 */
export class Glints {
  private readonly glints: Glint[] = [];
  private readonly ripples: Ripple[] = [];
  private clock = 0;
  calm = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
    private readonly water: Phaser.GameObjects.Layer,
    private readonly rng: () => number,
  ) {}

  add(spot: GlintSpot): void {
    const image = this.scene.make
      .image({ key: soft.glint, add: false })
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);
    this.layer.add(image);
    this.glints.push({ spot, image, t: -this.rng() * spot.every, life: 0.7 });
  }

  pond(x: number, y: number): void {
    for (let i = 0; i < 3; i++) {
      const image = this.scene.make
        .image({ key: soft.ripple, add: false })
        .setBlendMode(Phaser.BlendModes.ADD);
      this.water.add(image);
      this.ripples.push({
        image,
        x: x + (this.rng() - 0.5) * UNIT * 0.46,
        y: y + (this.rng() - 0.5) * UNIT * 0.46,
        phase: this.rng() * 9,
        speed: 0.7 + this.rng() * 0.8,
        reach: UNIT * (0.2 + this.rng() * 0.22),
      });
    }
  }

  update(dt: number): void {
    this.clock += dt;
    for (const g of this.glints) {
      g.t += dt;
      if (g.t < 0) continue;
      const u = g.t / g.life;
      const at = g.spot.at();
      if (u >= 1 || !at || this.calm) {
        g.image.setVisible(false);
        g.t = -g.spot.every * (0.5 + this.rng());
        continue;
      }
      const k = Math.sin(u * Math.PI);
      const d = UNIT * g.spot.size * (0.45 + 0.55 * k);
      g.image
        .setVisible(true)
        .setPosition(at.x, at.y)
        .setDisplaySize(d, d)
        .setRotation(u * 0.7)
        .setAlpha(k * k);
    }
    for (const r of this.ripples) {
      const t = this.calm ? 0 : this.clock * r.speed + r.phase;
      const k = 0.5 + 0.5 * Math.sin(t);
      r.image
        .setPosition(r.x + Math.sin(t * 0.43) * UNIT * 0.06, r.y + Math.cos(t * 0.31) * UNIT * 0.02)
        .setDisplaySize(r.reach * (0.6 + k * 0.6), r.reach * 0.26)
        .setAlpha(0.1 + k * 0.3);
    }
  }
}
