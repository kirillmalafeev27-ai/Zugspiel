import { UI_PX, skinMesh, type Skin } from '../art/recipes/ui';
import { TOP_CAMERA, type BakeItem, type Tile, type ToyEngine } from '../shared/toy3d/engine';

/** Свет для досок интерфейса: чуть тише, чем на столе, — текст на них важнее блеска */
const EXPOSURE = 0.86;
/** Сколько досок помнить: каждый новый размер окна — новые доски, и без предела они копились бы вечно */
const KEEP = 90;

interface Baked {
  body: Tile;
  shade: Tile | undefined;
}

/**
 * Деревянные доски под DOM-элементами. У элемента с `data-skin="…"` меряется настоящий размер, под
 * него мини-рендер снимает доску пиксель в пиксель — фаски и волокна никогда не тянутся.
 * Пока доска печётся (или если рендер недоступен), работает запасной фон из CSS.
 */
export class Skins {
  private readonly cache = new Map<string, Baked>();
  private queue: Promise<void> = Promise.resolve();
  samples = 14;

  constructor(
    private readonly engine: ToyEngine,
    private readonly dpr: () => number,
  ) {}

  /** Одеть всё, что внутри `root`, и сам `root`. Можно звать повторно: одетое по размеру не трогается. */
  dress(...roots: HTMLElement[]): Promise<void> {
    this.queue = this.queue
      .then(() => this.work(roots))
      .catch((e: unknown) => console.warn('Скины не испеклись', e));
    return this.queue;
  }

  private async work(roots: HTMLElement[]): Promise<void> {
    const dpr = this.dpr();
    const todo: { el: HTMLElement; skin: Skin; key: string }[] = [];
    const bake = new Map<string, BakeItem>();
    for (const root of roots) {
      const list = [...root.querySelectorAll<HTMLElement>('[data-skin]')];
      if (root.dataset.skin) list.unshift(root);
      for (const el of list) {
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        if (w < 4 || h < 4) continue;
        const names = [el.dataset.skin!, ...(el.dataset.skinAlt?.split(' ') ?? [])] as Skin[];
        for (const skin of names) {
          const key = `${skin}:${w}x${h}@${dpr}`;
          if (el.dataset[flag(skin)] === key) continue;
          todo.push({ el, skin, key });
          if (!this.cache.has(key) && !bake.has(key))
            bake.set(key, {
              key,
              mesh: skinMesh(skin, w / UI_PX, h / UI_PX),
              ppu: UI_PX * dpr,
              camera: TOP_CAMERA,
              shadow: true,
              exposure: EXPOSURE,
            });
        }
      }
    }
    if (bake.size) {
      const tiles = await this.engine.bake([...bake.values()], {
        samples: this.samples,
        minSamples: 6,
        budgetMs: 220,
      });
      for (const key of bake.keys())
        this.cache.set(key, { body: tiles.get(key)!, shade: tiles.get(`${key}:shadow`) });
    }
    for (const { el, skin, key } of todo) {
      const baked = this.cache.get(key)!;
      this.wear(el, skin, key, baked, dpr);
      // только что надетая — в конец очереди на выброс
      this.cache.delete(key);
      this.cache.set(key, baked);
    }
    for (const key of [...this.cache.keys()].slice(0, -KEEP)) this.cache.delete(key);
  }

  private wear(el: HTMLElement, skin: Skin, key: string, baked: Baked, dpr: number): void {
    el.querySelectorAll(`:scope > .skin[data-of="${skin}"]`).forEach((n) => n.remove());
    const alt = el.dataset.skin !== skin;
    const parts = [
      baked.shade && !alt ? layer(baked.shade, 'skin skin--shade', dpr) : null,
      layer(baked.body, `skin${alt ? ' skin--alt' : ''}`, dpr),
    ];
    const shown = parts.filter((p): p is HTMLCanvasElement => p !== null);
    for (const c of shown) c.dataset.of = skin;
    const last = [...el.querySelectorAll(':scope > .skin')].pop();
    if (last) last.after(...shown);
    else el.prepend(...shown);
    el.dataset[flag(skin)] = key;
    el.classList.add('has-skin');
  }
}

const flag = (skin: Skin): string => `worn${skin.replace(/[^a-z]/g, '')}`;

/** Канва с доской: стоит так, чтобы середина доски совпала с серединой элемента */
function layer(t: Tile, className: string, dpr: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.className = className;
  c.width = t.w;
  c.height = t.h;
  c.getContext('2d')!.drawImage(t.page, t.x, t.y, t.w, t.h, 0, 0, t.w, t.h);
  // тени пекутся вполовину мельче — экранный размер считается из плотности самого тайла
  const k = (UI_PX * dpr) / t.ppu / dpr;
  c.style.width = `${t.w * k}px`;
  c.style.height = `${t.h * k}px`;
  c.style.left = `calc(50% - ${t.ox * k}px)`;
  c.style.top = `calc(50% - ${t.oy * k}px)`;
  c.setAttribute('aria-hidden', 'true');
  return c;
}

/** Картинка предмета для DOM; тень подкладывается сразу */
export function pictureOf(
  tile: Tile,
  shade: Tile | undefined,
  dpr: number,
  cssPerUnit?: number,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const k = shade ? tile.ppu / shade.ppu : 1;
  const x0 = shade ? Math.min(0, tile.ox - shade.ox * k) : 0;
  const y0 = shade ? Math.min(0, tile.oy - shade.oy * k) : 0;
  const x1 = shade ? Math.max(tile.w, tile.ox - shade.ox * k + shade.w * k) : tile.w;
  const y1 = shade ? Math.max(tile.h, tile.oy - shade.oy * k + shade.h * k) : tile.h;
  c.width = Math.ceil(x1 - x0);
  c.height = Math.ceil(y1 - y0);
  const g = c.getContext('2d')!;
  if (shade)
    g.drawImage(
      shade.page,
      shade.x,
      shade.y,
      shade.w,
      shade.h,
      tile.ox - shade.ox * k - x0,
      tile.oy - shade.oy * k - y0,
      shade.w * k,
      shade.h * k,
    );
  g.drawImage(tile.page, tile.x, tile.y, tile.w, tile.h, -x0, -y0, tile.w, tile.h);
  const s = (cssPerUnit ?? tile.ppu / dpr) / tile.ppu;
  c.style.width = `${c.width * s}px`;
  c.style.height = `${c.height * s}px`;
  // где в картинке начало координат предмета — им она ставится на место
  c.dataset.ox = String((tile.ox - x0) * s);
  c.dataset.oy = String((tile.oy - y0) * s);
  c.className = 'toy';
  c.setAttribute('aria-hidden', 'true');
  return c;
}
