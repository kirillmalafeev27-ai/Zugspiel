/**
 * Маленький синтезатор серии: звуки считаются числами в массив, без WebAudio и без файлов.
 * Так их можно проверить тестом, а в игре они просто проигрываются готовыми.
 */
export const RATE = 44100;

export type Wave = (t: number, u: number) => number;

const TAU = Math.PI * 2;
export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
/** плавная ступенька */
export const smooth = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
/** затухание: через `d` секунд громкость падает в `e` раз */
export const decay = (t: number, d: number): number => Math.exp(-t / d);
/** атака и спад без щелчков */
export const hump = (u: number, rise: number, fall: number): number =>
  smooth(u / rise) * smooth((1 - u) / fall);

/** Полосовой фильтр с подвижной частотой (SVF в форме трапеций): не взрывается при быстрых сменах */
export class Filter {
  private a = 0;
  private b = 0;
  low = 0;
  band = 0;
  high = 0;
  run(x: number, freq: number, q: number): this {
    const g = Math.tan((Math.PI * Math.min(freq, RATE * 0.45)) / RATE);
    const k = 1 / q;
    const h = 1 / (1 + g * (g + k));
    const v3 = x - this.b;
    const v1 = h * (this.a + g * v3);
    const v2 = this.b + g * v1;
    this.a = 2 * v1 - this.a;
    this.b = 2 * v2 - this.b;
    this.low = v2;
    this.band = v1 * k;
    this.high = x - k * v1 - v2;
    return this;
  }
}

export interface NoiseOptions {
  /** какая часть спектра остаётся */
  pass: 'low' | 'band' | 'high';
  /** частота среза по ходу звука: u — 0..1 */
  freq: number | ((u: number) => number);
  q?: number;
}

/** Лента: на неё накладываются голоса, потом она выравнивается по громкости */
export class Tape {
  readonly data: Float32Array<ArrayBuffer>;
  private seed: number;

  constructor(
    readonly seconds: number,
    seed = 1,
  ) {
    this.data = new Float32Array(Math.ceil(seconds * RATE));
    this.seed = seed >>> 0 || 1;
  }

  /** Случайное число этой ленты: звук каждый раз один и тот же */
  rand(): number {
    // xorshift32
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x >>> 0;
    return this.seed / 4294967296;
  }

  /** Наложить голос с `from` на `dur` секунд; `u` идёт 0..1. Конец всегда мягкий: обрыв волны — это щелчок */
  add(from: number, dur: number, f: Wave): this {
    const i0 = Math.max(0, Math.round(from * RATE));
    const n = Math.min(this.data.length - i0, Math.round(dur * RATE));
    const release = Math.max(1, Math.min(n * 0.15, 0.012 * RATE));
    for (let i = 0; i < n; i++) this.data[i0 + i]! += f(i / RATE, i / n) * Math.min(1, (n - i) / release);
    return this;
  }

  /** Тон с подвижной частотой: фаза копится, поэтому глиссандо чистое */
  tone(
    from: number,
    dur: number,
    freq: number | Wave,
    amp: number | Wave,
    shape: (phase: number) => number = Math.sin,
  ): this {
    let phase = 0;
    return this.add(from, dur, (t, u) => {
      phase += (TAU * (typeof freq === 'number' ? freq : freq(t, u))) / RATE;
      return shape(phase) * (typeof amp === 'number' ? amp : amp(t, u));
    });
  }

  noise(from: number, dur: number, o: NoiseOptions, amp: number | Wave): this {
    const f = new Filter();
    const q = o.q ?? 0.8;
    return this.add(from, dur, (t, u) => {
      const v = f.run(this.rand() * 2 - 1, typeof o.freq === 'number' ? o.freq : o.freq(u), q)[o.pass];
      return v * (typeof amp === 'number' ? amp : amp(t, u));
    });
  }

  /**
   * Удар по дереву. Брусок звучит несколькими быстро гаснущими собственными частотами, которые
   * не складываются в ноту, плюс короткий щелчок касания.
   */
  knock(at: number, f: number, gain = 1, o: { ring?: number; click?: number } = {}): this {
    const ring = o.ring ?? 1;
    const modes = [
      [1, 1, 0.062],
      [1.57, 0.55, 0.043],
      [2.31, 0.42, 0.03],
      [3.05, 0.26, 0.021],
      [4.4, 0.16, 0.012],
    ] as const;
    for (const [k, a, d] of modes) {
      const detune = 1 + (this.rand() - 0.5) * 0.03;
      const life = d * ring;
      this.tone(at, life * 7, f * k * detune, (t) => gain * a * 0.5 * decay(t, life) * clamp01(t / 0.0006));
    }
    const click = o.click ?? 0.5;
    if (click > 0)
      this.noise(at, 0.012, { pass: 'high', freq: 1800 }, (t) => gain * click * decay(t, 0.0022));
    return this;
  }

  /** Металл: колокольчик или станционный колокол */
  bell(at: number, f: number, life: number, gain = 1, kind: 'glock' | 'bronze' = 'glock'): this {
    const partials =
      kind === 'glock'
        ? ([
            [1, 1, 1],
            [2.756, 0.32, 0.45],
            [5.404, 0.14, 0.22],
          ] as const)
        : ([
            [0.5, 0.35, 1.2],
            [1, 1, 1],
            [1.19, 0.5, 0.8],
            [1.5, 0.32, 0.65],
            [2, 0.5, 0.5],
            [2.52, 0.24, 0.36],
            [3.02, 0.16, 0.26],
            [4.1, 0.1, 0.16],
          ] as const);
    for (const [k, a, d] of partials) {
      if (f * k > RATE * 0.42) continue;
      const l = life * d;
      this.tone(
        at,
        Math.min(l * 6, this.seconds - at),
        f * k,
        (t) => gain * a * 0.45 * decay(t, l) * clamp01(t / 0.0012),
      );
    }
    return this.noise(at, 0.01, { pass: 'high', freq: 5200 }, (t) => gain * 0.18 * decay(t, 0.002));
  }

  /** Мягкий перегруз: пики скругляются, а не режутся */
  warm(drive: number): this {
    const k = Math.tanh(drive);
    for (let i = 0; i < this.data.length; i++) this.data[i] = Math.tanh(this.data[i]! * drive) / k;
    return this;
  }

  /** Выровнять по пику и погасить хвост, чтобы звук не обрывался щелчком */
  master(peak: number, tail = 0.02): this {
    let max = 1e-6;
    for (const v of this.data) max = Math.max(max, Math.abs(v));
    const k = peak / max;
    const n = this.data.length;
    const fade = Math.max(1, Math.round(tail * RATE));
    for (let i = 0; i < n; i++) this.data[i]! *= k * Math.min(1, (n - 1 - i) / fade);
    return this;
  }
}

/** Мягкая треугольная волна с приглушёнными верхами */
export const reed = (p: number): number =>
  Math.sin(p) + Math.sin(p * 2) * 0.42 + Math.sin(p * 3) * 0.2 + Math.sin(p * 4) * 0.08;
/** Гнусавый «голосок» игрушечного человечка */
export const squeak = (p: number): number =>
  Math.sin(p) + Math.sin(p * 2) * 0.5 + Math.sin(p * 3) * 0.34 + Math.sin(p * 5) * 0.12;
