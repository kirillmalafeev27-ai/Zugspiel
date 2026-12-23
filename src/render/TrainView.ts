import type Phaser from 'phaser';
import { UNIT, type ArtFactory } from '../art/ArtFactory';
import { CAR, CAR_BONE, carMesh } from '../art/recipes/cars';
import { AXLE_Z, LOCO, LOCO_BONE, locoMesh } from '../art/recipes/loco';
import { balance } from '../config/balance';
import {
  FIELD_CAMERA,
  GROUND_Y,
  HEIGHT_Y,
  type LiveEntry,
  type LiveModel,
  type LiveTile,
} from '../shared/toy3d/engine';
import { MeshBuilder } from '../shared/toy3d/mesh';
import { Rig, about, applyPoint, chain, poseMat, type Mat, type V3 } from './rig';
import type { OnRail, RailPath } from './path';

/** Настроение машиниста (план 7.5.11) */
export type Mood = 'wait' | 'ride' | 'fast' | 'panic' | 'greet' | 'arrive' | 'dizzy';

interface Acting {
  /** поворот всего тела от курса паровоза; NaN — лицом к зрителю */
  yaw: number;
  lean: number;
  headYaw: number;
  headPitch: number;
  /** рука: вперёд-вверх и в сторону */
  left: [number, number];
  right: [number, number];
  /** размах и частота махания правой рукой */
  wave: number;
  flag: number;
}

const ACT: Record<Mood, Acting> = {
  wait: {
    yaw: NaN,
    lean: 0.12,
    headYaw: 0,
    headPitch: -0.12,
    left: [0.2, 0.15],
    right: [0.2, 2.35],
    wave: 0.42,
    flag: 0,
  },
  ride: { yaw: 0, lean: 0, headYaw: 0, headPitch: 0, left: [0.35, 0], right: [0.35, 0], wave: 0, flag: 0 },
  fast: {
    yaw: 0,
    lean: 0.1,
    headYaw: 0,
    headPitch: 0.06,
    left: [0.5, 0],
    right: [2.5, -0.25],
    wave: 0.05,
    flag: 0,
  },
  panic: {
    yaw: 0.5,
    lean: -0.08,
    headYaw: 0.4,
    headPitch: -0.2,
    left: [2.55, -0.32],
    right: [2.55, -0.32],
    wave: 0,
    flag: 0,
  },
  greet: {
    yaw: 2.4,
    lean: 0.08,
    headYaw: 0.35,
    headPitch: 0,
    left: [0.3, 0.1],
    right: [0.3, 2.2],
    wave: 0.5,
    flag: 0,
  },
  arrive: {
    yaw: NaN,
    lean: 0.06,
    headYaw: 0,
    headPitch: -0.16,
    left: [2.7, 0.1],
    right: [0.4, 1.9],
    wave: 0.5,
    flag: 1,
  },
  dizzy: {
    yaw: NaN,
    lean: -0.22,
    headYaw: 0,
    headPitch: -0.1,
    left: [2.3, -0.5],
    right: [0.5, 0.35],
    wave: 0,
    flag: 0,
  },
};

/** Расстояние от носа паровоза до середины каждой единицы, в клетках */
const LOCO_AT = 0.5;
const CAR_AT = [1.37, 2.09] as const;
export const TRAIN_LENGTH = CAR_AT[1] + CAR.front;

interface Box {
  w: number;
  h: number;
  ox: number;
  oy: number;
}
const BOX: Record<'loco' | 'car' | 'driver', { body: Box; shade: Box }> = {
  loco: { body: { w: 1.74, h: 1.96, ox: 0.87, oy: 1.32 }, shade: { w: 2.5, h: 1.8, ox: 0.95, oy: 0.82 } },
  car: { body: { w: 1.24, h: 1.6, ox: 0.62, oy: 1.1 }, shade: { w: 2.0, h: 1.5, ox: 0.72, oy: 0.66 } },
  driver: { body: { w: 1.2, h: 1.6, ox: 0.6, oy: 1.15 }, shade: { w: 1.5, h: 1.2, ox: 0.6, oy: 0.55 } },
};

