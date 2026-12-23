import Phaser from 'phaser';
import type { ArtFactory } from '../art/ArtFactory';
import { silence, type Sound } from '../audio/types';
import { balance } from '../config/balance';
import type { Cell, Level } from '../core/board';
import type { GameEvent } from '../core/events';
import { mulberry32 } from '../core/rng';
import type { GameState } from '../core/state';
import { speedRatio } from '../core/train';
import type { Round } from '../game/Round';
import { Animator, ease } from '../render/anim';
import { Atmosphere } from '../render/Atmosphere';
import { Glints } from '../render/Glints';
import { HintsView } from '../render/HintsView';
import { Juice } from '../render/juice';
import { createLayers, destroyLayers, type Layers } from '../render/layers';
import { menuLevel, menuLoop, menuPieces } from '../render/menuLevel';
import { orient, type Orientation } from '../render/orientation';
import { Particles } from '../render/Particles';
import { RailPath, angleOf } from '../render/path';
import { ensureSoftTextures } from '../render/softTextures';
import { GROUND_Y, UNIT, cellY, wx, wy } from '../render/space';
import { TrackView } from '../render/TrackView';
import { TrainView, type TrainModels } from '../render/TrainView';
import { Words } from '../render/Words';
import { WorldView } from '../render/WorldView';
import { LOCO } from '../art/recipes/loco';
import { FRAME_H, FRAME_W } from '../art/recipes/mat';

/** Прямоугольник в CSS-пикселях внутри канвы */
export interface CssRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Viewport {
  /** размеры канвы, CSS px */
  w: number;
  h: number;
  dpr: number;
  /** куда вписать поле */
  field: CssRect;
  landscape: boolean;
}

export interface SceneLook {
  /** «меньше движения» */
  calm: boolean;
  low: boolean;
  hints: boolean;
}

/** Размер клетки, при котором поле помещается в прямоугольник целиком */
export function cellSizeFor(field: CssRect, cols: number, rows: number): number {
  const v = balance.view;
  const byWidth = field.w / (cols + 0.4 + v.sideCells * 2);
  const byHeight = field.h / ((rows + 0.4) * GROUND_Y + v.headCells + v.footCells);
  return Math.max(v.minCellPx, Math.min(v.maxCellPx, byWidth, byHeight));
}

/**
 * Единственная игровая сцена: мир и живая заставка меню. Она читает состояние раунда и
 * отвечает на события; сама состояние не меняет.
 */
export class GameScene extends Phaser.Scene {
  private art!: ArtFactory;
  private models!: TrainModels;
  sound_: Sound = silence;
  look: SceneLook = { calm: false, low: false, hints: true };
  private view!: Viewport;
  private layers!: Layers;
  private readonly anim = new Animator();
  private world?: WorldView;
  private track!: TrackView;
  private train?: TrainView;
  private hints!: HintsView;
  private particles!: Particles;
  private words!: Words;
  private atmosphere!: Atmosphere;
  private glints!: Glints;
  private juice!: Juice;
  private path!: RailPath;
  o!: Orientation;
  private round: Round | null = null;
  private off: (() => void) | null = null;
  private menuS = 0;
  private chugs = 0;
  private joints = 0;
  private sinceSync = 0;
  private finale: { from: number; t: number } | null = null;
  private quake = 0;
  private quakeT = 0;
  /** наезд камеры: 0 — всё поле, 1 — крупно */
  private focus = { x: 0, y: 0, k: 0 };
  private cursorCell: Cell | null = null;
  frozen = false;
  /** где на канве (CSS px) лежат ящик и текущий кусок */
  anchors: { crate: () => CssRect | null; held: () => CssRect | null } = {
    crate: () => null,
    held: () => null,
  };
  onCell: (cell: Cell) => void = () => undefined;
  onFrame: (deltaMs: number) => void = () => undefined;

  constructor() {
    super('game');
  }

