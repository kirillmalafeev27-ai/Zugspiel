import Phaser from 'phaser';
import { MeshBuilder } from '../shared/toy3d/mesh';
import { ToyEngine, type BakeItem, type BakeOptions, type Tile } from '../shared/toy3d/engine';

/** Сторона клетки мира в виртуальных единицах (план 13.5.1) */
export const UNIT = 128;

interface Entry {
  texture: string;
  frame: string;
  tile: Tile;
}

/**
 * Запекает рецепты в текстуры Phaser. Ключ — строка из manifest.ts; у каждой картинки известно,
 * где в ней начало координат модели, поэтому спрайты ставятся сразу «ногами на клетку».
 */
export class ArtFactory {
  private readonly entries = new Map<string, Entry>();
  private readonly overrides = new Map<string, HTMLImageElement>();
  private pages = 0;

  constructor(
    private readonly textures: Phaser.Textures.TextureManager,
    readonly engine: ToyEngine,
  ) {}

  /** Подменить процедурную картинку готовой (план 7.3.2) */
  override(key: string, image: HTMLImageElement): void {
    this.overrides.set(key, image);
  }

  async bake(
    items: readonly Omit<BakeItem, 'ppu'>[],
    ppu: number,
    opt: BakeOptions & { scale?: number } = {},
  ): Promise<void> {
    const list = items.map((i) => ({ ...i, ppu: Math.round(ppu * (opt.scale ?? 1)) }));
    await this.bakeAs(list, opt);
  }

  /** То же, но плотность у каждого предмета своя */
  async bakeAs(items: readonly BakeItem[], opt: BakeOptions = {}): Promise<void> {
    const tiles = await this.engine.bake(items, opt);
    const pages = new Map<HTMLCanvasElement, string>();
    for (const [key, tile] of tiles) {
      let texture = pages.get(tile.page);
      if (!texture) {
        texture = `toy-page-${this.pages++}`;
        this.textures.addCanvas(texture, tile.page);
        pages.set(tile.page, texture);
      }
      this.drop(key);
      const picture = this.overrides.get(key);
      if (picture) tile.page.getContext('2d')!.clearRect(tile.x, tile.y, tile.w, tile.h);
      if (picture) tile.page.getContext('2d')!.drawImage(picture, tile.x, tile.y, tile.w, tile.h);
      const frame = this.textures.get(texture).add(key, 0, tile.x, tile.y, tile.w, tile.h);
      if (!frame) throw new Error(`Кадр ${key} не создался`);
      this.entries.set(key, { texture, frame: key, tile });
    }
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  tile(key: string): Tile {
    return this.entry(key).tile;
  }

  /** Поставить картинку так, чтобы начало координат модели попало в (x, y) мира */
  image(scene: Phaser.Scene, key: string, x = 0, y = 0): Phaser.GameObjects.Image {
    const e = this.entry(key);
    return this.dress(scene.make.image({ x, y, key: e.texture, frame: e.frame, add: false }), key);
  }

  /** Сменить картинку у готового спрайта: начало координат и масштаб подстроятся */
  dress(image: Phaser.GameObjects.Image, key: string): Phaser.GameObjects.Image {
    const { texture, frame, tile } = this.entry(key);
    image.setTexture(texture, frame);
    image.setDisplayOrigin(tile.ox, tile.oy);
    image.setScale(UNIT / tile.ppu);
    return image;
  }

  /** Срезать низ картинки: виден только верх до `y` клеток экрана от начала координат; null — вся */
  trim(image: Phaser.GameObjects.Image, key: string, y: number | null): void {
    const { tile } = this.entry(key);
    if (y === null) image.setCrop();
    else image.setCrop(0, 0, tile.w, Math.min(tile.h, tile.oy + y * tile.ppu));
  }

  /** Картинка для DOM: отдельная канва с одним предметом */
  picture(key: string, { shadow = false } = {}): HTMLCanvasElement {
    const { tile } = this.entry(key);
    const c = document.createElement('canvas');
    c.width = tile.w;
    c.height = tile.h;
    const g = c.getContext('2d')!;
    const under = shadow ? this.entries.get(`${key}:shadow`)?.tile : undefined;
    if (under) {
      const k = tile.ppu / under.ppu;
      g.drawImage(
        under.page,
        under.x,
        under.y,
        under.w,
        under.h,
        tile.ox - under.ox * k,
        tile.oy - under.oy * k,
        under.w * k,
        under.h * k,
      );
    }
    g.drawImage(tile.page, tile.x, tile.y, tile.w, tile.h, 0, 0, tile.w, tile.h);
    return c;
  }

  private entry(key: string): Entry {
    const e = this.entries.get(key);
    if (!e) throw new Error(`Нет картинки ${key}`);
    return e;
  }

  /** Забыть старую картинку; лист удаляется, когда на нём не осталось ни одной */
  private drop(key: string): void {
    const old = this.entries.get(key);
    if (!old) return;
    this.entries.delete(key);
    for (const e of this.entries.values()) if (e.texture === old.texture) return;
    // лист может ещё держать спрайт прошлой сцены — удаляем после того, как она разберётся
    this.stale.push(old.texture);
  }
  private readonly stale: string[] = [];

  /** Удалить листы, на которых не осталось нужных картинок. Звать, когда спрайты уже пересозданы. */
  sweep(): void {
    for (const t of this.stale.splice(0)) if (this.textures.exists(t)) this.textures.remove(t);
  }

  /** Подробность моделей под размер клетки в пикселях */
  static setDetail(ppu: number): void {
    MeshBuilder.detail = ppu >= 150 ? 1 : ppu >= 110 ? 0.82 : 0.66;
  }

  destroy(): void {
    const all = new Set([...this.entries.values()].map((e) => e.texture));
    for (const t of all) if (this.textures.exists(t)) this.textures.remove(t);
    this.sweep();
    this.entries.clear();
    this.engine.destroy();
  }
}
