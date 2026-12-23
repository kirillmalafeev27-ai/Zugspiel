/** Крошечные твины со своими часами: на паузе стоят вместе с миром, ввод не блокируют никогда. */
export type Ease = (u: number) => number;

export const ease = {
  linear: (u) => u,
  in: (u) => u * u,
  out: (u) => 1 - (1 - u) * (1 - u),
  outCubic: (u) => 1 - Math.pow(1 - u, 3),
  inOut: (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2),
  outBack: (u) => 1 + 2.7 * Math.pow(u - 1, 3) + 1.7 * Math.pow(u - 1, 2),
  /** деревяшка упала и подпрыгнула дважды */
  drop: (u) => {
    if (u < 0.5) return 4 * u * u;
    if (u < 0.8) return 1 - 0.16 * (1 - Math.pow((u - 0.65) / 0.15, 2));
    return 1 - 0.04 * (1 - Math.pow((u - 0.9) / 0.1, 2));
  },
} satisfies Record<string, Ease>;

interface Job {
  key?: string;
  delay: number;
  ms: number;
  t: number;
  ease: Ease;
  step: (u: number) => void;
  done?: () => void;
}

export interface TweenOptions {
  delay?: number;
  ease?: Ease;
  done?: () => void;
  /** новый твин с тем же ключом отменяет старый */
  key?: string;
}

export class Animator {
  private jobs: Job[] = [];

  run(
    ms: number,
    step: (u: number) => void,
    { delay = 0, ease: e = ease.out, done, key }: TweenOptions = {},
  ): void {
    if (key) this.cancel(key);
    this.jobs.push({ key, delay, ms: Math.max(1, ms), t: 0, ease: e, step, done });
    if (delay <= 0) step(e(0));
  }

  after(ms: number, done: () => void, key?: string): void {
    this.run(1, () => undefined, { delay: ms, done, key });
  }

  cancel(key: string): void {
    this.jobs = this.jobs.filter((j) => j.key !== key);
  }

  update(dt: number): void {
    // шаги могут добавлять новые твины — обходим снимок
    for (const j of [...this.jobs]) {
      if (!this.jobs.includes(j)) continue;
      if (j.delay > 0) {
        j.delay -= dt;
        if (j.delay > 0) continue;
        j.t = -j.delay;
      } else j.t += dt;
      const u = Math.min(1, j.t / j.ms);
      j.step(j.ease(u));
      if (u >= 1) {
        this.jobs = this.jobs.filter((x) => x !== j);
        j.done?.();
      }
    }
  }

  clear(): void {
    this.jobs = [];
  }
}
