import type Phaser from 'phaser';
import type { ArtFactory } from '../art/ArtFactory';
import { keys, outOf, pondView, stationView } from '../art/manifest';
import { DEPOT_CLOCK, GATE_FRAMES } from '../art/recipes/depot';
import { FRAME_W } from '../art/recipes/mat';
import { standSpots } from '../art/recipes/platform';
import { STATION_CLOCK } from '../art/recipes/station';
import { RAIL } from '../art/recipes/track';
import { TREE_SIZES } from '../art/recipes/tree';
import { balance } from '../config/balance';
import type { Cell, Level } from '../core/board';
import { sidesOf, type Piece } from '../core/pieces';
import { mulberry32 } from '../core/rng';
import { ease, type Animator } from './anim';
import type { Layers } from './layers';
import type { Orientation } from './orientation';
import { GROUND_Y, HEIGHT_Y, wx, wy } from './space';

type Image = Phaser.GameObjects.Image;

/** Высокий предмет, за которым может спрятаться клетка */
interface Tall {
  images: Image[];
  behind: { x: number; y: number };
  faded: boolean;
}

/** Деревянный человечек на платформе */
interface Figure {
  index: number;
  image: Image;
  shade: Image;
  x: number;
  y: number;
  z: number;
  phase: number;
  busy: boolean;
}

interface Platform {
  cell: Cell;
  x: number;
  y: number;
  figures: Figure[];
  gone: boolean;
}

