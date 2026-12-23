import { palette } from '../../config/palette';
import { MeshBuilder, brass, enamel, glow, turned, type V2, type V3 } from '../../shared/woodKit';
import type { SignalColor } from '../../core/events';
import { FACE_TILT } from './station';

const S = palette.signal;

/** Место столбика в клетке, высота оси крыла и огня */
export const SEMAPHORE = {
  spot: [-0.4, -0.37] as V2,
  pivot: [0, 0.035, 0.76] as V3,
  lamp: [0, 0.05, 0.5] as V3,
  lampR: 0.112,
  armLength: 0.5,
} as const;

/** Столбик с латунным шаром и чёрным щитком огня */
export function semaphorePostMesh(): MeshBuilder {
  const m = new MeshBuilder();
  turned(
    m,
    [
      [0, 0],
      [0.1, 0],
      [0.1, 0.03],
      [0.054, 0.05],
      [0.036, 0.09],
      [0.03, 0.4],
      [0.03, 0.84],
      [0, 0.84],
    ],
    enamel(S.post, { rough: 0.2, grain: 0.2 }),
    0.012,
    22,
  );
  m.use(enamel(S.arm, { grain: 0.1 }));
  for (const z of [0.13, 0.25]) m.group({ at: [0, 0, z] }, () => m.cylinder(0.0375, 0.055, 0.005, 22));
  m.use(brass(palette.loco.brass));
  m.group({ at: [0, 0, 0.87] }, () => m.ellipsoid(0.046));
  m.group({ at: [0, 0, 0.035] }, () => m.torus(0.082, 0.009, 24, 8));
  // щиток под огонь
  m.group({ at: [0, 0, SEMAPHORE.lamp[2]], rx: FACE_TILT }, () => {
    m.use(enamel('#201f22', { rough: 0.3, grain: 0 })).cylinder(0.142, 0.03, 0.01, 30);
    m.use(brass(palette.loco.brass));
    m.group({ at: [0, 0, 0.03] }, () => m.torus(0.13, 0.0095, 30, 8));
  });
  return m;
}

/** Крыло: белая доска в чёрную полоску, ось — в начале координат, лежит вправо (+x) */
export function semaphoreArmMesh(): MeshBuilder {
  const m = new MeshBuilder();
  const l = SEMAPHORE.armLength;
  const h = 0.075;
  m.group({ rx: FACE_TILT }, () => {
    // немецкий формсигнал: доска с круглым блином на конце
    const outline = (d: number): V2[] => {
      const r = h * 1.45 - d;
      const top = h - d;
      const a0 = Math.asin(top / r);
      const pts: V2[] = [
        [-0.09 + d, h * 0.72 - d],
        [-0.09 + d, -h * 0.72 + d],
      ];
      for (let i = 0; i <= 26; i++) {
        const a = -Math.PI + a0 + ((Math.PI * 2 - a0 * 2) * i) / 26;
        pts.push([l + Math.cos(a) * r, Math.sin(a) * r]);
      }
      return pts;
    };
    // тёмного на крыле ровно столько, чтобы читался рисунок: белое должно спорить с фетром 3 : 1
    m.use(enamel(S.armStripe, { grain: 0 })).extrude({ outer: outline(0) }, 0.026, 0.005);
    m.group({ at: [0, 0, 0.012] }, () =>
      m.use(enamel(S.arm, { grain: 0.1, rough: 0.2 })).extrude({ outer: outline(0.0045) }, 0.02, 0.004),
    );
    m.use(enamel(S.armStripe, { grain: 0 }));
    for (const x of [0.14, 0.24]) m.group({ at: [x, 0, 0.027] }, () => m.box(0.026, h * 1.8, 0.008, 0.002));
    m.group({ at: [l, 0, 0.026] }, () => m.cylinder(h * 0.4, 0.009, 0.003, 20));
    m.use(brass(palette.loco.brass));
    m.group({ at: [0, 0, 0.02] }, () => m.cylinder(0.034, 0.024, 0.008, 20));
  });
  return m;
}

/** Краска линзы: такая, чтобы после «проявки» на экране вышел ровно цвет огня из палитры */
const LENS: Record<SignalColor, string> = { green: '#38a961', yellow: '#d79a3d', red: '#e0322d' };

/** Огонь: выпуклая линза, светится сама. Центр — в начале координат. */
export function semaphoreLampMesh(color: SignalColor): MeshBuilder {
  const m = new MeshBuilder();
  m.group({ rx: FACE_TILT }, () => {
    m.use(glow(LENS[color])).ellipsoid(SEMAPHORE.lampR, SEMAPHORE.lampR, 0.05, 28);
  });
  return m;
}
