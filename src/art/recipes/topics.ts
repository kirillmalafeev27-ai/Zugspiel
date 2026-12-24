import { palette } from '../../config/palette';
import { MeshBuilder, brass, enamel, mixCss, woodGrain, type Material } from '../../shared/woodKit';
import { SIDE_CAMERA } from '../../shared/toy3d/engine';
import { glyphs } from '../glyphs';
import { AXLE_Z, LOCO, LOCO_SIDE, buildLoco, buffer, wheel, wheelLook } from './loco';
import { houseMesh } from './house';
import { treeMesh } from './tree';

/**
 * Состав на экране тем: каждая выбранная тема едет в своём вагоне. Снимается почти сбоку, нос
 * паровоза смотрит влево. Колёса вагонов — отдельные картинки: они крутятся, когда вагон подъезжает.
 */
export const WAGON = {
  length: 1.56,
  /** дощечка с названием: середина и размеры */
  label: { z: 0.405, w: 1.3, h: 0.37 },
  /** к зрителю от середины вагона: колёса и дощечка */
  near: { wheel: 0.2, label: 0.25 },
  axles: [-0.5, 0.5] as const,
  wheelR: 0.125,
  railZ: 0.05,
} as const;

/** На сколько единиц точка (y, z) выше начала координат на снимке сбоку */
export const liftOf = (y: number, z: number): number => SIDE_CAMERA.up[1] * y + SIDE_CAMERA.up[2] * z;

const F = palette.frame;
const GOLD = brass(palette.loco.brass);
const BIRCH = palette.ui.birch;

const LOCO_SCALE = 1.2;
export type Cargo = 'letters' | 'bricks' | 'horn';
/** Чем вагоны отличаются: краска рамы и что лежит в кузове */
export const WAGONS: readonly { color: string; cargo: Cargo; text?: string }[] = [
  { color: palette.people.blue, cargo: 'letters', text: 'ÄÖÜ' },
  { color: palette.people.purple, cargo: 'letters', text: 'ẞ?!' },
  { color: palette.loco.body, cargo: 'letters', text: 'der' },
  { color: palette.people.brown, cargo: 'letters', text: 'ABC' },
  { color: palette.cars.blue, cargo: 'letters', text: 'ich' },
  { color: palette.people.purple, cargo: 'bricks' },
  { color: palette.people.blue, cargo: 'horn' },
];
export const BRICKS_WAGON = 5;
export const HORN_WAGON = 6;

/** Паровоз в профиль, без колёс на ближнем борту: они и дышло — отдельные картинки и крутятся */
export function profileLocoMesh(): MeshBuilder {
  const m = new MeshBuilder();
  // рядом с высокими вагонами паровоз чуть крупнее, чем на поле: он здесь главный
  m.group({ rz: Math.PI, scale: LOCO_SCALE }, () => buildLoco(m, [1]));
  return m;
}

/** Кубик с буквой на передней грани */
function letterBlock(m: MeshBuilder, x: number, s: number, ch: string, color: string, turn: number): void {
  m.group({ at: [x, 0.02, 0.575], ry: turn }, () => {
    m.use(woodGrain(BIRCH, { axis: 'x', seed: 0.2 + x, grain: 0.8 })).box(s, s, s, 0.03, 3);
    m.group({ at: [0, s / 2 - 0.002, s / 2], rx: -Math.PI / 2 }, () => {
      m.use(enamel(color, { rough: 0.2 }));
      const { list, width } = glyphs(ch);
      const k = Math.min(s * 0.62, (s * 0.7) / width);
      for (const g of list)
        m.group({ at: [g.x * k, 0, 0], scale: [k, k, 1] }, () => {
          for (const shape of g.shapes) m.extrude(shape, 0.02, 0.008, { segs: 2 });
        });
    });
  });
}

