import { palette } from '../../config/palette';
import { MeshBuilder, brass, enamel, mixCss, woodGrain } from '../../shared/woodKit';
import { buffer, wheel } from './loco';
import { PASSENGERS, arm, pegBody, personHead } from './people';

export const CAR_BONE = { body: 0, axle1: 1, axle2: 2, peg1: 3, peg2: 4, peg3: 5 } as const;

export const CAR = {
  front: 0.33,
  back: -0.33,
  wheelR: 0.086,
  railZ: 0.05,
  axles: [0.19, -0.19] as const,
  /** лунки для пассажиров */
  seats: [0.185, 0, -0.185] as const,
  seatZ: 0.29,
  pegScale: 0.84,
} as const;

/** Вагон с тремя лунками; `seated` — скольких пассажиров показать (для неподвижных картинок) */
export function carMesh(index: 0 | 1, seated = 3): MeshBuilder {
  const m = new MeshBuilder();
  const { blue, cream, roof } = palette.cars;
  const [main, trim] = index === 0 ? [blue, cream] : [cream, blue];
  const hull = enamel(main, { seed: 0.3 + index * 0.4, axis: 'x', rough: 0.14 });
  const gold = brass(palette.loco.brass);

  m.use(enamel(palette.loco.wheels, { rough: 0.35 }));
  m.group({ at: [0, 0, 0.125] }, () => m.box(0.54, 0.2, 0.06, 0.01));
  m.use(enamel(roof, { axis: 'x', rough: 0.3 }));
  m.group({ at: [0, 0, 0.17] }, () => m.box(0.6, 0.39, 0.03, 0.01));
  m.use(hull);
  m.group({ at: [0, 0, 0.195] }, () => m.box(0.57, 0.36, 0.115, 0.03, 3));
  // цветная полоса по борту
  m.use(enamel(trim, { axis: 'x', grain: 0.3 }));
  for (const s of [1, -1]) {
    m.group({ at: [0, s * 0.181, 0.24], rx: (-s * Math.PI) / 2 }, () => m.box(0.5, 0.032, 0.007, 0.003));
    m.use(gold);
    for (const x of [-0.225, 0.225])
      m.group({ at: [x, s * 0.183, 0.24] }, () => m.ellipsoid(0.011, 0.008, 0.011, 10));
    m.use(enamel(trim, { axis: 'x', grain: 0.3 }));
  }
  // лунки
  for (const x of CAR.seats) {
    m.use(enamel(mixCss(main, palette.deep.seat, 0.62), { grain: 0.2, rough: 0.5 }));
    m.group({ at: [x, 0, 0.303] }, () => m.cylinder(0.078, 0.009, 0.003, 24));
    m.use(gold);
    m.group({ at: [x, 0, 0.312] }, () => m.torus(0.081, 0.0075, 26, 8));
  }
  for (const s of [1, -1]) for (const d of [1, -1]) buffer(m, d * 0.3, s * 0.12, 0.165, d);
  m.use(gold);
  m.tube(
    [
      [0.3, 0, 0.175],
      [0.345, 0, 0.175],
      [0.36, 0, 0.2],
    ],
    0.011,
    8,
  );
  m.tube(
    [
      [-0.3, 0, 0.175],
      [-0.345, 0, 0.175],
      [-0.36, 0, 0.2],
    ],
    0.011,
    8,
  );

  CAR.axles.forEach((x, i) =>
    m.withBone(CAR_BONE.axle1 + i, () => {
      for (const s of [1, -1]) {
        m.group({ at: [x, s * 0.16, CAR.railZ + CAR.wheelR], rz: s > 0 ? 0 : Math.PI }, () =>
          wheel(m, CAR.wheelR, 0.05, { rim: palette.loco.wheels, spoke: palette.metal.spoke }),
        );
      }
    }),
  );

  // пассажиры: те же фигурки, что ждали на платформе
  CAR.seats.slice(0, seated).forEach((x, i) => {
    const look = PASSENGERS[index * 3 + i]!;
    m.withBone(CAR_BONE.peg1 + i, () => {
      m.group({ at: [x, 0, CAR.seatZ], scale: CAR.pegScale }, () => {
        m.group({ at: [0, 0, -0.026] }, () => {
          pegBody(m, look, { base: false });
          const up = i !== 1;
          arm(
            m,
            1,
            [0.075, 0.01, 0.23],
            0.14,
            0.03,
            look.coat,
            palette.people.skin,
            up ? 2.6 : 0.4,
            up ? 0.5 : 0.4,
          );
          arm(
            m,
            -1,
            [-0.075, 0.01, 0.23],
            0.13,
            0.03,
            look.coat,
            palette.people.skin,
            i === 1 ? 2.7 : 0.3,
            0.45,
          );
          m.group({ at: [0, 0.004, 0.374], rx: 0.1 }, () => personHead(m, look));
        });
      });
    });
  });
  void woodGrain;
  return m;
}
