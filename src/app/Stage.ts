import Phaser from 'phaser';
import { Workshop, type ArtNeed, type CellRect } from '../art/Workshop';
import { balance } from '../config/balance';
import { palette } from '../config/palette';
import type { Level } from '../core/board';
import type { SfxLang } from '../i18n/sfx.de';
import { orient } from '../render/orientation';
import { ensureSoftTextures } from '../render/softTextures';
import { GameScene, frameOf, tableOf, type CssRect, type Viewport } from '../scenes/GameScene';
import { awake } from '../shared/toy3d/awake';
import type { ToyEngine } from '../shared/toy3d/engine';

export interface StageSize {
  w: number;
  h: number;
  /** поле лежит на боку: паровоз едет слева направо */
  landscape: boolean;
  /** куда встаёт поле в раунде и в заставке меню */
  field: CssRect;
  menuField: CssRect;
}

/**
 * Канва Phaser и мастерская картинок. Знает размеры и чёткость; что показывать и когда — решает App.
 */
export class Stage {
  readonly shop: Workshop;
  private size!: StageSize;
  private readonly watchers: (() => void)[] = [];

  private constructor(
    readonly game: Phaser.Game,
    readonly scene: GameScene,
    readonly engine: ToyEngine,
  ) {
    this.shop = new Workshop(game.textures, engine);
    engine.onWake = () => this.refresh();
  }

  static async create(parent: HTMLElement, engine: ToyEngine, size: StageSize, low: boolean): Promise<Stage> {
    const scene = new GameScene();
    const dpr = Stage.dprOf(low);
    const game = new Phaser.Game({
      type: Phaser.WEBGL,
      parent,
      width: Math.round(size.w * dpr),
      height: Math.round(size.h * dpr),
      scale: { mode: Phaser.Scale.NONE, zoom: 1 / dpr },
      backgroundColor: palette.backdrop,
      banner: false,
      audio: { noAudio: true },
      // касания канва слушает сама: Phaser помнит её границы и ошибается, когда страница сдвинулась
      input: { mouse: false, touch: false, keyboard: false, gamepad: false, windowEvents: false },
      // всё на сцене — картинки с готовыми мягкими краями: сглаживать канву незачем, а на экране
      // планшета это ещё десятки мегабайт видеопамяти
      render: { powerPreference: 'high-performance', antialiasGL: false },
      scene: [scene],
    });
    await new Promise<void>((resolve) => {
      if (scene.sys?.isActive()) resolve();
      else game.events.once(Phaser.Core.Events.READY, () => setTimeout(resolve, 0));
    });
    while (!scene.sys?.isActive()) await new Promise((r) => setTimeout(r, 16));
    const { canvas } = game;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || !e.isPrimary) return;
      const r = canvas.getBoundingClientRect();
      scene.tap(
        ((e.clientX - r.left) / r.width) * canvas.width,
        ((e.clientY - r.top) / r.height) * canvas.height,
      );
    });
    const stage = new Stage(game, scene, engine);
    stage.setSize(size, low);
    return stage;
  }

  private static dprOf(low: boolean): number {
    const { quality } = balance;
    return Math.min(window.devicePixelRatio || 1, low ? quality.lowDpr : quality.maxDpr);
  }

  /** Потерян любой из двух контекстов WebGL */
  onLost(f: () => void): void {
    for (const c of [this.game.canvas, this.engine.canvas]) {
      c.addEventListener('webglcontextlost', f);
      this.watchers.push(() => c.removeEventListener('webglcontextlost', f));
    }
  }

  private get renderer(): Phaser.Renderer.WebGL.WebGLRenderer {
    return this.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
  }

  /** Дождаться, пока видеокарта снова рисует, и вернуть ей картинки. Не проснулась в срок — ошибка. */
  async wake(): Promise<void> {
    await this.engine.pulse();
    await awake(() => this.renderer.contextLost);
    this.refresh();
  }

  /** Отдать видеокарте все картинки ещё раз: пока она молчала, они могли до неё не дойти */
  private refresh(): void {
    const { list } = this.game.textures as unknown as { list: Record<string, Phaser.Textures.Texture> };
    for (const { source } of Object.values(list))
      for (const s of source)
        // поезд и так рисуется каждый кадр
        if (s.isCanvas && (s.image as unknown) !== this.engine.canvas) s.update();
  }

  /** Картинки пропали: мягкие пятна рисуются тут же, остальное мастерская испечёт в следующий раз */
  forget(): void {
    ensureSoftTextures(this.game.textures, true);
    this.shop.forget();
  }

  private viewOf(size: StageSize, menu: boolean, low: boolean): Viewport {
    return {
      w: size.w,
      h: size.h,
      dpr: Stage.dprOf(low),
      field: menu ? size.menuField : size.field,
      landscape: size.landscape,
    };
  }

  private menu = false;
  /** Меню и раунд ставят поле по-разному */
  frame(menu: boolean, low: boolean): void {
    this.menu = menu;
    this.scene.setViewport(this.viewOf(this.size, menu, low));
  }

  setSize(size: StageSize, low: boolean): void {
    this.size = size;
    const dpr = Stage.dprOf(low);
    const w = Math.max(1, Math.round(size.w * dpr));
    const h = Math.max(1, Math.round(size.h * dpr));
    this.game.scale.setZoom(1 / dpr);
    if (this.game.scale.width !== w || this.game.scale.height !== h) this.game.scale.resize(w, h);
    // дробный DPR: канва обязана закрывать экран ровно, без просвета у края
    Object.assign(this.game.canvas.style, { width: `${size.w}px`, height: `${size.h}px` });
    this.frame(this.menu, low);
  }

  /** Что должно быть испечено, чтобы показать этот уровень при нынешнем размере экрана */
  need(level: Level, words: SfxLang, low: boolean): ArtNeed {
    const { quality, field } = balance;
    const o = orient(field, this.size.landscape);
    const round = this.viewOf(this.size, false, low);
    const menu = this.viewOf(this.size, true, low);
    const cell = frameOf(round, o).cell * round.dpr;
    let ppu = Math.round(Math.min(cell, low ? quality.texelsPerCellLow : quality.maxTexelsPerCell));
    // на «быстро» перешли посреди игры: подробные картинки уже есть, печь их заново незачем
    if (low && this.shop.density > ppu) ppu = this.shop.density;
    return { ppu, o, level, table: union(tableOf(round, o), tableOf(menu, o)), words, low };
  }

  /** Заметна ли будет перепечка: сменилась ориентация или чёткость */
  isBig(need: ArtNeed): boolean {
    return this.shop.density > 0 && this.shop.isStale(need);
  }

  async bake(need: ArtNeed, onProgress?: (u: number) => void): Promise<void> {
    await this.shop.prepare(need, onProgress);
    this.scene.install(this.shop.art, this.shop.models);
    this.scene.artPpu = this.shop.density;
    this.scene.table = this.shop.table;
  }

  destroy(): void {
    this.watchers.forEach((f) => f());
    this.scene.tearDown();
    this.shop.destroy();
    // Phaser бросает свой контекст WebGL сборщику мусора, а их на страницу — считаные
    const { canvas, events } = this.game;
    events.once(Phaser.Core.Events.DESTROY, () =>
      setTimeout(() => canvas.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext()),
    );
    this.game.destroy(true);
  }
}

function union(a: CellRect, b: CellRect): CellRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}
