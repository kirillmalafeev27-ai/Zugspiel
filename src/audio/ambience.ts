import type { Mixer } from '../shared/audio/mixer';

/** [доля, ступень в полутонах от до] — четыре короткие фразы музыкальной шкатулки (план 10.4) */
type Phrase = readonly (readonly [number, number])[];
const phrases: readonly Phrase[] = [
  [
    [0, 7],
    [1, 12],
    [1.5, 14],
    [2, 16],
    [3, 12],
    [4, 14],
    [4.5, 12],
    [5, 9],
    [6, 7],
    [0, 0],
    [3, 4],
    [6, 0],
  ],
  [
    [0, 9],
    [1, 12],
    [2, 16],
    [2.5, 14],
    [3, 12],
    [4, 11],
    [5, 7],
    [6, 14],
    [0, 5],
    [3, 5],
    [4, 7],
  ],
  [
    [0, 16],
    [0.5, 19],
    [1, 16],
    [2, 14],
    [2.5, 16],
    [3, 14],
    [4, 12],
    [5, 9],
    [6, 7],
    [0, 0],
    [2, 7],
    [4, 5],
    [6, 4],
  ],
  [
    [0, 9],
    [0.5, 11],
    [1, 12],
    [2, 7],
    [3, 9],
    [3.5, 7],
    [4, 4],
    [5, 2],
    [6, 0],
    [0, 5],
    [3, 7],
    [6, -5],
  ],
];
const BEAT = 0.62;
const REST = 7;

/**
 * Тихая комната: маятник часов, потрескивание печки и едва слышная шкатулка. Ноты ставятся чуть
 * вперёд по часам AudioContext — музыка не спотыкается, даже если кадры идут неровно.
 */
export class Ambience {
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextTick = 0;
  private tock = 0;
  private nextPhrase = 0;
  private phrase = 0;
  private nextEmber = 0;

  constructor(private readonly mixer: Mixer) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.plan(), 220);
  }

  private plan(): void {
    const { mixer } = this;
    if (!mixer.live) return;
    const { now } = mixer;
    // после сна вкладки не навёрстываем пропущенное
    if (this.nextTick < now - 1) this.nextTick = now + 0.2;
    if (this.nextPhrase < now - 1) this.nextPhrase = now + 2.5;
    while (this.nextTick < now + 0.5) {
      mixer.play(`clock:${this.tock}`, {
        bus: 'ambient',
        volume: 0.42,
        pan: -0.55,
        delay: this.nextTick - now,
        soften: 2600,
      });
      this.tock = 1 - this.tock;
      this.nextTick += 1;
    }
    if (this.nextPhrase < now + 0.5) {
      const p = phrases[this.phrase]!;
      this.phrase = (this.phrase + 1) % phrases.length;
      const at = this.nextPhrase - now;
      for (const [beat, step] of p)
        mixer.play('comb', {
          bus: 'ambient',
          volume: 0.34 + Math.random() * 0.08,
          pan: 0.45,
          rate: 2 ** (step / 12) * (1 + (Math.random() - 0.5) * 0.002),
          // пружина кончается: к концу фразы шкатулка чуть замедляется
          delay: at + beat * BEAT * (1 + beat * 0.012),
          soften: 5200,
        });
      this.nextPhrase += 8 * BEAT + (this.phrase === 0 ? REST * 2.4 : REST * 0.35);
    }
    if (this.nextEmber < now) {
      mixer.play('ember', {
        bus: 'ambient',
        volume: 0.5 + Math.random() * 0.4,
        pan: 0.7,
        rate: 0.8 + Math.random() * 0.5,
      });
      this.nextEmber = now + 2 + Math.random() * 6;
    }
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
