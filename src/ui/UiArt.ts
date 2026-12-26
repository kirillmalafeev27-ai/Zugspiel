import { TITLE_COLORS } from '../art/words';
import {
  carPictureMesh,
  crateBoxMesh,
  driverPortraitMesh,
  knobMesh,
  levelCubeMesh,
  lockMesh,
  personPictureMesh,
  starMesh,
} from '../art/recipes/ui';
import {
  SCENERY,
  WAGONS,
  driverWheelMesh,
  hornMesh,
  pilotWheelMesh,
  profileLocoMesh,
  rodMesh,
  wagonMesh,
  wagonWheelMesh,
} from '../art/recipes/topics';
import { trackMesh } from '../art/recipes/track';
import { glyphs } from '../art/glyphs';
import { allPieces } from '../art/manifest';
import { palette } from '../config/palette';
import type { PieceKind } from '../core/pieces';
import { ru } from '../i18n/ru';
import {
  FIELD_CAMERA,
  FRONT_CAMERA,
  SIDE_CAMERA,
  TOP_CAMERA,
  WORD_CAMERA,
  type BakeItem,
  type Camera,
  type Tile,
  type ToyEngine,
} from '../shared/toy3d/engine';
import { areIntact } from '../shared/toy3d/sheet';
import { MeshBuilder, woodLetters } from '../shared/woodKit';
import { pictureOf } from './Skins';

const CUBES = [
  palette.people.blue,
  palette.people.purple,
  palette.people.brown,
  palette.cars.blue,
  palette.station.sign,
  palette.people.purple,
  palette.loco.body,
];

interface Item {
  key: string;
  mesh: () => MeshBuilder;
  /** CSS-пикселей в одной единице модели */
  css: number;
  camera: Camera;
  shadow?: boolean;
  exposure?: number;
}

/** Предметы для DOM: куски в лотке, кубики уровней, звёзды, машинист. Пекутся тем же мини-рендером. */
export class UiArt {
  private readonly tiles = new Map<string, { item: Item; body: Tile; shade: Tile | undefined }>();
  private queue: Promise<void> = Promise.resolve();
  samples = 14;

  constructor(
    private readonly engine: ToyEngine,
    private readonly dpr: () => number,
  ) {}

  /** Целы ли испечённые картинки */
  get intact(): boolean {
    return areIntact([...this.tiles.values()].flatMap((t) => [t.body, t.shade]));
  }

  /** Картинки пропали: испечь всё то же ещё раз */
  again(): Promise<void> {
    return this.prepare(
      [...this.tiles.values()].map((t) => t.item),
      true,
    );
  }

  private prepare(items: readonly Item[], anew = false): Promise<void> {
    this.queue = this.queue
      .then(async () => {
        const dpr = this.dpr();
        const todo = items.filter((i) => {
          const old = this.tiles.get(i.key);
          return anew || !old || old.item.css !== i.css || Math.abs(old.body.ppu - i.css * dpr) > 1;
        });
        if (!todo.length) return;
        const list = todo.map((i): BakeItem => ({
          key: i.key,
          mesh: i.mesh(),
          ppu: Math.round(i.css * dpr),
          camera: i.camera,
          shadow: i.shadow ?? true,
          exposure: i.exposure ?? 0.95,
        }));
        const baked = await this.engine.bake(list, {
          samples: this.samples,
          minSamples: 6,
          budgetMs: Math.max(260, list.length * 13),
        });
        for (const i of todo)
          this.tiles.set(i.key, { item: i, body: baked.get(i.key)!, shade: baked.get(`${i.key}:shadow`) });
      })
      .catch((e: unknown) => console.warn('Картинки интерфейса не испеклись', e));
    return this.queue;
  }

  has(key: string): boolean {
    return this.tiles.has(key);
  }
  /** Сколько CSS-пикселей в единице модели у испечённой картинки */
  cssOf(key: string): number {
    return this.tiles.get(key)?.item.css ?? 1;
  }

  /** Канва с предметом. Начало координат модели — в dataset.ox / dataset.oy (CSS px). */
  picture(key: string, scale = 1, shaded = true): HTMLCanvasElement {
    const t = this.tiles.get(key);
    if (!t) return document.createElement('canvas');
    return pictureOf(t.body, shaded ? t.shade : undefined, this.dpr(), t.item.css * scale);
  }

  /** Картинка, у которой точка (0, 0) модели стоит в (x, y) родителя */
  placed(key: string, x: number, y: number, scale = 1, shaded = true): HTMLCanvasElement {
    const c = this.picture(key, scale, shaded);
    c.style.left = `${x - Number(c.dataset.ox ?? 0)}px`;
    c.style.top = `${y - Number(c.dataset.oy ?? 0)}px`;
    return c;
  }