/** Латунный раструб граммофона на колодке: «послушай» */
export function buildHorn(m: MeshBuilder): void {
  m.use(woodGrain(F.wood, { axis: 'x', seed: 0.4 })).box(0.4, 0.34, 0.09, 0.025, 3);
  m.group({ at: [0, 0, 0.09] }, () => m.box(0.3, 0.25, 0.06, 0.02, 3));
  m.use(GOLD);
  m.tube(
    [
      [-0.05, 0, 0.14],
      [-0.08, 0, 0.24],
      [-0.06, 0.02, 0.34],
      [0.0, 0.05, 0.41],
      [0.06, 0.09, 0.45],
    ],
    0.026,
    14,
  );
  // раструб смотрит вправо-вверх и чуть на зрителя: видно, как внутри играет свет
  m.group({ at: [0.05, 0.08, 0.44], rz: 0.75 }, () =>
    m.group({ ry: Math.PI / 2 - 0.42 }, () =>
      m.lathe(
        [
          [0.024, 0],
          [0.036, 0.07],
          [0.062, 0.15],
          [0.115, 0.23],
          [0.2, 0.29],
          [0.262, 0.305],
          [0.268, 0.318],
          [0.255, 0.322],
          [0.19, 0.305],
          [0.1, 0.245],
          [0.048, 0.16],
          [0.02, 0.075],
          [0, 0.06],
        ],
        { round: 0.008, seg: 44 },
      ),
    ),
  );
}
export function hornMesh(): MeshBuilder {
  const m = new MeshBuilder();
  buildHorn(m);
  return m;
}

/** Открытый вагон с высоким бортом: на борту дощечка под название темы, внутри — груз */
export function wagonMesh(kind: number): MeshBuilder {
  const m = new MeshBuilder();
  const { color, cargo, text = '' } = WAGONS[kind]!;
  const { length: L } = WAGON;
  const paintwork: Material = enamel(color, { axis: 'x', seed: 0.2 + kind * 0.13, rough: 0.15 });
  // рама, буфера и сцепки
  m.use(enamel(palette.loco.wheels, { rough: 0.35 }));
  m.group({ at: [0, 0, 0.13] }, () => m.box(L - 0.12, 0.24, 0.07, 0.012));
  for (const x of WAGON.axles) m.group({ at: [x, 0.2, 0.14] }, () => m.box(0.2, 0.05, 0.09, 0.014));
  m.use(paintwork);
  m.group({ at: [0, 0, 0.19] }, () => m.box(L - 0.04, 0.46, 0.045, 0.014));
  for (const d of [1, -1]) {
    for (const s of [1, -1]) buffer(m, d * (L / 2 - 0.03), s * 0.13, 0.175, d);
    m.use(GOLD);
    m.tube(
      [
        [d * (L / 2 - 0.03), 0, 0.18],
        [d * (L / 2 + 0.02), 0, 0.18],
        [d * (L / 2 + 0.035), 0, 0.205],
      ],
      0.012,
      8,
    );
  }
  // борта из досок, стойки и дощечка под название
  const top = 0.23;
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++) {
      m.use(
        woodGrain(mixCss(F.light, F.wood, 0.3 + i * 0.12), {
          axis: 'x',
          seed: 0.15 + i * 0.3 + kind * 0.1,
          grain: 1,
        }),
      );
      m.group({ at: [0, s * 0.215, top + i * 0.125] }, () => m.box(L - 0.08, 0.035, 0.118, 0.012));
    }
  for (const s of [-1, 1]) {
    m.use(woodGrain(F.wood, { axis: 'y', seed: 0.7 }));
    m.group({ at: [s * (L / 2 - 0.06), 0, top] }, () => m.box(0.035, 0.42, 0.368, 0.012));
  }
  m.use(paintwork);
  for (const s of [-1, 1])
    m.group({ at: [s * (L / 2 - 0.075), 0.236, top - 0.01] }, () => m.box(0.06, 0.03, 0.395, 0.012));
  m.use(GOLD);
  for (const sx of [-1, 1])
    for (const z of [0.29, 0.415, 0.54])
      m.group({ at: [sx * (L / 2 - 0.075), 0.254, z] }, () => m.ellipsoid(0.014, 0.008, 0.014, 10));
  const { w, h, z } = WAGON.label;
  m.group({ at: [0, 0.233, z], rx: -Math.PI / 2 }, () => {
    m.use(paintwork).box(w, h, 0.016, 0.03, 2);
    m.use(woodGrain(BIRCH, { axis: 'x', seed: 0.3 + kind * 0.2 }));
    m.group({ at: [0, 0, 0.012] }, () => m.box(w - 0.05, h - 0.05, 0.014, 0.022, 2));
  });
  // груз выглядывает поверх борта
  if (cargo === 'letters') {
    const tints = [palette.people.blue, palette.people.brown, palette.people.purple];
    [...text].forEach((ch, i) => {
      const s = 0.3 + ((i * 7 + kind * 3) % 3) * 0.02;
      const x = (i - (text.length - 1) / 2) * 0.4 + ((kind * 5 + i * 3) % 4) * 0.02 - 0.03;
      letterBlock(m, x, s, ch, tints[(i + kind) % 3]!, (((i * 5 + kind * 2) % 5) - 2) * 0.045);
    });
  } else if (cargo === 'bricks') {
    // части предложения: бруски разной длины, их и расставляют по порядку
    let x = -0.6;
    [0.34, 0.22, 0.42, 0.18].forEach((b, i) => {
      m.use(woodGrain(mixCss(BIRCH, F.light, (i % 2) * 0.4), { axis: 'x', seed: 0.3 + i * 0.2, grain: 0.9 }));
      m.group({ at: [x + b / 2, 0.02, 0.58 + (i % 2) * 0.035], ry: (i - 1.5) * 0.04 }, () =>
        m.box(b, 0.2, 0.17, 0.03, 3),
      );
      x += b + 0.02;
    });
  } else m.group({ at: [-0.08, 0, 0.5], scale: 0.92 }, () => buildHorn(m));
  return m;
}

