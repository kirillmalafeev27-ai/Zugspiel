import { balance } from '../config/balance';

/** Следит за средним FPS: три секунды подряд ниже порога — один раз за сессию просит снизить качество (план 13.6.4) */
export class QualityWatch {
  private bad = 0;
  private window: number[] = [];
  private sum = 0;
  private fired = false;
  /** последнее среднее — для отладочной панели */
  fps = 60;

  constructor(private readonly onLow: () => void) {}

  frame(deltaMs: number): void {
    // вкладка просыпается длинным кадром — это не тормоза
    if (deltaMs > 400) {
      this.reset();
      return;
    }
    this.window.push(deltaMs);
    this.sum += deltaMs;
    while (this.sum > 1000 && this.window.length > 1) this.sum -= this.window.shift()!;
    this.fps = (1000 * this.window.length) / Math.max(1, this.sum);
    this.bad = this.fps < balance.quality.lowFps && this.sum > 500 ? this.bad + deltaMs : 0;
    if (this.bad >= balance.quality.lowFpsHoldMs && !this.fired) {
      this.fired = true;
      this.onLow();
    }
  }

  reset(): void {
    this.bad = 0;
    this.sum = 0;
    this.window = [];
  }
}