interface Unit {
  kind: 'loco' | 'car' | 'driver';
  model: LiveModel;
  rig: Rig;
  image: Phaser.GameObjects.Image;
  shade: Phaser.GameObjects.Image;
  tile: LiveTile;
  shadeTile: LiveTile;
  /** где на поле стоит начало координат модели */
  at: OnRail;
  lift: number;
  centre: V3;
  radius: number;
  visible: boolean;
}

export interface TrainLayers {
  objects: Phaser.GameObjects.Layer;
  shadows: Phaser.GameObjects.Layer;
}

/** Модели паровоза и вагонов — одни на всю игру: собирать их заново на каждый раунд незачем */
export class TrainModels {
  readonly loco: LiveModel;
  readonly cars: LiveModel[];
  constructor(engine: ArtFactory['engine'], ppu: number) {
    const keep = MeshBuilder.detail;
    MeshBuilder.detail = ppu >= 150 ? 0.85 : 0.66;
    this.loco = engine.createModel(locoMesh(), balance.quality.aoRays);
    this.cars = [0, 1].map((i) => engine.createModel(carMesh(i as 0 | 1), balance.quality.aoRays));
    MeshBuilder.detail = keep;
  }
}

let serial = 0;

/**
 * Поезд — живая модель: каждый кадр рисуется тем же мини-рендером, что пёк игрушки, и под той
 * же лампой. Вид только читает положение на пути; логики здесь нет.
 */
export class TrainView {
  private readonly units: Unit[] = [];
  private readonly textureKey = `train-${serial++}`;
  private readonly texture: Phaser.Textures.Texture;
  private readonly size: { w: number; h: number };
  private clock = 0;
  private acting: Acting = { ...ACT.wait, yaw: 0, left: [0.2, 0.15], right: [0.2, 0.15] };
  mood: Mood = 'wait';
  private blink = 0;
  /** «чух»: труба и котёл вздрагивают */
  private chugKick = 0;
  /** сколько пассажиров видно в каждой лунке: 0..1 */
  readonly pegs: number[][] = [
    [0, 0, 0],
    [0, 0, 0],
  ];
  /** подпрыгивание пассажиров */
  readonly pegHop: number[][] = [
    [0, 0, 0],
    [0, 0, 0],
  ];
  /** крушение: время с начала, с; −1 — всё в порядке */
  private wreck = -1;
  private wreckSide = 1;
  calm = false;

  constructor(
    scene: Phaser.Scene,
    private readonly art: ArtFactory,
    models: TrainModels,
    layers: TrainLayers,
    readonly ppu: number,
  ) {
    const half = ppu / 2;
    const kinds = ['loco', 'car', 'car', 'driver'] as const;
    let x = 0;
    let sx = 0;
    let rowH = 0;
    let shadeH = 0;
    const place = kinds.map((k) => {
      const b = BOX[k].body;
      const s = BOX[k].shade;
      const px = (v: number, d: number): number => Math.ceil(v * d);
      const tile = { x, y: 0, w: px(b.w, ppu), h: px(b.h, ppu), ox: b.ox * ppu, oy: b.oy * ppu, ppu };
      const shade = {
        x: sx,
        y: 0,
        w: px(s.w, half),
        h: px(s.h, half),
        ox: s.ox * half,
        oy: s.oy * half,
        ppu: half,
      };
      x += tile.w;
      sx += shade.w;
      rowH = Math.max(rowH, tile.h);
      shadeH = Math.max(shadeH, shade.h);
      return { tile, shade };
    });
    for (const p of place) p.shade.y = rowH;
    this.size = { w: Math.max(x, sx), h: rowH + shadeH };
    art.engine.setCanvasSize(this.size.w, this.size.h);
    this.texture = scene.textures.create(
      this.textureKey,
      art.engine.canvas as unknown as HTMLImageElement,
      this.size.w,
      this.size.h,
    )!;
    kinds.forEach((kind, i) => {
      const { tile, shade } = place[i]!;
      this.texture.add(`b${i}`, 0, tile.x, tile.y, tile.w, tile.h);
      this.texture.add(`s${i}`, 0, shade.x, shade.y, shade.w, shade.h);
      const image = scene.make.image({ key: this.textureKey, frame: `b${i}`, add: false });
      image.setDisplayOrigin(tile.ox, tile.oy).setScale(UNIT / ppu);
      const shadeImage = scene.make.image({ key: this.textureKey, frame: `s${i}`, add: false });
      shadeImage.setDisplayOrigin(shade.ox, shade.oy).setScale(UNIT / half);
      layers.objects.add(image);
      layers.shadows.add(shadeImage);
      this.units.push({
        kind,
        model: kind === 'car' ? models.cars[i - 1]! : models.loco,
        rig: new Rig(),
        image,
        shade: shadeImage,
        tile,
        shadeTile: shade,
        at: { x: 0, y: 0, a: 0 },
        lift: 0,
        centre: [0, 0, 0.4],
        radius: 0.9,
        visible: kind !== 'driver',
      });
    });
  }

