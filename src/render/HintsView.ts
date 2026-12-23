import Phaser from 'phaser';
import type { ArtFactory } from '../art/ArtFactory';
import { keys } from '../art/manifest';
import { SEMAPHORE } from '../art/recipes/semaphore';
import { balance } from '../config/balance';
import { hex, palette } from '../config/palette';
import type { Cell } from '../core/board';
import type { SignalColor } from '../core/events';
import { ROTATIONS, rotFor, type Piece } from '../core/pieces';
import { suggestRouteFor, type Route } from '../core/route';
import { signalOf } from '../core/signal';
import { isOver, plannedPiece, type GameState } from '../core/state';
import { findFrontOf } from '../core/track';
import { ease, type Animator } from './anim';
import type { Layers } from './layers';
import type { Orientation } from './orientation';
import { soft } from './softTextures';
import { GROUND_Y, UNIT, wx, wy } from './space';

type Image = Phaser.GameObjects.Image;
/** Крыло: вверх, наискосок, горизонтально (план 2.7.1) */
export const ARM: Record<SignalColor, number> = { green: -1.36, yellow: -0.72, red: 0 };
const { ADD, NORMAL } = Phaser.BlendModes;

export interface HintOptions {
  /** подсказки включены в настройках; уровень может разрешать меньше */
  allowed: boolean;
}

/** Семафор: столбик, крыло и огонь на клетке обрыва (план 8.2, 8.3) */
export class Semaphore {
  private readonly post: Image;
  private readonly shade: Image;
  private readonly arm: Image;
  private readonly lamps: Record<SignalColor, Image>;
  private readonly halo: Image;
  private readonly pool: Image;
  private spot: { x: number; y: number } | null = null;
  color: SignalColor = 'green';
  private angle = ARM.green;
  private clock = 0;
  private leaving = false;
  calm = false;
  /** без ореола — на низком качестве (план 8.5) */
  plain = false;

  constructor(
    scene: Phaser.Scene,
    art: ArtFactory,
    layers: Layers,
    private readonly anim: Animator,
  ) {
    this.shade = art.image(scene, `${keys.post}:shadow`);
    layers.shadows.add(this.shade);
    this.pool = scene.make.image({ key: soft.pool, add: false }).setBlendMode(ADD);
    layers.glow.add(this.pool);
    this.post = art.image(scene, keys.post);
    this.arm = art.image(scene, keys.arm);
    this.lamps = {
      green: art.image(scene, keys.lamp('green')),
      yellow: art.image(scene, keys.lamp('yellow')),
      red: art.image(scene, keys.lamp('red')),
    };
    this.halo = scene.make.image({ key: soft.halo, add: false }).setBlendMode(ADD);
    layers.objects.add([this.post, ...Object.values(this.lamps), this.arm]);
    layers.effects.add(this.halo);
    this.show(false);
  }

  private get parts(): Image[] {
    return [this.post, this.shade, this.arm, ...Object.values(this.lamps), this.halo, this.pool];
  }

  private shown = false;
  private show(on: boolean): void {
    this.shown = on;
    for (const p of this.parts) p.setVisible(on);
  }

  /** Поставить на клетку (центр клетки в экранных координатах) */
  moveTo(cell: { x: number; y: number }, instant: boolean): void {
    const to = { x: cell.x + SEMAPHORE.spot[0], y: cell.y + SEMAPHORE.spot[1] };
    const from = this.spot;
    if (from && from.x === to.x && from.y === to.y && !this.leaving) return;
    this.leaving = false;
    this.spot = to;
    this.show(true);
    if (!from || instant || this.calm) {
      this.put(to.x, to.y, 0, 1);
      if (!from && !instant && !this.calm)
        this.anim.run(balance.anim.signalInMs, (u) => this.put(to.x, to.y, 0, u), {
          ease: ease.outBack,
          key: 'sem',
        });
      return;
    }
    this.anim.run(
      balance.anim.signalHopMs,
      (u) => {
        const hop = Math.sin(u * Math.PI) * 0.55;
        this.put(from.x + (to.x - from.x) * u, from.y + (to.y - from.y) * u, hop, 1);
      },
      { ease: ease.linear, key: 'sem' },
    );
  }