const K = LOCO_SCALE;
const near = LOCO_SIDE.wheel * K;
/** Ходовая часть ближнего борта: где стоят оси (от середины паровоза) и какого радиуса колёса */
export const RUNNING = {
  drivers: LOCO.axles.map((x) => ({ x: -x * K, lift: liftOf(near, AXLE_Z * K) })),
  pilot: { x: -LOCO.pilotX * K, lift: liftOf(near, (LOCO.railZ + LOCO.pilotR) * K) },
  driverR: LOCO.wheelR * K,
  pilotR: LOCO.pilotR * K,
  rod: {
    x: (-(LOCO.axles[0] + LOCO.axles[2]) / 2) * K,
    lift: liftOf(LOCO_SIDE.rod * K, AXLE_Z * K),
    crank: LOCO.crank * K,
  },
} as const;

/** Ведущее колесо с пальцем: палец смотрит вправо */
export function driverWheelMesh(): MeshBuilder {
  const m = new MeshBuilder();
  wheel(m, RUNNING.driverR, 0.052 * K, wheelLook, RUNNING.rod.crank);
  return m;
}
export function pilotWheelMesh(): MeshBuilder {
  const m = new MeshBuilder();
  wheel(m, RUNNING.pilotR, 0.052 * K, wheelLook);
  return m;
}
/** Дышло: латунный брус, который связывает ведущие колёса */
export function rodMesh(): MeshBuilder {
  const m = new MeshBuilder();
  const length = (LOCO.axles[2] - LOCO.axles[0] + 0.05) * K;
  m.use(GOLD);
  m.group({ at: [0, 0, -0.012 * K] }, () => m.box(length, 0.014 * K, 0.024 * K, 0.006));
  for (const x of LOCO.axles)
    m.group({ at: [(x - (LOCO.axles[0] + LOCO.axles[2]) / 2) * -K, 0, 0], rx: -Math.PI / 2 }, () =>
      m.cylinder(0.021 * K, 0.012 * K, 0.004, 18),
    );
  return m;
}

/** Колесо вагона лицом к зрителю */
export function wagonWheelMesh(): MeshBuilder {
  const m = new MeshBuilder();
  wheel(m, WAGON.wheelR, 0.05, { rim: palette.loco.wheels, spoke: palette.metal.spoke });
  return m;
}

/** Ёлочки и домик — задник, мимо которого едет состав */
export const SCENERY = {
  tree0: () => treeMesh(0, 12),
  tree1: () => treeMesh(2, 31),
  house: () => houseMesh(1, 9),
} as const;
