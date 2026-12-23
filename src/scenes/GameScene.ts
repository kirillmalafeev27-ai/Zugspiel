import Phaser from 'phaser';
import type { ArtFactory } from '../art/ArtFactory';
import { silence, type Sound } from '../audio/types';
import { balance } from '../config/balance';
import type { Cell, Level } from '../core/board';
import type { GameEvent, SignalColor } from '../core/events';
import { mulberry32 } from '../core/rng';
import type { GameState } from '../core/state';
import { speedRatio } from '../core/train';
import type { Round } from '../game/Round';
import { Animator, ease } from '../render/anim';
import { Atmosphere } from '../render/Atmosphere';
import { Glints } from '../render/Glints';
import { HintsView, Semaphore } from '../render/HintsView';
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

/** Что видно на канве при полном поле: масштаб камеры и прямоугольник стола */
export interface Frame {
  /** клетка, CSS px */
  cell: number;
  zoom: number;
  /** середина кадра и его размеры, единицы мира */
  x: number;
  y: number;
  w: number;
  h: number;
  /** середина поля: с запасом сверху под высокие предметы */
  field: { x: number; y: number };
}

export function frameOf(view: Viewport, o: Orientation): Frame {
  const { w, h, dpr, field } = view;
  const v = balance.view;
  const cell = cellSizeFor(field, o.cols, o.rows);
  const zoom = (cell * dpr) / UNIT;
  const top = wy(-0.7) - v.headCells * UNIT;
  const bottom = wy(o.rows - 0.3) + v.footCells * UNIT;
  const mid = { x: wx((o.cols - 1) / 2), y: (top + bottom) / 2 };
  return {
    cell,
    zoom,
    x: mid.x + ((w / 2 - (field.x + field.w / 2)) * dpr) / zoom,
    y: mid.y + ((h / 2 - (field.y + field.h / 2)) * dpr) / zoom,
    w: (w * dpr) / zoom,
    h: (h * dpr) / zoom,
    field: mid,
  };
}