  /** Путь дотянут: зелёный — и семафор уходит */
  leave(): void {
    if (!this.spot || this.leaving) return;
    this.leaving = true;
    const { x, y } = this.spot;
    this.setColor('green');
    this.anim.run(
      balance.anim.signalLeaveMs,
      (u) => this.put(x, y, this.calm ? 0 : Math.sin(u * Math.PI) * 0.4, 1 - u),
      {
        delay: balance.anim.signalLeaveAfterMs,
        ease: ease.in,
        key: 'sem',
        done: () => {
          this.spot = null;
          this.show(false);
        },
      },
    );
  }

  private put(x: number, y: number, z: number, k: number): void {
    const depth = y + 0.02;
    const [, ay, az] = SEMAPHORE.pivot;
    const [, ly, lz] = SEMAPHORE.lamp;
    this.post.setPosition(wx(x), wy(y, z)).setDepth(depth);
    this.shade.setPosition(wx(x), wy(y)).setAlpha(k * (1 - z));
    this.arm.setPosition(wx(x), wy(y + ay * k, z + az * k)).setDepth(depth + 0.004);
    for (const l of Object.values(this.lamps))
      l.setPosition(wx(x), wy(y + ly * k, z + lz * k)).setDepth(depth + 0.002);
    this.halo.setPosition(wx(x), wy(y + ly * k, z + lz * k));
    this.pool.setPosition(wx(x - SEMAPHORE.spot[0] * 0.72), wy(y - SEMAPHORE.spot[1] * 0.8));
    if (this.baseScale === 0) this.baseScale = this.post.scale;
    for (const p of [this.post, this.arm, ...Object.values(this.lamps)])
      p.setScale(this.baseScale * Math.max(0.001, k));
    this.strength = k;
  }
  private baseScale = 0;
  private strength = 1;

  setColor(color: SignalColor, instant = false): void {
    if (color === this.color && !instant) return;
    this.color = color;
    const from = this.angle;
    const to = ARM[color];
    if (instant || this.calm) this.angle = to;
    else
      this.anim.run(balance.anim.signalArmMs, (u) => (this.angle = from + (to - from) * u), {
        ease: ease.outBack,
        key: 'arm',
      });
  }

  update(dt: number): void {
    if (!this.spot || !this.shown) return;
    this.clock += dt;
    this.arm.setRotation(this.angle);
    const tint = hex(palette.signal[this.color]);
    for (const c of ['green', 'yellow', 'red'] as const) this.lamps[c].setVisible(c === this.color);
    // красный дышит чаще зелёного, но не мигает: вспышки — не чаще трёх в секунду
    const rate = { green: 1.6, yellow: 3.2, red: 5.6 }[this.color];
    const beat = this.calm ? 1 : 0.86 + 0.14 * Math.sin(this.clock * rate);
    const power = { green: 0.62, yellow: 0.8, red: 1 }[this.color];
    this.halo
      .setVisible(!this.plain)
      .setTint(tint)
      .setAlpha(beat * power * this.strength);
    this.halo.setDisplaySize(UNIT * 1.05, UNIT * 1.05);
    // красный свет, сложенный с зелёным фетром, вышел бы жёлтым и спорил бы с огнём:
    // тёплые пятна ложатся поверх, как краска, и только зелёное складывается
    const pool = { green: 0.26, yellow: 0.52, red: 0.68 }[this.color];
    this.pool
      .setVisible(!this.plain)
      .setBlendMode(this.color === 'green' ? ADD : NORMAL)
      .setTint(tint)
      .setAlpha(beat * pool * this.strength);
    this.pool.setDisplaySize(UNIT * 1.7, UNIT * 1.7 * GROUND_Y);
  }

  get at(): { x: number; y: number } | null {
    return this.spot;
  }