  chug(strength = 1): void {
    if (!this.calm) this.chugKick = Math.max(this.chugKick, strength);
  }

  crash(side: number): void {
    this.wreck = 0;
    this.wreckSide = side >= 0 ? 1 : -1;
    this.mood = 'dizzy';
  }

  /**
   * Новый кадр. `s` — где нос паровоза на пути, `speed` — скорость относительно стартовой,
   * `rolled` — сколько клеток уже проехали колёса.
   */
  update(dt: number, path: RailPath, s: number, speed: number): void {
    this.clock += dt;
    this.chugKick *= Math.exp(-dt * 7);
    if (this.wreck >= 0) this.wreck += dt;
    this.act(dt);
    const [loco, car1, car2, driver] = this.units as [Unit, Unit, Unit, Unit];

    const sway = this.calm ? 0 : 1;
    const joint = (at: number): number =>
      Math.exp(-(((at % 1) + 1) % 1) * 9) * Math.sin((((at % 1) + 1) % 1) * 30);
    // паровоз
    loco.at = path.bogie(s - LOCO_AT, 0.3);
    const w = this.wreck;
    const kick = this.chugKick;
    let body = chain(
      poseMat({ at: [0, 0, sway * (0.012 * kick + 0.006 * joint(s))], rz: loco.at.a }),
      poseMat({
        ry: sway * (-0.018 * kick + 0.012 * joint(s - 0.3)),
        rx: sway * 0.02 * Math.sin(this.clock * 3.1 * speed + s * 6),
      }),
    );
    if (w >= 0) body = chain(this.tumble(w, loco.at.a), body);
    this.poseLoco(loco.rig, body, s, w >= 0);
    loco.centre = applyPoint(body, [0, 0, 0.42]);

    // вагоны
    [car1, car2].forEach((car, i) => {
      const at = s - CAR_AT[i]!;
      car.at = path.bogie(at, CAR.axles[0]);
      let base = chain(
        poseMat({ at: [0, 0, sway * 0.007 * joint(at)], rz: car.at.a }),
        poseMat({
          ry: sway * 0.02 * joint(at - 0.2),
          rx: sway * 0.022 * Math.sin(this.clock * 2.7 * speed + at * 5 + i * 2),
        }),
      );
      if (w >= 0) base = chain(this.slide(w, i), base);
      this.poseCar(car.rig, base, at, i);
      car.centre = applyPoint(base, [0, 0, 0.34]);
      car.radius = 0.72;
    });

    driver.visible = w >= 0;
    if (w >= 0) this.throwDriver(driver, loco, w);

    for (const u of this.units) this.place(u);
    this.draw();
  }

  /** Паровоз качается, наклоняется и ложится на бок (план 7.5.15) */
  private tumble(t: number, a: number): Mat {
    const push = 0.3 * (1 - Math.exp(-t * 5));
    const calm = this.calm;
    // качнулся в одну сторону, потом в другую — и лёг с отскоком
    const fall = Math.min(1, Math.max(0, (t - 0.42) / 0.5));
    let roll = calm ? 0 : Math.sin(Math.min(t, 0.42) * 15) * 0.16 * (1 - fall);
    const bounce = fall >= 1 ? Math.abs(Math.sin((t - 0.92) * 11)) * 0.16 * Math.exp(-(t - 0.92) * 5) : 0;
    roll += (fall * fall * 1.34 - bounce) * 1;
    const side = this.wreckSide;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    return chain(
      poseMat({ at: [c * push, sn * push, 0] }),
      poseMat({ rz: a + side * 0.24 * fall }),
      about([0, side * 0.19, 0.04], { rx: -side * roll }),
      poseMat({ rz: -a }),
    );
  }