/** Видимая часть стола в клетках: под неё печётся столешница */
export function tableOf(view: Viewport, o: Orientation): CssRect {
  const f = frameOf(view, o);
  return {
    x: (f.x - f.w / 2) / UNIT,
    y: cellY(f.y - f.h / 2),
    w: f.w / UNIT,
    h: f.h / (UNIT * GROUND_Y),
  };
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
  }

  /** Палец или мышь на канве; координаты — в её пикселях */
  tap(x: number, y: number): void {
    if (!this.round) return;
    const p = this.cameras.main.getWorldPoint(x, y);
    const cell = this.o.cellAt(p.x / UNIT, cellY(p.y));
    if (cell !== null) this.onCell(cell);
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

  private build(level: Level): void {
    const { calm, low } = this.look;
    this.layers = createLayers(this);
    this.world = new WorldView(this, this.art, this.layers, this.anim, level, this.o, this.table);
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
    this.build(menuLevel);
    menuPieces.forEach((piece, cell) => {
      this.track.sync(Object.assign([], { [cell]: { ...piece, passed: 0, serial: cell } }));
      this.world!.join(cell, piece);
    });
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
    this.build(round.level);
    const { state } = round;
    for (const t of state.train.trail) this.path.push(this.o.dir(t.from), this.o.dir(t.to));
    this.track.sync(state.pieces);
    state.pieces.forEach((piece, cell) => piece && this.world!.join(cell, piece));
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

  /** Стол, который испечён: наезд камеры не должен показать его край. В клетках. */
  table: CssRect | null = null;

  private place(): void {
    const { w, h, dpr, field } = this.view;
    const cam = this.cameras.main;
    cam.setSize(w * dpr, h * dpr);
    const base = frameOf(this.view, this.o);
    const f = this.focus;
    const zoom = base.zoom * (1 + f.k * 0.75);
    const vw = (w * dpr) / zoom;
    const vh = (h * dpr) / zoom;
    // точка мира, которая должна оказаться в середине области поля
    const px = base.field.x + (f.x - base.field.x) * f.k;
    const py = base.field.y + (f.y - base.field.y) * f.k;
    let x = px + ((w / 2 - (field.x + field.w / 2)) * dpr) / zoom;
    let y = py + ((h / 2 - (field.y + field.h / 2)) * dpr) / zoom;
    const t = this.table;
    if (t && f.k > 0) {
      const within = (at: number, half: number, lo: number, hi: number): number =>
        hi - lo > half * 2 ? Math.min(hi - half, Math.max(lo + half, at)) : at;
      x = within(x, vw / 2, t.x * UNIT, (t.x + t.w) * UNIT);
      y = within(y, vh / 2, wy(t.y), wy(t.y + t.h));
    }
    let sx = 0;
    let sy = 0;
    if (this.quake > 0.05) {
      const k = (this.quake * dpr) / zoom;
      sx = Math.sin(this.quakeT * 91) * k;
      sy = Math.cos(this.quakeT * 117) * k;
    }
    cam.setZoom(zoom);
    cam.centerOn(x + sx, y + sy);
    this.atmosphere.fit(x - vw / 2, y - vh / 2, vw, vh);
    const c = base.field;
    const half = { x: ((field.w * dpr) / base.zoom / 2) * 0.99, y: ((field.h * dpr) / base.zoom / 2) * 0.99 };
    this.words.bounds = { x0: c.x - half.x, x1: c.x + half.x, y0: c.y - half.y, y1: c.y + half.y };
  }

  private shake(px: number): void {
    if (!this.look.calm) this.quake = Math.max(this.quake, px);
  }

  private pan(x: number): number {
    const c = wx((this.o.cols - 1) / 2);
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

  /**
   * Снимок на память: кусок кадра вокруг паровоза. Берётся с канвы после отрисовки; если кадров
   * нет (вкладка скрыта), вернёт null.
   */
  snapshot(aspect: number): Promise<HTMLImageElement | null> {
    const { w, h, dpr } = this.view;
    const at = this.trainRect();
    const width = Math.min(w, h * aspect, this.cellPx * 4.7);
    const height = width / aspect;
    const x = Math.min(w - width, Math.max(0, at.x - width / 2));
    const y = Math.min(h - height, Math.max(0, at.y - height * 0.56));
    const { words } = this.layers;
    return new Promise((done) => {
      const late = setTimeout(() => done(null), 600);
      this.game.events.once(Phaser.Core.Events.POST_RENDER, () => {
        this.renderer.snapshotArea(
          Math.round(x * dpr),
          Math.round(y * dpr),
          Math.round(width * dpr),
          Math.round(height * dpr),
          (image) => {
            clearTimeout(late);
            done(image instanceof HTMLImageElement ? image : null);
          },
          'image/jpeg',
          0.92,
        );
        // слова-звуки в альбом не попадают; игрок этого прохода не увидит: поверх тут же ложится обычный кадр
        words.setVisible(false);
        this.redraw();
        words.setVisible(true);
        this.redraw();
      });
    });
  }

  /** Нарисовать сцену ещё раз в том же кадре */
  private redraw(): void {
    const { renderer } = this;
    renderer.preRender();
    this.game.scene.render(renderer);
    renderer.postRender();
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

  /** камера ещё летит: места клеток на экране меняются */
  get flying(): boolean {
    return this.focus.k > 0.001;
  }
  /** над полем висит слово-звук */
  get talking(): boolean {
    return this.words.count > 0;
  }

  skipIntro(): void {
    this.anim.cancel('intro');
    const from = this.focus.k;
    if (from > 0)
      this.anim.run(balance.anim.introSkipMs, (u) => {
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

  /** Доля въезда на вокзал: 0 — на пороге, 1 — встал у платформы */
  private arrival(finale: { t: number }): number {
    return Math.min(1, (finale.t * 1000) / balance.anim.arriveMs);
  }

  /** Где сейчас нос паровоза на пути */
  private head(state: GameState): number {
    const { train } = state;
    if (this.finale)
      return this.finale.from + (this.path.length - this.finale.from) * ease.out(this.arrival(this.finale));
    const i = train.trail.length - 1;
    if (i < 0) return 0;
    const f = (state.time - train.lastStepAt) / Math.max(1e-6, train.nextStepAt - train.lastStepAt);
    return this.path.distance(i, Math.min(1, Math.max(0, f)));
  }

  /** Для теста читаемости (план 8.4): лишние семафоры и снимок всей канвы */
  exhibit(list: readonly { cell: Cell; color: SignalColor }[]): void {
    for (const { cell, color } of list) {
      const s = new Semaphore(this, this.art, this.layers, this.anim);
      s.moveTo(this.o.at(cell), true);
      s.setColor(color, true);
      s.update(0);
      this.exhibits.push(s);
    }
  }
  private readonly exhibits: Semaphore[] = [];
  picture(): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) =>
      this.renderer.snapshot((image) =>
        image instanceof HTMLImageElement ? resolve(image) : reject(new Error('Снимок не удался')),
      ),
    );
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
    let speed: number;
    let moving: boolean;
    if (round) {
      const { state } = round;
      if (this.finale) this.finale.t += dt;
      s = this.head(state);
      // последние сантиметры паровоз докатывается молча
      moving = state.train.status === 'moving' || (this.finale !== null && this.arrival(this.finale) < 0.9);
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