/** Стол, коврик и всё, что на нём стоит */
export class WorldView {
  private readonly tall: Tall[] = [];
  readonly platforms: Platform[] = [];
  private gate!: Image;
  private gateShade!: Image;
  private depotHand!: Image;
  private stationHand!: Image;
  /** рельсы вокзала, когда путь идёт от зрителя вглубь: только у них виден ближний торец */
  private stationRails: { image: Image; key: string } | null = null;
  private master!: { image: Image; shade: Image; x: number; y: number; pose: string; here: boolean };
  private readonly ducks: { image: Image; shade: Image; x: number; y: number; phase: number }[] = [];
  private clock = 0;
  calm = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly art: ArtFactory,
    private readonly layers: Layers,
    private readonly anim: Animator,
    readonly level: Level,
    readonly o: Orientation,
    /** какой кусок стола виден, в клетках: путь к депо приходит из-за его края */
    table: { x: number; y: number; h: number } | null,
  ) {
    const rng = mulberry32(level.seed ^ 0x2f6b);
    this.ground(table);
    level.terrain.forEach((t, cell) => {
      const { x, y } = o.at(cell);
      if (t === 'tree')
        this.obstacle(keys.tree(Math.floor(rng() * TREE_SIZES.length), Math.floor(rng() * 2)), x, y, rng);
      else if (t === 'house') this.obstacle(keys.house(Math.floor(rng() * 5)), x, y, rng);
    });
    level.ponds.forEach((cells, i) => this.pond(i, cells, rng));
    this.station();
    this.depot();
    level.platforms.forEach((cell, g) => this.platform(cell, g));
  }

  /** Картинка с тенью: тень — на нижнем слое, предмет — среди сортируемых по глубине */
  private stand(key: string, x: number, y: number, depth = y, z = 0): { image: Image; shade: Image | null } {
    const image = this.art.image(this.scene, key, wx(x), wy(y, z)).setDepth(depth);
    this.layers.objects.add(image);
    let shade: Image | null = null;
    if (this.art.has(`${key}:shadow`)) {
      shade = this.art.image(this.scene, `${key}:shadow`, wx(x), wy(y, z));
      this.layers.shadows.add(shade);
    }
    return { image, shade };
  }

  private flat(layer: Phaser.GameObjects.Layer, key: string, x: number, y: number): Image {
    if (this.art.has(`${key}:shadow`)) layer.add(this.art.image(this.scene, `${key}:shadow`, wx(x), wy(y)));
    const image = this.art.image(this.scene, key, wx(x), wy(y));
    layer.add(image);
    return image;
  }

  private ground(table: { x: number; y: number; h: number } | null): void {
    const { o, art } = this;
    if (art.has(keys.table)) this.layers.table.add(art.image(this.scene, keys.table, 0, 0));
    this.flat(this.layers.felt, keys.mat, 0, 0);
    this.flat(this.layers.felt, keys.matSide, 0, 0);
    // путь, по которому поезд приехал с края стола
    const depot = o.at(this.level.depot);
    const far = !table ? 4 : o.landscape ? depot.x - table.x : table.y + table.h - depot.y;
    const planks = Array.from({ length: Math.ceil(far + 0.5) }, (_, k) => ({
      key: keys.track({ kind: 'straight', rot: o.landscape ? 1 : 0 }, k + 1),
      x: o.landscape ? depot.x - k - 1 : depot.x,
      y: o.landscape ? depot.y : depot.y + k + 1,
    }));
    // сначала все тени, потом все доски: иначе каждая доска затеняет соседнюю
    for (const p of planks) this.layers.felt.add(art.image(this.scene, `${p.key}:shadow`, wx(p.x), wy(p.y)));
    for (const p of planks) this.layers.felt.add(art.image(this.scene, p.key, wx(p.x), wy(p.y)));
    // мастерская: краски, катушка и кубики — только там, где есть место на столе
    const right = o.cols - 0.5 + FRAME_W;
    const spots: [number, number, number][] = [
      [1, right + 0.62, 0.7],
      [2, right + 1.14, 1.25],
      [0, right + 0.7, o.rows - 1.5],
      [3, -1.35, 0.55],
      [4, -1.05, 1.15],
      [2, -1.5, o.rows - 2.4],
    ];
    for (const [i, x, y] of spots) {
      if (o.landscape && x < 0 && Math.abs(y - depot.y) < 1.2) continue;
      if (art.has(keys.prop(i))) this.stand(keys.prop(i), x, y);
    }
  }

  private obstacle(key: string, x: number, y: number, rng: () => number): void {
    const { image, shade } = this.stand(key, x + (rng() - 0.5) * 0.06, y + 0.04 + (rng() - 0.5) * 0.05);
    this.tall.push({ images: [image, ...(shade ? [shade] : [])], behind: { x, y: y - 1 }, faded: false });
  }

  private pond(i: number, cells: readonly Cell[], rng: () => number): void {
    const p = pondView(cells, this.o);
    this.flat(this.layers.felt, keys.pond(i), p.x, p.y);
    const at = p.shape[Math.floor(rng() * p.shape.length)]!;
    const x = p.x + at[0] + (rng() - 0.5) * 0.2;
    const y = p.y + at[1] + (rng() - 0.5) * 0.16;
    const { image, shade } = this.stand(keys.duck(rng() < 0.5), x, y, y, 0.02);
    this.ducks.push({ image, shade: shade!, x, y, phase: rng() * 9 });
  }

  private station(): void {
    const { x, y } = this.o.at(this.level.station.cell);
    const s = stationView(this.level, this.o);
    const back = this.stand(keys.station('back'), x, y, y - 0.46);
    const track = keys.track({ kind: 'straight', rot: s.axis }, 1);
    this.layers.trackShade.add(this.art.image(this.scene, `${track}:shadow`, wx(x), wy(y)));
    // рельсы вокзала — над перроном, но под поездом
    const rails = this.art.image(this.scene, track, wx(x), wy(y, 0.02)).setDepth(y - 0.455);
    this.layers.objects.add(rails);
    if (s.axis === 0) this.stationRails = { image: rails, key: track };
    this.stand(keys.station('front'), x, y, y + 0.46);
    const hand = STATION_CLOCK[s.axis];
    this.stationHand = this.art.image(
      this.scene,
      keys.stationHand,
      wx(x + hand[0]),
      wy(y + hand[1], hand[2] + 0.01),
    );
    this.layers.objects.add(this.stationHand.setDepth(y - 0.45));
    const images = [back.image, this.stationHand];
    if (s.axis === 0) images.push(this.stand(keys.station('portal'), x, y, y - 0.47).image);
    this.tall.push({ images, behind: { x, y: y - 1 }, faded: false });
  }

  private depot(): void {
    const { x, y } = this.o.at(this.level.depot);
    const out = outOf(this.o);
    this.stand(keys.depot('back'), x, y, y - 0.6);
    const rails = keys.track({ kind: 'straight', rot: out }, 0);
    this.layers.objects.add(this.art.image(this.scene, rails, wx(x), wy(y, 0.02)).setDepth(y - 0.59));
    const front = out === 0 ? y + 6 : y + 0.47;
    this.stand(keys.depot('front'), x, y, front);
    const c = DEPOT_CLOCK[out];
    this.depotHand = this.art.image(this.scene, keys.depotHand, wx(x + c[0]), wy(y + c[1], c[2] + 0.02));
    this.layers.objects.add(this.depotHand.setDepth(out === 0 ? front + 0.01 : y - 0.58));
    const gate = this.stand(keys.gate(0), x, y, y - 0.57);
    this.gate = gate.image;
    this.gateShade = gate.shade!;
    // начальник станции — на рамке коврика, рядом с воротами
    const mx = out === 0 ? x + (x < this.o.cols - 2 ? 0.86 : -0.86) : -0.5 - FRAME_W / 2;
    const my = out === 0 ? this.o.rows - 0.5 + FRAME_W / 2 : y + (y < this.o.rows - 2 ? 0.86 : -0.86);
    const m = this.stand(keys.master('idle'), mx, my, my + (out === 0 ? 7 : 0), 0.12);
    this.master = { image: m.image, shade: m.shade!, x: mx, y: my, pose: 'idle', here: true };
  }

  private platform(cell: Cell, g: number): void {
    const { x, y } = this.o.at(cell);
    this.flat(this.layers.felt, keys.platform, x, y);
    this.stand(keys.platformSign, x - 0.4, y - 0.4, y - 0.4);
    const figures = standSpots(null).map(([dx, dy], i): Figure => {
      const index = g * 3 + i;
      const f = this.stand(keys.person(index, 'stand'), x + dx, y + dy);
      return {
        index,
        image: f.image,
        shade: f.shade!,
        x: x + dx,
        y: y + dy,
        z: 0,
        phase: index * 1.7,
        busy: false,
      };
    });
    this.platforms.push({ cell, x, y, figures, gone: false });
  }

  /** Часы депо: стрелка доходит до двенадцати в миг выезда */
  setDepotClock(left: number): void {
    this.depotHand.setRotation(-Math.min(1, Math.max(0, left)) * Math.PI * 2);
  }

  openGate(instant = false): void {
    const show = (u: number): void => {
      const frame = Math.min(GATE_FRAMES - 1, Math.max(0, Math.round(u * (GATE_FRAMES - 1))));
      this.art.dress(this.gate, keys.gate(frame));
      this.art.dress(this.gateShade, `${keys.gate(frame)}:shadow`);
    };
    if (instant) show(1);
    else this.anim.run(balance.anim.gateMs, show, { ease: ease.outBack, key: 'gate' });
  }

  masterPose(pose: 'idle' | 'up' | 'whistle'): void {
    const m = this.master;
    if (!m.here || m.pose === pose) return;
    m.pose = pose;
    this.art.dress(m.image, keys.master(pose));
    this.art.dress(m.shade, `${keys.master(pose)}:shadow`);
    if (this.calm) return;
    this.anim.run(
      balance.anim.masterHopMs,
      (u) => m.image.setY(wy(m.y, 0.12 + Math.sin(u * Math.PI) * 0.12)),
      {
        ease: ease.linear,
        key: 'master',
      },
    );
  }

  /** Поезд ушёл — начальник станции уходит пить чай: соседняя клетка снова видна целиком */
  masterLeave(): void {
    const m = this.master;
    if (!m.here) return;
    m.here = false;
    const dx = this.o.landscape ? -1.6 : m.x > this.o.cols / 2 ? 1.6 : -1.6;
    const dy = this.o.landscape ? 0.4 : 0.9;
    this.anim.run(
      balance.anim.masterLeaveMs,
      (u) => {
        const z = 0.12 + (this.calm ? 0 : Math.abs(Math.sin(u * Math.PI * 4)) * 0.12);
        m.image.setPosition(wx(m.x + dx * u), wy(m.y + dy * u, z)).setAlpha(1 - Math.max(0, u - 0.7) / 0.3);
        m.shade.setPosition(wx(m.x + dx * u), wy(m.y + dy * u)).setAlpha(1 - Math.max(0, u - 0.7) / 0.3);
      },
      { ease: ease.linear, key: 'master' },
    );
  }

  get masterAt(): { x: number; y: number } {
    return this.master;
  }

  /**
   * Рельсы вокзала рисуются выше уложенных, и их торец лёг бы полосой поперёк стыка:
   * когда ближний кусок подошёл вплотную, торец прячется
   */
  join(cell: Cell, piece: Piece | null): void {
    const rails = this.stationRails;
    if (!rails) return;
    const at = this.o.at(cell);
    const station = this.o.at(this.level.station.cell);
    if (at.x !== station.x || at.y !== station.y + 1) return;
    const joined = piece !== null && sidesOf(this.o.piece(piece)).includes(0);
    // ниже верхней кромки остаётся волосок торца — такой же шов, как у остальных кусков
    const edge = 0.5 * GROUND_Y - (RAIL.top - 0.02) * HEIGHT_Y + 0.011;
    this.art.trim(rails.image, rails.key, joined ? edge : null);
  }

  /** Человечки уступают место рельсам: отпрыгивают на свободный край настила */
  arrange(cell: Cell, piece: Piece | null, instant = false): void {
    const p = this.platforms.find((q) => q.cell === cell);
    if (!p || p.gone) return;
    const spots = standSpots(piece && this.o.piece(piece));
    p.figures.forEach((f, i) => {
      const [dx, dy] = spots[i]!;
      const from = { x: f.x, y: f.y };
      const to = { x: p.x + dx, y: p.y + dy };
      if (instant) {
        this.move(f, to.x, to.y, 0);
        return;
      }
      f.busy = true;
      this.anim.run(
        balance.anim.figureHopMs,
        (u) =>
          this.move(
            f,
            from.x + (to.x - from.x) * u,
            from.y + (to.y - from.y) * u,
            this.calm ? 0 : Math.sin(u * Math.PI) * 0.3,
          ),
        {
          delay: i * balance.anim.figureStepMs,
          ease: ease.linear,
          done: () => (f.busy = false),
          key: `figure${f.index}`,
        },
      );
    });
  }

  move(f: Figure, x: number, y: number, z: number): void {
    f.x = x;
    f.y = y;
    f.z = z;
    f.image.setPosition(wx(x), wy(y, z)).setDepth(y);
    f.shade.setPosition(wx(x), wy(y)).setAlpha(1 - Math.min(0.6, z));
  }

  pose(f: Figure, pose: 'stand' | 'wave' | 'jump'): void {
    this.art.dress(f.image, keys.person(f.index, pose));
    this.art.dress(f.shade, `${keys.person(f.index, pose)}:shadow`);
  }

  /** Группа бежит вприпрыжку к своему вагону и запрыгивает в лунки */
  board(
    group: number,
    seat: (i: number) => { x: number; y: number; depth: number },
    sit: (i: number) => void,
  ): void {
    const p = this.platforms[group];
    if (!p || p.gone) return;
    p.gone = true;
    p.figures.forEach((f, i) => {
      const from = { x: f.image.x, y: f.image.y, depth: f.y };
      f.busy = true;
      this.pose(f, 'jump');
      this.anim.run(
        balance.anim.boardMs,
        (u) => {
          const to = seat(i);
          const hops = 3;
          const z = this.calm ? 0 : Math.abs(Math.sin(u * Math.PI * hops)) * (u > 1 - 1 / hops ? 0.55 : 0.26);
          const x = from.x + (to.x - from.x) * u;
          const y = from.y + (to.y - from.y) * u;
          f.image.setPosition(x, y - z * 100).setDepth(from.depth + (to.depth + 0.02 - from.depth) * u);
          f.shade.setPosition(x, y).setAlpha(0.8 * (1 - u));
        },
        {
          delay: i * balance.anim.boardStepMs,
          ease: ease.linear,
          key: `figure${f.index}`,
          done: () => {
            f.image.setVisible(false);
            f.shade.setVisible(false);
            sit(i);
          },
        },
      );
    });
  }

  /** Убрать уже севших — при пересборке мира посреди раунда */
  removeGroup(group: number): void {
    const p = this.platforms[group];
    if (!p) return;
    p.gone = true;
    for (const f of p.figures) {
      f.image.setVisible(false);
      f.shade.setVisible(false);
    }
  }

  /** Высокие предметы перед важными клетками становятся полупрозрачными (план 7.7.4) */
  reveal(cells: ReadonlySet<string>, instant = false): void {
    this.tall.forEach((t, i) => {
      const hide = cells.has(`${t.behind.x},${t.behind.y}`);
      if (hide === t.faded && !instant) return;
      t.faded = hide;
      const to = hide ? balance.anim.fadeTall : 1;
      const from = t.images[0]!.alpha;
      if (instant) for (const im of t.images) im.setAlpha(to);
      else
        this.anim.run(
          balance.anim.fadeTallMs,
          (u) => t.images.forEach((im) => im.setAlpha(from + (to - from) * u)),
          {
            ease: ease.linear,
            key: `tall${i}`,
          },
        );
    });
  }

  update(dt: number, time: number): void {
    this.clock += dt;
    this.stationHand.setRotation(time * 0.5);
    if (this.calm) return;
    const t = this.clock;
    for (const d of this.ducks) {
      const x = d.x + Math.sin(t * 0.5 + d.phase) * 0.07;
      const y = d.y + Math.cos(t * 0.37 + d.phase) * 0.04;
      d.image.setPosition(wx(x), wy(y, 0.02)).setRotation(Math.sin(t * 1.7 + d.phase) * 0.05);
      d.shade.setPosition(wx(x), wy(y, 0.02));
    }
    // человечки по очереди машут и подпрыгивают
    for (const p of this.platforms) {
      if (p.gone) continue;
      for (const f of p.figures) {
        if (f.busy) continue;
        const c = (t + f.phase) % 5.1;
        const waving = c < 1.6;
        const pose = waving ? (Math.floor(c / 0.2) % 2 ? 'wave' : 'stand') : 'stand';
        const key = keys.person(f.index, pose);
        if (f.image.frame.name !== key) this.pose(f, pose);
        const hop = waving ? Math.abs(Math.sin((c / 1.6) * Math.PI * 3)) * 0.07 : 0;
        f.image.setY(wy(f.y, hop));
      }
    }
  }
}
