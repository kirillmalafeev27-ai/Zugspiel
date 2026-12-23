import type Phaser from 'phaser';
import type { ArtFactory } from '../art/ArtFactory';
import { keys } from '../art/manifest';
import { balance } from '../config/balance';
import { soft } from './softTextures';
import { UNIT } from './space';

interface Bit {
  image: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  spin: number;
  age: number;
  life: number;
  from: number;
  to: number;
  alpha: number;
  floor: number;
}

/** Вата, стружка, искорки, конфетти: не больше 120 штук разом, стоят на паузе вместе с миром */
export class Particles {
  private readonly bits: Bit[] = [];
  /** доля частиц: на низком качестве — половина */
  share = 1;
  private n = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly art: ArtFactory,
    private readonly layer: Phaser.GameObjects.Layer,
    private readonly rng: () => number,
  ) {}

  private add(
    key: string | null,
    x: number,
    y: number,
    b: Partial<Bit> & { life: number; from: number; to: number },
  ): void {
    if (this.bits.length >= balance.quality.maxParticles * this.share) return;
    const image = key
      ? this.art.image(this.scene, key, x, y)
      : this.scene.make.image({ x, y, key: soft.sparkle, add: false });
    this.layer.add(image);
    const base = image.scale;
    this.bits.push({
      image,
      vx: 0,
      vy: 0,
      gravity: 0,
      drag: 0,
      spin: 0,
      age: 0,
      alpha: 1,
      floor: Infinity,
      ...b,
      from: b.from * base,
      to: b.to * base,
    });
    image.setScale(b.from * base).setRotation(this.rng() * 6.28);
  }

  /** «Чух»: комочек ваты из трубы; чем быстрее паровоз, тем выше и чаще */
  puff(x: number, y: number, power: number, drift = 0): void {
    if (this.share < 1 && this.n++ % 2) return;
    const r = this.rng;
    this.add(keys.puff(Math.floor(r() * 9)), x + (r() - 0.5) * 8, y, {
      vx: drift + (r() - 0.35) * UNIT * 0.22,
      vy: -UNIT * (0.62 + power * 0.42) * (0.85 + r() * 0.3),
      drag: 1.5,
      gravity: -UNIT * 0.05,
      spin: (r() - 0.5) * 1.6,
      life: 1.15 + power * 0.4 + r() * 0.3,
      from: 0.24,
      to: 0.95 + power * 0.35,
      alpha: 0.94,
    });
  }

  /** Большой клуб: свисток, крушение */
  cloud(x: number, y: number, count: number, size = 1): void {
    const r = this.rng;
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2;
      const v = UNIT * (0.25 + r() * 0.75);
      this.add(keys.puff(Math.floor(r() * 9)), x + Math.cos(a) * 12, y + Math.sin(a) * 8, {
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v * 0.6 - UNIT * 0.42,
        drag: 2.3,
        gravity: -UNIT * 0.08,
        spin: (r() - 0.5) * 2,
        life: 0.9 + r() * 0.8,
        from: 0.35 * size,
        to: (0.9 + r() * 0.7) * size,
        alpha: 0.95,
      });
    }
  }

  /** Стружка из-под уложенного куска */
  chips(x: number, y: number, count = 7): void {
    const r = this.rng;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + r();
      const v = UNIT * (0.7 + r() * 0.8);
      this.add(keys.chip(Math.floor(r() * 9)), x + Math.cos(a) * UNIT * 0.3, y + Math.sin(a) * UNIT * 0.22, {
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v * 0.55 - UNIT * (0.9 + r() * 0.6),
        gravity: UNIT * 4.6,
        drag: 0.6,
        spin: (r() - 0.5) * 14,
        life: 0.5 + r() * 0.24,
        from: 0.9,
        to: 0.7,
        floor: y + UNIT * (0.3 + r() * 0.35),
      });
    }
  }

  /** Искорки: посадка пассажиров, крестовина */
  sparkles(x: number, y: number, count = 9, spread = 0.5): void {
    const r = this.rng;
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2;
      const d = UNIT * spread * (0.3 + r() * 0.8);
      this.add(null, x + Math.cos(a) * d * 0.4, y + Math.sin(a) * d * 0.3, {
        vx: Math.cos(a) * d * 1.6,
        vy: Math.sin(a) * d * 1.2 - UNIT * 0.3,
        drag: 2.8,
        spin: (r() - 0.5) * 6,
        life: 0.45 + r() * 0.35,
        from: 0.3 + r() * 0.5,
        to: 0.05,
      });
    }
  }

  confetti(x: number, y: number, count = 34): void {
    const r = this.rng;
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (r() - 0.5) * 1.9;
      const v = UNIT * (2.4 + r() * 2.6);
      this.add(keys.confetti(Math.floor(r() * 10)), x + (r() - 0.5) * UNIT * 0.6, y, {
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        gravity: UNIT * 4.4,
        drag: 1.1,
        spin: (r() - 0.5) * 12,
        life: 1.3 + r() * 0.7,
        from: 0.8 + r() * 0.5,
        to: 0.7,
        floor: y + UNIT * (0.2 + r() * 1.4),
      });
    }
  }

  update(dt: number): void {
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]!;
      b.age += dt;
      const u = b.age / b.life;
      if (u >= 1) {
        b.image.destroy();
        this.bits.splice(i, 1);
        continue;
      }
      const k = Math.exp(-b.drag * dt);
      b.vx *= k;
      b.vy = b.vy * k + b.gravity * dt;
      let y = b.image.y + b.vy * dt;
      if (y > b.floor && b.vy > 0) {
        // упало на стол: подскочило и легло
        y = b.floor;
        b.vy *= -0.32;
        b.vx *= 0.5;
        b.spin *= 0.4;
      }
      const grow = 1 - (1 - u) * (1 - u);
      b.image
        .setPosition(b.image.x + b.vx * dt, y)
        .setRotation(b.image.rotation + b.spin * dt)
        .setScale(b.from + (b.to - b.from) * grow)
        .setAlpha(b.alpha * (u < 0.55 ? 1 : 1 - (u - 0.55) / 0.45));
    }
  }

  get count(): number {
    return this.bits.length;
  }

  clear(): void {
    for (const b of this.bits.splice(0)) b.image.destroy();
  }
}