  /** Вагоны съезжают в стороны */
  private slide(t: number, i: number): Mat {
    const u = 1 - Math.exp(-Math.max(0, t - 0.12 - i * 0.1) * 4.5);
    const side = (i === 0 ? -1 : 1) * this.wreckSide;
    const hop = this.calm ? 0 : Math.abs(Math.sin(Math.min(1, t * 1.8) * Math.PI)) * 0.06;
    return chain(
      poseMat({ at: [side * 0.07 * u, side * 0.13 * u, hop * (1 - u)] }),
      poseMat({ rz: side * 0.42 * u, rx: side * 0.1 * u }),
    );
  }

  /** Машинист вылетает кувырком и садится на фетр, потирая затылок */
  private throwDriver(d: Unit, loco: Unit, t: number): void {
    const u = Math.min(1, Math.max(0, (t - 0.34) / 0.72));
    const side = -this.wreckSide;
    const a = loco.at.a;
    // приземляется сбоку-сзади от паровоза, ближе к зрителю
    const from = [Math.cos(a) * LOCO.driver[0], Math.sin(a) * LOCO.driver[0]] as const;
    const to = [
      -Math.cos(a) * 0.34 - Math.sin(a) * side * 0.72,
      -Math.sin(a) * 0.34 + Math.cos(a) * side * 0.72,
    ] as const;
    const z = 0.24 * (1 - u) + Math.sin(u * Math.PI) * 0.85;
    const land = u >= 1 ? Math.exp(-(t - 1.06) * 6) * Math.abs(Math.sin((t - 1.06) * 14)) * 0.08 : 0;
    d.at = {
      x: loco.at.x + from[0] + (to[0] - from[0]) * u,
      y: loco.at.y + from[1] + (to[1] - from[1]) * u,
      a,
    };
    const spin = this.calm ? 0 : (1 - u) * (1 - u) * -Math.PI * 4;
    const face = Math.PI / 2;
    const base = chain(
      poseMat({ at: [0, 0, z + land], rz: face * u + a * (1 - u) }),
      about([0, 0, 0.26], { ry: spin }),
      poseMat({ at: [-LOCO.driver[0], 0, -LOCO.driver[2]] }),
    );
    for (let b = 0; b < 14; b++) d.rig.hide(b);
    this.poseDriver(d.rig, base, face * u + a * (1 - u), true);
    d.centre = applyPoint(base, [LOCO.driver[0], 0, 0.5]);
    d.radius = 0.55;
  }

  private act(dt: number): void {
    const to = ACT[this.mood];
    const k = 1 - Math.exp(-dt * 9);
    const a = this.acting;
    const mix = (x: number, y: number): number => x + (y - x) * k;
    a.yaw = Number.isNaN(to.yaw) ? NaN : mix(Number.isNaN(a.yaw) ? 0 : a.yaw, to.yaw);
    a.lean = mix(a.lean, to.lean);
    a.headYaw = mix(a.headYaw, to.headYaw);
    a.headPitch = mix(a.headPitch, to.headPitch);
    a.left = [mix(a.left[0], to.left[0]), mix(a.left[1], to.left[1])];
    a.right = [mix(a.right[0], to.right[0]), mix(a.right[1], to.right[1])];
    a.wave = mix(a.wave, to.wave);
    a.flag = mix(a.flag, to.flag);
    this.blink += dt;
  }

