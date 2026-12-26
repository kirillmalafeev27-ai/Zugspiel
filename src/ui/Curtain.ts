import { TOP_CAMERA, type Tile, type ToyEngine } from '../shared/toy3d/engine';
import { ink, paper } from '../shared/toy3d/sheet';
import { MeshBuilder, cottonPuff, mulberry32 } from '../shared/woodKit';
import { balance } from '../config/balance';
import { palette } from '../config/palette';
import { el } from './dom';

interface Puff {
  x: number;
  y: number;
  size: number;
  turn: number;
  spin: number;
  art: number;
  /** когда вылетает, 0..1 */
  wait: number;
}

const smooth = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/**
 * Смена сцен: паровоз выпускает облако ватного пара, оно закрывает экран, а когда расходится —
 * на столе уже другое поле. Пока пар стоит, игра спокойно печёт недостающие картинки.
 */
export class Curtain {
  readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly note: HTMLElement;
  private art: HTMLCanvasElement[] = [];
  private puffs: Puff[] = [];
  private frame = 0;
  private runs = 0;
  private closed = false;
  private noteTimer: ReturnType<typeof setTimeout> | undefined;
  calm = false;

  constructor(waiting: string) {
    this.canvas = el('canvas', { class: 'curtain__steam', attrs: { 'aria-hidden': 'true' } });
    this.note = el('p', { class: 'curtain__note', text: waiting });
    this.root = el('div', { class: 'curtain', attrs: { hidden: '' } }, this.canvas, this.note);
  }

  /** Три крупных ватных клуба: их вид снизу вверх складывается в облако */
  async prepare(engine: ToyEngine, samples: number): Promise<void> {
    const items = [1, 2, 3].map((seed) => {
      const m = new MeshBuilder();
      cottonPuff(m, mulberry32(seed * 17), 0.5, palette.steam);
      return { key: `steam${seed}`, mesh: m, ppu: 230, camera: TOP_CAMERA, shadow: false, exposure: 1.06 };
    });
    const tiles = await engine.bake(items, { samples, minSamples: 5, budgetMs: 160 });
    this.art = [...tiles.values()].map(cut);
  }

  /** Клубы пропали вместе с остальными картинками: пока их не испекут, занавес гладкий */
  forget(): void {
    this.art = [];
  }

  private get size(): { w: number; h: number } {
    return { w: this.root.clientWidth, h: this.root.clientHeight };
  }

  private seed(): void {
    const { w, h } = this.size;
    const step = Math.max(w, h) / 4.6;
    this.puffs = [];
    const cols = Math.ceil(w / step) + 1;
    const rows = Math.ceil(h / step) + 1;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const x = (c + (r % 2 ? 0.5 : 0) - 0.25) * step + (Math.random() - 0.5) * step * 0.4;
        const y = (r - 0.1) * step + (Math.random() - 0.5) * step * 0.4;
        this.puffs.push({
          x,
          y,
          size: step * (2.1 + Math.random() * 0.8),
          turn: Math.random() * 6.28,
          spin: (Math.random() - 0.5) * 0.9,
          art: Math.floor(Math.random() * 3),
          // облако растёт снизу, от трубы
          wait: 0.42 * (1 - Math.min(1, y / h)) + Math.random() * 0.14,
        });
      }
    this.puffs.sort((a, b) => a.wait - b.wait);
  }

  private draw(u: number, leaving: boolean): void {
    const { w, h } = this.size;
    const k = Math.min(1.25, window.devicePixelRatio || 1);
    if (this.canvas.width !== Math.round(w * k) || this.canvas.height !== Math.round(h * k)) {
      this.canvas.width = Math.round(w * k);
      this.canvas.height = Math.round(h * k);
    }
    const g = this.canvas.getContext('2d')!;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, w, h);
    for (const p of this.puffs) {
      const art = this.art[p.art];
      if (!art) continue;
      const t = smooth((u - p.wait) / (1 - 0.56));
      if (t <= 0 && !leaving) continue;
      const scale = leaving ? 1 + t * 0.42 : 0.25 + 0.75 * t;
      const s = p.size * scale;
      g.globalAlpha = leaving ? 1 - t : Math.min(1, t * 2.4);
      g.save();
      g.translate(p.x, p.y + (leaving ? -t * p.size * 0.35 : (1 - t) * p.size * 0.8));
      g.rotate(p.turn + p.spin * (leaving ? 1 + t : t));
      g.drawImage(art, -s / 2, -s / 2, s, s);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  private run(ms: number, leaving: boolean): Promise<void> {
    cancelAnimationFrame(this.frame);
    const mine = ++this.runs;
    return new Promise((resolve) => {
      const t0 = performance.now();
      let settled = false;
      const end = (): void => {
        if (settled) return;
        settled = true;
        // если занавес уже пошёл обратно, старый прогон не рисует поверх нового
        if (mine === this.runs) this.draw(1, leaving);
        resolve();
      };
      const step = (): void => {
        const u = (performance.now() - t0) / ms;
        if (u >= 1) return end();
        this.draw(u, leaving);
        this.frame = requestAnimationFrame(step);
      };
      step();
      // скрытая вкладка кадров не даёт, а игра ждать не должна
      setTimeout(end, ms + 400);
    });
  }

  /** Закрыть экран паром */
  async cover(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.root.hidden = false;
    this.root.classList.remove('is-solid', 'is-long', 'is-leaving');
    this.noteTimer = setTimeout(() => this.root.classList.add('is-long'), balance.ui.steamInMs + 500);
    if (this.calm || !this.art.length) {
      this.root.classList.add('is-plain');
      void this.root.offsetWidth;
      this.root.classList.add('is-solid');
      await new Promise((r) => setTimeout(r, 180));
      return;
    }
    this.root.classList.remove('is-plain');
    this.seed();
    await this.run(balance.ui.steamInMs, false);
    this.root.classList.add('is-solid');
    await new Promise((r) => setTimeout(r, 60));
  }

  /** Пар расходится. Ждать конца не нужно: под ним уже всё готово. */
  async clear(): Promise<void> {
    if (!this.closed) return;
    this.closed = false;
    clearTimeout(this.noteTimer);
    this.root.classList.remove('is-solid', 'is-long');
    // пар ещё тает, а играть уже можно
    this.root.classList.add('is-leaving');
    if (this.root.classList.contains('is-plain')) await new Promise((r) => setTimeout(r, 200));
    else await this.run(balance.ui.steamOutMs, true);
    if (!this.closed) this.root.hidden = true;
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.noteTimer);
  }
}

/** Вырезать предмет в квадратную канву с началом координат в середине */
function cut(t: Tile): HTMLCanvasElement {
  const r = Math.ceil(Math.max(t.ox, t.w - t.ox, t.oy, t.h - t.oy));
  const c = paper(r * 2, r * 2);
  ink(c).drawImage(t.page, t.x, t.y, t.w, t.h, r - t.ox, r - t.oy, t.w, t.h);
  return c;
}
