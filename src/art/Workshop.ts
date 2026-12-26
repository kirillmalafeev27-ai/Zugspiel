import type Phaser from 'phaser';
import { balance } from '../config/balance';
import type { Level } from '../core/board';
import { sfx, sfxIds, type SfxLang } from '../i18n/sfx.de';
import type { Orientation } from '../render/orientation';
import { TrainModels } from '../render/TrainView';
import type { BakeItem, BakeOptions, ToyEngine } from '../shared/toy3d/engine';
import { ArtFactory } from './ArtFactory';
import {
  commonRecipes,
  levelRecipes,
  orientedRecipes,
  particleRecipes,
  propRecipes,
  tableRecipe,
} from './manifest';
import { DIGIT_SIZE, WORD_SIZE, wordItem } from './words';

export interface CellRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ArtNeed {
  /** текселей на клетку */
  ppu: number;
  o: Orientation;
  level: Level;
  /** видимая часть стола, в клетках */
  table: CellRect;
  words: SfxLang;
  low: boolean;
}

/** Стол дальше от взгляда — ему хватает меньшей чёткости */
const TABLE_SCALE = 0.6;

interface Batch {
  items: () => BakeItem[];
  weight: number;
}

const covers = (a: CellRect | null, b: CellRect): boolean =>
  !!a &&
  a.x <= b.x + 1e-3 &&
  a.y <= b.y + 1e-3 &&
  a.x + a.w >= b.x + b.w - 1e-3 &&
  a.y + a.h >= b.y + b.h - 1e-3;

/**
 * Мастерская: помнит, что уже испечено, и допекает только недостающее — при новом поле, повороте
 * экрана или заметной смене размера.
 */
export class Workshop {
  readonly art: ArtFactory;
  models!: TrainModels;
  private ppu = 0;
  private landscape: boolean | null = null;
  private level = '';
  private words: SfxLang | null = null;
  /** испечённый кусок стола, в клетках */
  table: CellRect | null = null;
  private modelsPpu = 0;
  /** только для тестов: сколько проходов света делать */
  samples: number | null = null;

  constructor(
    textures: Phaser.Textures.TextureManager,
    readonly engine: ToyEngine,
  ) {
    this.art = new ArtFactory(textures, engine);
  }

  get density(): number {
    return this.ppu;
  }

  /** Нужно ли что-нибудь допечь */
  ready(need: ArtNeed): boolean {
    return this.plan(need).length === 0 && this.modelsPpu > 0;
  }

  /** Печь придётся почти всё: сменилась ориентация или заметно — размер клетки */
  isStale(need: ArtNeed): boolean {
    return !this.sharp(need.ppu) || this.landscape !== need.o.landscape;
  }

  /** Картинки пропали: в следующий раз испечь всё. Модели поезда движок вернёт сам. */
  forget(): void {
    this.ppu = 0;
    this.landscape = null;
    this.level = '';
    this.words = null;
    this.table = null;
  }

  private sharp(ppu: number): boolean {
    const k = ppu / (this.ppu || 1);
    return k < balance.view.rebakeRatio && k > 1 / balance.view.rebakeRatio;
  }

  private plan(need: ArtNeed): Batch[] {
    const out: Batch[] = [];
    const all = !this.ppu || !this.sharp(need.ppu);
    const ppu = all ? need.ppu : this.ppu;
    const at =
      (k: number) =>
      (r: Omit<BakeItem, 'ppu'>): BakeItem => ({ ...r, ppu: Math.round(ppu * k) });
    if (all) {
      out.push({ items: () => commonRecipes().map(at(1)), weight: 5 });
      out.push({ items: () => particleRecipes().map(at(0.8)), weight: 0.8 });
      out.push({ items: () => propRecipes().map(at(1)), weight: 0.8 });
    }
    if (all || this.words !== need.words) {
      const list = sfx[need.words];
      out.push({
        items: () => [
          ...sfxIds.map((id) => wordItem(`word:${id}`, list[id], ppu, WORD_SIZE)),
          ...[1, 2, 3].map((n) => wordItem(`word:digit${n}`, String(n), ppu, DIGIT_SIZE)),
        ],
        weight: 1.4,
      });
    }
    if (all || this.landscape !== need.o.landscape)
      out.push({ items: () => orientedRecipes(need.o).map(at(1)), weight: 1.8 });
    if (all || this.level !== levelKey(need))
      out.push({ items: () => levelRecipes(need.level, need.o).map(at(1)), weight: 0.8 });
    if (all || !covers(this.table, need.table)) {
      const t = grow(need.table);
      out.push({ items: () => [at(TABLE_SCALE)(tableRecipe(t.x, t.y, t.w, t.h))], weight: 1 });
    }
    return out;
  }

  /** Испечь всё, чего не хватает. Старые картинки живут до `sweep()`. */
  async prepare(need: ArtNeed, onProgress: (u: number) => void = () => undefined): Promise<void> {
    const { quality } = balance;
    const batches = this.plan(need);
    const all = !this.ppu || !this.sharp(need.ppu);
    if (all) this.ppu = need.ppu;
    ArtFactory.setDetail(this.ppu);
    const total = batches.reduce((s, b) => s + b.weight, 0) + 0.6;
    let done = 0;
    const samples = this.samples ?? (need.low ? quality.bakeSamplesLow : quality.bakeSamples);
    const first = this.modelsPpu === 0;
    if (first || (all && Math.abs(need.ppu / this.modelsPpu - 1) > 0.6)) {
      this.models = new TrainModels(this.engine, this.ppu);
      this.modelsPpu = this.ppu;
      await this.engine.shadeModels();
      onProgress((done += 0.6) / total);
      await new Promise((r) => setTimeout(r));
    }
    const fresh = new Set<string>();
    for (const b of batches) {
      const items = b.items();
      for (const { key } of items) fresh.add(key);
      const opt: BakeOptions = {
        samples,
        minSamples: Math.min(samples, quality.bakeMinSamples),
        budgetMs: this.samples ? Infinity : (quality.bakeMs * b.weight) / 11,
        onProgress: (u) => onProgress((done + u * b.weight) / total),
      };
      await this.art.bakeAs(items, opt);
      done += b.weight;
      onProgress(done / total);
    }
    if (all) this.art.keepOnly(fresh);
    this.engine.freeBuffers();
    this.landscape = need.o.landscape;
    this.level = levelKey(need);
    this.words = need.words;
    if (all || !covers(this.table, need.table)) this.table = grow(need.table);
  }

  sweep(): void {
    this.art.sweep();
  }

  destroy(): void {
    this.art.destroy();
  }
}

const levelKey = (n: ArtNeed): string => `${n.level.id}:${n.level.seed}:${n.o.landscape}`;
/** Запас стола вокруг экрана: камера вздрагивает, а панель браузера на телефоне то прячется, то нет */
const grow = (r: CellRect): CellRect => ({ x: r.x - 0.3, y: r.y - 1, w: r.w + 0.6, h: r.h + 2 });