  private poseLoco(rig: Rig, body: Mat, s: number, wrecked: boolean): void {
    rig.set(LOCO_BONE.body, body);
    const phi = s / LOCO.wheelR;
    LOCO.axles.forEach((x, i) =>
      rig.set(LOCO_BONE.wheel1 + i, chain(body, about([x, 0, AXLE_Z], { ry: phi }))),
    );
    rig.set(
      LOCO_BONE.pilot,
      chain(body, about([LOCO.pilotX, 0, LOCO.railZ + LOCO.pilotR], { ry: s / LOCO.pilotR })),
    );
    const r = LOCO.crank;
    const dx = r * (Math.cos(phi) - 1);
    const dz = -r * Math.sin(phi);
    rig.set(LOCO_BONE.rods, chain(body, poseMat({ at: [dx, 0, dz] })));
    rig.set(LOCO_BONE.rodsFar, chain(body, poseMat({ at: [-dx, 0, -dz] })));
    const k = this.chugKick * 0.16;
    rig.set(
      LOCO_BONE.chimney,
      chain(body, about([LOCO.chimney[0], 0, 0.53], { scale: [1 + k * 0.5, 1 + k * 0.5, 1 - k] })),
    );
    if (wrecked) for (const b of DRIVER_BONES) rig.hide(b);
    else this.poseDriver(rig, body, this.units[0]!.at.a, false);
  }

  private poseDriver(rig: Rig, base: Mat, heading: number, loose: boolean): void {
    const a = this.acting;
    const t = this.clock;
    const still = this.calm ? 0 : 1;
    // лицом к зрителю: доворот от курса до «на юг», но в пределах оборота
    let yaw = Number.isNaN(a.yaw)
      ? loose
        ? 0
        : wrap(Math.PI / 2 - heading)
      : a.yaw * (Math.cos(heading) >= 0 ? 1 : -1);
    let headYaw = a.headYaw + (a.headPitch < -0.15 ? Math.sin(t * 9) * 0.16 * still : 0);
    if (this.mood === 'ride' || this.mood === 'fast') {
      // иногда оглядывается на зрителя
      const c = t % 7.5;
      const look = smoothstep(c, 5.2, 5.6) * (1 - smoothstep(c, 6.9, 7.3));
      const back = wrap(Math.PI / 2 - heading);
      yaw += look * back * 0.45;
      headYaw += look * back * 0.42;
    }
    const nod = still * Math.sin(t * 5.2) * 0.025;
    const seat = LOCO.driver;
    const torso = chain(
      base,
      about(seat, { rz: yaw, ry: a.lean + nod, rx: still * Math.sin(t * 2.6) * 0.03 }),
    );
    rig.set(LOCO_BONE.driver, torso);
    const neck: V3 = [seat[0], 0, 0.535];
    rig.set(
      LOCO_BONE.head,
      chain(
        torso,
        about(neck, { rz: headYaw, ry: a.headPitch - nod * 2, rx: still * Math.sin(t * 3.4) * 0.05 }),
      ),
    );
    const wave = Math.sin(t * 10.5) * a.wave;
    const sh = LOCO.shoulder;
    // правая рука модели — со стороны −y, левая — со стороны +y
    const right = chain(torso, about([seat[0], -0.092, sh], { rx: -(a.right[1] + wave), ry: -a.right[0] }));
    rig.set(LOCO_BONE.armR, right);
    rig.set(LOCO_BONE.armL, chain(torso, about([seat[0], 0.092, sh], { rx: a.left[1], ry: -a.left[0] })));
    if (a.flag > 0.05)
      rig.set(LOCO_BONE.flag, chain(right, about([seat[0] + 0.085, -0.19, sh - 0.13], { scale: a.flag })));
    else rig.hide(LOCO_BONE.flag);
    const flutter = still * (0.1 + this.chugKick * 0.25);
    rig.set(
      LOCO_BONE.scarf,
      chain(
        torso,
        about([seat[0] - 0.07, 0, seat[2] + 0.262], {
          rz: Math.sin(t * 6.4) * flutter,
          ry: -0.18 + Math.sin(t * 8.3) * flutter,
        }),
      ),
    );
  }