  create(): void {
    ensureSoftTextures(this.textures);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      if (!this.round || pointer.button > 0) return;
      const p = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const cell = this.o.cellAt(p.x / UNIT, cellY(p.y));
      if (cell !== null) this.onCell(cell);
    });
  }

  install(art: ArtFactory, models: TrainModels): void {
    this.art = art;
    this.models = models;
  }

  /** Убрать мир: перед пересборкой арта или сменой уровня */
  tearDown(): void {
    this.off?.();
    this.off = null;
    this.round = null;
    this.anim.clear();
    if (!this.world) return;
    this.particles.clear();
    this.words.clear();
    this.train?.destroy();
    this.train = undefined;
    destroyLayers(this.layers);
    this.world = undefined;
    this.finale = null;
    this.quake = 0;
    this.focus.k = 0;
  }

  private build(level: Level, props: boolean): void {
    const { calm, low } = this.look;
    this.layers = createLayers(this);
    this.world = new WorldView(this, this.art, this.layers, this.anim, level, this.o, { props });
    this.track = new TrackView(this, this.art, this.layers, this.anim, this.o);
    this.hints = new HintsView(this, this.art, this.layers, this.anim, this.o);
    this.particles = new Particles(this, this.art, this.layers.effects, mulberry32(level.seed ^ 77));
    this.words = new Words(this, this.art, this.layers.words, this.anim);
    this.atmosphere = new Atmosphere(this, this.layers, mulberry32(5), !low);
    this.train = new TrainView(this, this.art, this.models, this.layers, this.artPpu);
    const depot = this.o.at(level.depot);
    const heading = this.o.dir(level.startHeading);
    const a = angleOf(heading);
    this.path = new RailPath({ x: depot.x + Math.cos(a) * 0.5, y: depot.y + Math.sin(a) * 0.5, a });
    this.juice = new Juice({
      world: this.world,
      track: this.track,
      train: this.train,
      hints: this.hints,
      particles: this.particles,
      words: this.words,
      anim: this.anim,
      o: this.o,
      sound: { ...this.proxy },
      pan: (x) => this.pan(x),
      shake: (px) => this.shake(px),
      crateAt: () => this.anchorAt(this.anchors.crate()),
      heldAt: () => this.anchorAt(this.anchors.held()),
    });
    this.glints = new Glints(this, this.layers.effects, this.layers.glow, mulberry32(level.seed ^ 31));
    this.shine();
    this.chugs = 0;
    this.joints = 0;
    this.applyLook({ calm, low, hints: this.look.hints });
    this.place();
  }

  /** звук подменяется после первого жеста — виду об этом знать незачем */
  private readonly proxy: Sound = {
    play: (n, o) => this.sound_.play(n, o),
    chug: (s, p, a) => this.sound_.chug(s, p, a),
    joint: (s, p) => this.sound_.joint(s, p),
    tension: (l) => this.sound_.tension(l),
  };

  artPpu = 128;

  /** Где в мире блестит: уголки рамки, колпак паровоза, вода */
  private shine(): void {
    if (this.look.low) return;
    const { cols, rows } = this.o;
    const edge = 0.5 + FRAME_W / 2;
    for (const x of [-edge, cols - 1 + edge])
      for (const y of [-edge, rows - 1 + edge])
        this.glints.add({ at: () => ({ x: wx(x), y: wy(y, FRAME_H) }), every: 7, size: 0.62 });
    this.glints.add({ at: () => this.train!.locoPoint(LOCO.dome), every: 3.4, size: 0.7 });
    this.glints.add({ at: () => this.train!.locoPoint(LOCO.chimney), every: 6.5, size: 0.42 });
    for (const pond of this.world!.level.ponds)
      for (const cell of pond) {
        const p = this.o.at(cell);
        this.glints.pond(wx(p.x), wy(p.y));
      }
  }

  showMenu(): void {
    this.tearDown();
    this.build(menuLevel, true);
    menuPieces.forEach((piece, cell) =>
      this.track.sync(Object.assign([], { [cell]: { ...piece, passed: 0, serial: cell } })),
    );
    const first = menuLoop[0]!;
    const at = this.o.at(first.cell);
    const heading = this.o.dir(first.from);
    const a = angleOf(heading);
    this.path = new RailPath({ x: at.x - Math.cos(a) * 0.5, y: at.y - Math.sin(a) * 0.5, a });
    for (const s of menuLoop) this.path.push(this.o.dir(s.from), this.o.dir(s.to));
    this.path.loop = true;
    this.train!.pegs.forEach((c) => c.fill(1));
    this.train!.mood = 'ride';
    this.world!.openGate(true);
    this.menuS = 2.6;
    this.chugs = Math.floor(this.menuS * balance.anim.chugsPerCell);
  }

  /** Показать раунд в том состоянии, в каком он сейчас: и новый, и продолженный после поворота экрана */
  showRound(round: Round): void {
    this.tearDown();
    this.round = round;
    this.build(round.level, true);
    const { state } = round;
    for (const t of state.train.trail) this.path.push(this.o.dir(t.from), this.o.dir(t.to));
    this.track.sync(state.pieces);
    let car = 0;
    state.groups.forEach((g, i) => {
      if (g.boarded) {
        this.world!.removeGroup(i);
        this.train!.pegs[car++]?.fill(1);
      } else {
        const piece = state.pieces[g.cell];
        if (piece) this.world!.arrange(g.cell, piece, true);
      }
    });
    if (round.running) this.world!.openGate(true);
    if (state.train.status !== 'depot') {
      this.world!.masterLeave();
      this.train!.mood = 'ride';
    }
    this.chugs = Math.floor(this.head(state) * balance.anim.chugsPerCell);
    this.joints = state.train.trail.length;
    this.world!.reveal(this.hints.sync(state, { allowed: this.look.hints }, true), true);
    this.off = round.on((events, s) => this.onEvents(events, s));
    this.setCursor(this.cursorCell);
  }

  applyLook(look: SceneLook): void {
    this.look = look;
    if (!this.world) return;
    const { calm, low } = look;
    for (const v of [
      this.world,
      this.track,
      this.words,
      this.atmosphere,
      this.juice,
      this.glints,
      this.train!,
    ])
      v.calm = calm;
    this.hints.setCalm(calm);
    this.hints.semaphore.plain = low;
    this.particles.share = low ? 0.5 : 1;
    if (this.round) this.refresh(this.round.state);
  }

  // ─────────────────────────── камера ───────────────────────────

  setViewport(view: Viewport): void {
    this.view = view;
    this.o = orient(balance.field, view.landscape);
    if (this.world) this.place();
  }

  get cellPx(): number {
    return cellSizeFor(this.view.field, this.o.cols, this.o.rows);
  }

  /** Середина поля в мире: с запасом сверху под высокие предметы */
  private get fieldCentre(): { x: number; y: number } {
    const v = balance.view;
    const top = wy(-0.7) - v.headCells * UNIT;
    const bottom = wy(this.o.rows - 0.3) + v.footCells * UNIT;
    return { x: wx((this.o.cols - 1) / 2), y: (top + bottom) / 2 };
  }

  private place(): void {
    const { w, h, dpr, field } = this.view;
    const cam = this.cameras.main;
    cam.setSize(w * dpr, h * dpr);
    const f = this.focus;
    const base = (this.cellPx * dpr) / UNIT;
    const zoom = base * (1 + f.k * 0.75);
    const c = this.fieldCentre;
    // точка мира, которая должна оказаться в середине области поля
    const px = c.x + (f.x - c.x) * f.k;
    const py = c.y + (f.y - c.y) * f.k;
    const dx = ((w / 2 - (field.x + field.w / 2)) * dpr) / zoom;
    const dy = ((h / 2 - (field.y + field.h / 2)) * dpr) / zoom;
    let sx = 0;
    let sy = 0;
    if (this.quake > 0.05) {
      const k = (this.quake * dpr) / zoom;
      sx = Math.sin(this.quakeT * 91) * k;
      sy = Math.cos(this.quakeT * 117) * k;
    }
    cam.setZoom(zoom);
    cam.centerOn(px + dx + sx, py + dy + sy);
    const vw = (w * dpr) / zoom;
    const vh = (h * dpr) / zoom;
    this.atmosphere.fit(px + dx - vw / 2, py + dy - vh / 2, vw, vh);
    this.words.bounds = {
      x0: c.x - ((field.w * dpr) / base / 2) * 0.99,
      x1: c.x + ((field.w * dpr) / base / 2) * 0.99,
      y0: c.y - ((field.h * dpr) / base / 2) * 0.99,
      y1: c.y + ((field.h * dpr) / base / 2) * 0.99,
    };
  }

  private shake(px: number): void {
    if (!this.look.calm) this.quake = Math.max(this.quake, px);
  }

  private pan(x: number): number {
    const c = this.fieldCentre.x;
    return Math.max(-0.8, Math.min(0.8, (x - c) / (this.o.cols * UNIT * 0.6)));
  }

  /** Точка канвы (CSS px) → точка мира */
  private toWorld(x: number, y: number): { x: number; y: number } {
    const { dpr } = this.view;
    const p = this.cameras.main.getWorldPoint(x * dpr, y * dpr);
    return { x: p.x, y: p.y };
  }
  private anchorAt(r: CssRect | null): { x: number; y: number } {
    return r ? this.toWorld(r.x + r.w / 2, r.y + r.h / 2) : { x: 0, y: -UNIT };
  }

  /** Клетка → прямоугольник на канве, CSS px: для пузырей обучения и тестов */
  cellRect(cell: Cell): CssRect {
    const { x, y } = this.o.at(cell);
    const { dpr } = this.view;
    const cam = this.cameras.main;
    const v = cam.worldView;
    const k = cam.zoom / dpr;
    return {
      x: (wx(x - 0.5) - v.x) * k,
      y: (wy(y - 0.5) - v.y) * k,
      w: UNIT * k,
      h: UNIT * GROUND_Y * k,
    };
  }

  /** Паровоз на канве, CSS px — для снимка итогов и пузыря машиниста */
  trainRect(): CssRect {
    const { dpr } = this.view;
    const cam = this.cameras.main;
    const v = cam.worldView;
    const k = cam.zoom / dpr;
    const { x, y } = this.train ? this.train.loco : { x: 0, y: 0 };
    return { x: (wx(x) - v.x) * k, y: (wy(y, 0.35) - v.y) * k, w: UNIT * k, h: UNIT * k };
  }

  // ─────────────────────────── раунд ───────────────────────────

  /** Интро: камера показывает вокзал, потом депо, потом всё поле (план 11.5.3) */
  intro(ms: number, done: () => void): void {
    const { round } = this;
    if (!round || this.look.calm) {
      this.anim.after(ms, done, 'intro');
      return;
    }
    const s = this.o.at(round.level.station.cell);
    const d = this.o.at(round.level.depot);
    const A = { x: wx(s.x), y: wy(s.y) - UNIT * 0.2 };
    const B = { x: wx(d.x), y: wy(d.y) - UNIT * 0.4 };
    this.anim.run(
      ms,
      (u) => {
        const t = Math.min(1, Math.max(0, (u - 0.28) / 0.34));
        const g = ease.inOut(t);
        this.focus.x = A.x + (B.x - A.x) * g;
        this.focus.y = A.y + (B.y - A.y) * g;
        const back = ease.inOut(Math.min(1, Math.max(0, (u - 0.7) / 0.3)));
        this.focus.k = (1 - back) * Math.min(1, 0.75 + u);
        this.place();
      },
      { ease: ease.linear, key: 'intro', done },
    );
  }

  skipIntro(): void {
    this.anim.cancel('intro');
    const from = this.focus.k;
    if (from > 0)
      this.anim.run(220, (u) => {
        this.focus.k = from * (1 - u);
        this.place();
      });
  }

  los(): void {
    this.juice.start();
  }

  private onEvents(events: readonly GameEvent[], state: GameState): void {
    for (const e of events) {
      if (e.type === 'STEP') this.path.push(this.o.dir(e.from), this.o.dir(e.to));
      else if (e.type === 'ARRIVED') {
        const last = state.train.trail[state.train.trail.length - 1]!;
        this.finale = { from: this.path.length, t: 0 };
        this.path.push(this.o.dir(last.from), this.o.dir(last.to));
      } else if (e.type === 'DEPART') this.train!.mood = 'ride';
    }
    this.juice.handle(events, state);
    this.refresh(state);
  }

  private refresh(state: GameState): void {
    this.sinceSync = 0;
    this.world!.reveal(this.hints.sync(state, { allowed: this.look.hints }));
  }

  /** Где сейчас нос паровоза на пути */
  private head(state: GameState): number {
    const { train } = state;
    if (this.finale) {
      const u = Math.min(1, this.finale.t / 1.7);
      return this.finale.from + (this.path.length - this.finale.from) * ease.out(u);
    }
    const i = train.trail.length - 1;
    if (i < 0) return 0;
    const f = (state.time - train.lastStepAt) / Math.max(1e-6, train.nextStepAt - train.lastStepAt);
    return this.path.distance(i, Math.min(1, Math.max(0, f)));
  }

  setCursor(cell: Cell | null): void {
    this.cursorCell = cell;
    if (this.world && this.round) this.hints.setCursor(cell);
  }

  // ─────────────────────────── кадр ───────────────────────────

  override update(_time: number, delta: number): void {
    this.onFrame(delta);
    if (!this.world || this.frozen) return;
    const { round } = this;
    round?.advance();
    const paused = round?.state.paused ?? false;
    const dt = Math.min(delta, balance.maxFrameMs) / 1000;
    this.atmosphere.update(dt);
    if (paused) return;
    this.anim.update(dt * 1000);
    if (this.quake > 0) {
      this.quake = Math.max(0, this.quake - dt * (this.quake * 7 + 1));
      this.quakeT += dt;
      this.place();
    }

    let s: number;
    let speed = 1;
    let moving = false;
    if (round) {
      const { state } = round;
      if (this.finale) this.finale.t += dt;
      s = this.head(state);
      moving = state.train.status === 'moving' || (this.finale !== null && this.finale.t < 1.5);
      speed =
        speedRatio(state.config, state.time - state.train.departAt) * (round.fast && round.closed ? 2 : 1);
      const left = (state.train.departAt - state.time) / state.config.departA;
      this.world.setDepotClock(left);
      this.sinceSync += dt * 1000;
      if (this.sinceSync >= balance.signal.refreshMs) this.refresh(state);
      this.juice.update(dt, state.train.status === 'moving');
    } else {
      this.menuS += dt * 0.42;
      s = this.menuS;
      moving = true;
      speed = 1.25;
    }
    this.world.update(dt, this.menuS + (round?.state.time ?? 0));
    this.glints.update(dt);
    this.chuff(s, speed, moving, round === null);
    this.train!.update(dt, this.path, this.pulse(s), speed);
    this.hints.update(dt);
    this.particles.update(dt);
  }

  /** Паровоз идёт толчками: каждый «чух» чуть подталкивает его вперёд */
  private pulse(s: number): number {
    if (this.look.calm || s <= 0) return s;
    const n = balance.anim.chugsPerCell;
    const u = s * n;
    return (u - 0.62 * (Math.sin(u * Math.PI * 2) / (Math.PI * 2))) / n;
  }

  private chuff(s: number, speed: number, moving: boolean, menu: boolean): void {
    const chug = Math.floor(s * balance.anim.chugsPerCell);
    if (chug > this.chugs && moving) {
      this.chugs = chug;
      const c = this.train!.chimney;
      const power = Math.min(1.2, 0.35 + (speed - 1) * 1.6);
      this.train!.chug(0.7 + power * 0.3);
      if (!menu || chug % 2 === 0)
        this.particles.puff(c.x, c.y, power, -Math.cos(this.train!.loco.a) * UNIT * 0.12);
      this.proxy.chug(speed, this.pan(c.x), chug % 4 === 0);
    } else if (chug > this.chugs) this.chugs = chug;
    // перестук: колёсные пары считают стыки
    const joint = Math.floor(s + 0.55);
    if (joint > this.joints) {
      this.joints = joint;
      if (moving) this.proxy.joint(speed, this.pan(wx(this.train!.loco.x)));
    }
  }
}