  setVisible(on: boolean): void {
    if (this.spot) this.show(on);
  }
}

/** Призрак, подсказка пути, подсветка, семафор и рамка-курсор */
export class HintsView {
  readonly semaphore: Semaphore;
  private readonly ghost: Phaser.GameObjects.Container;
  private readonly ghostPiece: Image;
  private readonly ghostLine: Image;
  private ghostKey = '';
  private readonly cursor: Image;
  private routeKey = '';
  private routeImages: Image[] = [];
  private readonly glows = new Map<Cell, { image: Image; strength: number; target: number }>();
  private clock = 0;
  calm = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly art: ArtFactory,
    private readonly layers: Layers,
    private readonly anim: Animator,
    private readonly o: Orientation,
  ) {
    this.semaphore = new Semaphore(scene, art, layers, anim);
    this.ghostPiece = art
      .image(scene, keys.track({ kind: 'straight', rot: 0 }, 0))
      .setAlpha(balance.anim.ghostAlpha);
    this.ghostLine = art.image(scene, keys.ghost({ kind: 'straight', rot: 0 }));
    this.ghost = scene.make
      .container({ add: false })
      .add([this.ghostPiece, this.ghostLine])
      .setVisible(false);
    layers.ghost.add(this.ghost);
    this.cursor = art.image(scene, keys.cursor).setVisible(false);
    layers.ghost.add(this.cursor);
  }

  setCalm(calm: boolean): void {
    this.calm = calm;
    this.semaphore.calm = calm;
  }

  /** Привести подсказки в соответствие состоянию. Возвращает клетки, которые должны быть видны. */
  sync(state: GameState, { allowed }: HintOptions, instant = false): Set<string> {
    const visible = new Set<string>();
    const see = (cell: Cell): void => {
      const p = this.o.at(cell);
      visible.add(`${p.x},${p.y}`);
    };
    state.pieces.forEach((p, cell) => p && see(cell));

    const over = isOver(state);
    const front = findFrontOf(state.level, state.pieces, state.train);
    const signal = signalOf(state);
    if (over) this.semaphore.setVisible(false);
    else if (signal.color === null) this.semaphore.leave();
    else if (front.cell !== null) {
      this.semaphore.moveTo(this.o.at(front.cell), instant);
      this.semaphore.setColor(signal.color, instant);
      see(front.cell);
    }

    const plan = over ? null : plannedPiece(state);
    this.showGhost(plan, instant);
    if (plan) see(plan.cell);

    const mode = allowed && !over ? state.config.hints : 'none';
    const route = mode === 'none' ? null : suggestRouteFor(state.level, state.pieces, state.train);
    this.showRoute(mode === 'all' ? route : null, instant);
    if (mode === 'all') route?.steps.forEach((s) => see(s.cell));
    this.showGlow(state, route, over ? null : front.cell);
    return visible;
  }

  private showGhost(plan: (Piece & { cell: Cell }) | null, instant: boolean): void {
    if (!plan) {
      this.ghostKey = '';
      this.ghost.setVisible(false);
      return;
    }
    const piece = this.o.piece(plan);
    const key = `${plan.cell}:${piece.kind}:${piece.rot}`;
    if (key === this.ghostKey) return;
    const [cell, kind, rot] = this.ghostKey.split(':');
    const turned = cell === String(plan.cell) && kind === piece.kind;
    this.ghostKey = key;
    const { x, y } = this.o.at(plan.cell);
    this.art.dress(this.ghostPiece, keys.track(piece, 0));
    this.art.dress(this.ghostLine, keys.ghost(piece));
    this.ghost.setPosition(wx(x), wy(y)).setVisible(true).setAlpha(1);
    if (instant || this.calm) {
      this.ghost.setRotation(0).setScale(1);
      return;
    }
    if (turned) {
      // поворот из прежнего положения: доезжает за 120 мс
      const n = ROTATIONS[piece.kind];
      let steps = (piece.rot - Number(rot) + n) % n;
      if (n === 4 && steps === 3) steps = -1;
      const from = (-steps * Math.PI) / 2;
      this.anim.run(
        balance.anim.ghostTurnMs,
        (u) => this.ghost.setRotation(from * (1 - u)).setScale(1 - 0.06 * Math.sin(u * Math.PI)),
        { ease: ease.outBack, key: 'ghost' },
      );
    } else {
      this.ghost.setRotation(0);
      this.anim.run(
        balance.anim.ghostInMs,
        (u) => this.ghost.setScale(0.72 + 0.28 * u).setAlpha(Math.min(1, 0.3 + u)),
        {
          ease: ease.outBack,
          key: 'ghost',
        },
      );
    }
  }

  private showRoute(route: Route | null, instant: boolean): void {
    const steps = route?.steps.filter((s) => s.need !== 'laid') ?? [];
    const key = steps.map((s) => `${s.cell}${s.from}${s.to}`).join();
    if (key === this.routeKey) return;
    this.routeKey = key;
    const old = this.routeImages;
    if (old.length)
      this.anim.run(balance.anim.routeOutMs, (u) => old.forEach((i) => i.setAlpha(1 - u)), {
        ease: ease.linear,
        done: () => old.forEach((i) => i.destroy()),
      });
    this.routeImages = steps.map((s, i) => {
      const { x, y } = this.o.at(s.cell);
      const kind = s.from === s.to ? 'straight' : 'curve';
      const rot = rotFor(kind, this.o.dir(s.from), this.o.dir(s.to)) ?? 0;
      const image = this.art.image(this.scene, keys.hint({ kind, rot }), wx(x), wy(y));
      this.layers.glow.add(image);
      if (!instant && !this.calm)
        this.anim.run(balance.anim.routeInMs, (u) => image.setAlpha(u), {
          delay: (i + 1) * balance.anim.routeStepMs,
          ease: ease.linear,
        });
      if (!instant && !this.calm) image.setAlpha(0);
      return image;
    });
  }

  /** Клетки подсказанного пути, куда подходит текущий кусок; клетка обрыва — ярче */
  private showGlow(state: GameState, route: Route | null, front: Cell | null): void {
    const want = new Map<Cell, number>();
    for (const s of route?.steps ?? []) {
      if (s.need === 'laid') continue;
      if (rotFor(state.queue.current, s.from, s.to) !== null) want.set(s.cell, s.cell === front ? 1 : 0.52);
    }
    for (const g of this.glows.values()) g.target = 0;
    for (const [cell, strength] of want) {
      let g = this.glows.get(cell);
      if (!g) {
        const { x, y } = this.o.at(cell);
        const image = this.scene.make
          .image({ x: wx(x), y: wy(y), key: soft.cell, add: false })
          .setBlendMode(ADD);
        image.setTint(hex(palette.table)).setDisplaySize(UNIT * 1.34, UNIT * 1.34 * GROUND_Y);
        this.layers.glow.add(image);
        g = { image, strength: 0, target: 0 };
        this.glows.set(cell, g);
      }
      g.target = strength;
    }
  }

  setCursor(cell: Cell | null): void {
    this.cursor.setVisible(cell !== null);
    if (cell === null) return;
    const { x, y } = this.o.at(cell);
    this.cursor.setPosition(wx(x), wy(y));
  }

  update(dt: number): void {
    this.clock += dt;
    this.semaphore.update(dt);
    const pulse = this.calm ? 1 : 0.84 + 0.16 * Math.sin(this.clock * 3.2);
    for (const [cell, g] of this.glows) {
      g.strength += (g.target - g.strength) * Math.min(1, dt * 9);
      if (g.target === 0 && g.strength < 0.02) {
        g.image.destroy();
        this.glows.delete(cell);
      } else g.image.setAlpha(g.strength * 0.46 * pulse);
    }
    if (!this.calm && this.cursor.visible) this.cursor.setAlpha(0.85 + 0.15 * Math.sin(this.clock * 4));
  }
}