  private poseCar(rig: Rig, base: Mat, s: number, index: number): void {
    rig.set(CAR_BONE.body, base);
    CAR.axles.forEach((x, i) =>
      rig.set(CAR_BONE.axle1 + i, chain(base, about([x, 0, CAR.railZ + CAR.wheelR], { ry: s / CAR.wheelR }))),
    );
    const heading = this.units[index + 1]!.at.a;
    CAR.seats.forEach((x, i) => {
      const k = this.pegs[index]![i]!;
      if (k <= 0.01) {
        rig.hide(CAR_BONE.peg1 + i);
        return;
      }
      const hop = this.pegHop[index]![i]!;
      const t = this.clock * 2.3 + i * 2.1 + index;
      // пассажиры смотрят на зрителя, куда бы ни ехал вагон, и покачиваются
      const turn = wrap(-heading) * 0.86;
      rig.set(
        CAR_BONE.peg1 + i,
        chain(
          base,
          about([x, 0, CAR.seatZ], {
            at: [0, 0, hop],
            rz: turn + (this.calm ? 0 : Math.sin(t) * 0.12),
            rx: this.calm ? 0 : Math.sin(t * 1.3) * 0.05,
            scale: k,
          }),
        ),
      );
    });
  }

  /** Поставить спрайты на поле; глубина — по земле под серединой */
  private place(u: Unit): void {
    const x = u.at.x * UNIT;
    const y = u.at.y * UNIT * GROUND_Y;
    u.image.setPosition(x, y - u.lift).setVisible(u.visible);
    u.shade.setPosition(x, y).setVisible(u.visible);
    u.image.setDepth(u.at.y + (u.kind === 'driver' ? 0.06 : 0));
  }

  private draw(): void {
    const { engine } = this.art;
    if (engine.lost) return;
    engine.setCanvasSize(this.size.w, this.size.h);
    const entries: LiveEntry[] = this.units
      .filter((u) => u.visible)
      .map((u) => ({
        model: u.model,
        bones: u.rig.bones,
        center: u.centre,
        radius: u.radius,
        tile: u.tile,
        shadowTile: u.shadeTile,
        camera: FIELD_CAMERA,
      }));
    engine.renderLive(entries);
    this.texture.source[0]!.update();
  }

  /** Точка модели паровоза на экране: труба, будка */
  locoPoint(p: V3): { x: number; y: number } {
    return this.project(this.units[0]!, p, LOCO_BONE.body);
  }
  get chimney(): { x: number; y: number } {
    return this.locoPoint(LOCO.chimney);
  }
  /** Лунка вагона на экране */
  seat(car: number, i: number): { x: number; y: number; depth: number } {
    const u = this.units[car + 1]!;
    return { ...this.project(u, [CAR.seats[i]!, 0, CAR.seatZ], CAR_BONE.body), depth: u.at.y };
  }
  get loco(): OnRail {
    return this.units[0]!.at;
  }
  car(i: number): OnRail {
    return this.units[i + 1]!.at;
  }

  private project(u: Unit, p: V3, bone: number): { x: number; y: number } {
    const b = u.rig.bones;
    const o = bone * 12;
    const w = [0, 1, 2].map(
      (r) => b[o + r * 4]! * p[0] + b[o + r * 4 + 1]! * p[1] + b[o + r * 4 + 2]! * p[2] + b[o + r * 4 + 3]!,
    );
    return {
      x: (u.at.x + w[0]!) * UNIT,
      y: (u.at.y * GROUND_Y + w[1]! * GROUND_Y - w[2]! * HEIGHT_Y) * UNIT,
    };
  }

  setVisible(on: boolean): void {
    for (const u of this.units) {
      u.image.setAlpha(on ? 1 : 0);
      u.shade.setAlpha(on ? 1 : 0);
    }
  }

  destroy(): void {
    for (const u of this.units) {
      u.image.destroy();
      u.shade.destroy();
    }
    this.texture.destroy();
    const { manager } = this.texture;
    if (manager?.exists(this.textureKey)) manager.remove(this.textureKey);
  }
}

const DRIVER_BONES = [
  LOCO_BONE.driver,
  LOCO_BONE.head,
  LOCO_BONE.armL,
  LOCO_BONE.armR,
  LOCO_BONE.flag,
  LOCO_BONE.scarf,
];

const wrap = (a: number): number => {
  const t = Math.PI * 2;
  return ((((a + Math.PI) % t) + t) % t) - Math.PI;
};
const smoothstep = (x: number, a: number, b: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
