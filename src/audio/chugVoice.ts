import type { Mixer } from '../shared/audio/mixer';

/**
 * Голос паровоза — главный звуковой сигнал игры (план 10.2): «чух» на каждый такт колёс и перестук
 * на стыках. Когда звучать, решает картинка; здесь — как: чем быстрее ход, тем выше и чаще.
 */
export class ChugVoice {
  /** 0 — спокойно, 1 — жёлтый: перестук громче (план 10.5) */
  tension = 0;
  private beat = 0;

  constructor(private readonly mixer: Mixer) {}

  /** `speed` — отношение к стартовой скорости */
  chug(speed: number, pan: number, accent: boolean): void {
    this.beat = accent ? 0 : (this.beat % 3) + 1;
    const jitter = 0.97 + Math.random() * 0.06;
    this.mixer.play(`chug:${this.beat}`, {
      pan,
      rate: jitter * (0.82 + 0.2 * Math.min(2.2, speed)),
      volume: 0.5 + 0.22 * Math.min(1.8, speed - 0.4),
    });
  }

  joint(speed: number, pan: number): void {
    const v = 0.5 + 0.5 * this.tension;
    const gap = 0.16 / Math.max(0.8, speed);
    const jitter = 0.95 + Math.random() * 0.1;
    this.mixer.play('joint', { pan, volume: v, rate: jitter });
    this.mixer.play('joint', { pan, volume: v * 0.8, rate: jitter * 0.9, delay: gap });
  }
}