  // ─────────────────────────── наборы ───────────────────────────

  title(css: number): Promise<void> {
    return this.prepare([
      {
        key: 'title',
        css,
        camera: WORD_CAMERA,
        mesh: () => {
          const m = new MeshBuilder();
          woodLetters(m, glyphs(ru.title, { spacing: 0.08 }).list, TITLE_COLORS, {
            side: palette.plain.block,
            seed: 4,
            depth: 0.26,
            tilt: 0.055,
          });
          return m;
        },
      },
    ]);
  }

  hud(slot: number, crate: number): Promise<void> {
    return this.prepare([
      ...allPieces().map((p): Item => ({
        key: `piece:${p.kind}:${p.rot}`,
        css: slot * 0.9,
        camera: TOP_CAMERA,
        mesh: () => trackMesh(p, (p.rot * 0.31 + 0.2) % 1),
        exposure: 0.9,
      })),
      { key: 'crate', css: crate, camera: FIELD_CAMERA, mesh: crateBoxMesh },
      ...[0, 3].map((i): Item => ({
        key: `person:${i / 3}`,
        css: 62,
        camera: FRONT_CAMERA,
        mesh: () => personPictureMesh(i),
        shadow: false,
      })),
      { key: 'knob', css: 64, camera: TOP_CAMERA, mesh: knobMesh },
    ]);
  }

  piece(kind: PieceKind, rot: number, scale = 1): HTMLCanvasElement {
    return this.picture(`piece:${kind}:${rot}`, scale);
  }

  cubes(css: number, levels: readonly { id: number; stars: number; open: boolean }[]): Promise<void> {
    return this.prepare([
      ...levels.map((l): Item => ({
        key: `cube:${l.id}:${l.open ? l.stars : 'shut'}`,
        css: css / 1.02,
        camera: FIELD_CAMERA,
        mesh: () => levelCubeMesh(ru.levelShort(l.id), CUBES[l.id - 1]!, l.stars, l.open),
        // мягкая тень — из CSS: кубики висят над затемнённым столом
        shadow: false,
      })),
      { key: 'lock', css: css * 0.95, camera: FIELD_CAMERA, mesh: lockMesh },
    ]);
  }

  results(star: number, car: number): Promise<void> {
    return this.prepare([
      { key: 'star:on', css: star, camera: WORD_CAMERA, mesh: () => starMesh(true), exposure: 1.05 },
      { key: 'star:off', css: star, camera: WORD_CAMERA, mesh: () => starMesh(false) },
      ...([0, 1] as const).flatMap((c) =>
        [0, 1, 2, 3].map((n): Item => ({
          key: `car:${c}:${n}`,
          css: car,
          camera: FIELD_CAMERA,
          mesh: () => carPictureMesh(c, n),
        })),
      ),
    ]);
  }

  lesson(): Promise<void> {
    return this.prepare([
      { key: 'driver', css: 210, camera: FRONT_CAMERA, mesh: driverPortraitMesh, shadow: false },
    ]);
  }

  /** Состав и диорама экрана тем; `css` — пикселей в единице модели */
  topics(css: number): Promise<void> {
    const side = (key: string, mesh: () => MeshBuilder): Item => ({
      key: `topics:${key}`,
      css,
      camera: SIDE_CAMERA,
      mesh,
      // ближний борт смотрит от лампы: чуть длиннее выдержка
      exposure: 1.12,
      shadow: false,
    });
    return this.prepare([
      side('loco', profileLocoMesh),
      side('driver', driverWheelMesh),
      side('pilot', pilotWheelMesh),
      side('rod', rodMesh),
      side('wheel', wagonWheelMesh),
      ...WAGONS.map((_, i) => side(`wagon${i}`, () => wagonMesh(i))),
      ...Object.entries(SCENERY).map(([key, mesh]) => side(key, mesh)),
    ]);
  }

  /** Труба на кнопке «Слушать» */
  horn(): Promise<void> {
    return this.prepare([
      { key: 'horn', css: 46, camera: FRONT_CAMERA, mesh: hornMesh, shadow: false, exposure: 1.1 },
    ]);
  }

  /** «HOPPLA!» над панелью вопроса */
  oops(text: string): Promise<void> {
    if (text !== this.oopsText) this.tiles.delete('oops');
    this.oopsText = text;
    return this.prepare([
      {
        key: 'oops',
        css: 30,
        camera: WORD_CAMERA,
        exposure: 0.9,
        mesh: () => {
          const m = new MeshBuilder();
          woodLetters(m, glyphs(text).list, [palette.people.white, palette.cars.cream], {
            seed: 9,
            side: palette.frame.light,
          });
          return m;
        },
      },
    ]);
  }
  private oopsText = '';
}
