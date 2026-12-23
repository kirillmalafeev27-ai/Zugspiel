import { palette } from '../../config/palette';
import { MeshBuilder, brass, enamel, mixCss, paint, turned, type V3 } from '../../shared/woodKit';
import { clockFace } from './station';

const D = palette.depot;

/** Куда выезжает паровоз на экране: вглубь (портрет) или вправо (ландшафт) */
export type Out = 0 | 1;
/** Центр циферблата депо — сюда сцена ставит стрелку */
export const DEPOT_CLOCK: Record<Out, V3> = { 0: [0, 0.5, 0.5], 1: [0, -0.2, 0.62] };
export const DEPOT_CLOCK_R = 0.128;
/** Сколько положений ворот печётся: от закрытых до распахнутых */
export const GATE_FRAMES = 7;

/** Стена из крашеных досок на глухой подложке: лежит в плоскости x–z, центр по x */
function plankWall(m: MeshBuilder, w: number, h: number, seed: number): void {
  m.use(paint(mixCss(D.wall, D.door, 0.6), { grain: 0.5 }));
  m.box(w - 0.02, 0.03, h - 0.01, 0.004);
  const n = Math.max(3, Math.round(w / 0.11));
  for (let i = 0; i < n; i++) {
    m.use(
      paint(mixCss(D.wall, palette.white, ((i * 37) % 10) / 90), {
        seed: (seed + i * 0.17) % 1,
        grain: 0.7,
        axis: 'z',
      }),
    );
    m.group({ at: [-w / 2 + ((i + 0.5) * w) / n, 0, 0] }, () => m.box(w / n - 0.006, 0.05, h, 0.008));
  }
}

const post = (m: MeshBuilder, x: number, y: number, h: number): void => {
  m.group({ at: [x, y, 0.02] }, () => {
    m.use(enamel(D.door, { axis: 'z', rough: 0.3, grain: 0.7 })).box(0.075, 0.075, h, 0.012);
    m.group({ at: [0, 0, h] }, () =>
      turned(
        m,
        [
          [0, 0],
          [0.05, 0],
          [0.05, 0.016],
          [0.02, 0.024],
          [0.034, 0.05],
          [0, 0.08],
        ],
        brass(palette.loco.brass),
        0.008,
        16,
      ),
    );
  });
};

/**
 * Депо-навес насквозь: крыша открыта посередине, чтобы паровоз и машинист были видны.
 * Задняя часть лежит под паровозом, передняя — поверх него.
 */
export function depotMesh(out: Out, part: 'back' | 'front'): MeshBuilder {
  const m = new MeshBuilder();
  const roof = (i: number): ReturnType<typeof enamel> =>
    enamel(mixCss(D.roof, palette.white, 0.05 + (i % 2) * 0.05), {
      rough: 0.24,
      seed: (0.15 + i * 0.27) % 1,
      axis: out === 0 ? 'y' : 'x',
    });
  const beam = enamel(D.door, { axis: 'x', rough: 0.28 });
  if (part === 'back') {
    m.use(enamel(mixCss(D.wall, D.roof, 0.85), { axis: 'x', rough: 0.45, grain: 0.8 }));
    m.box(0.98, 0.98, 0.024, 0.01);
  }

  if (out === 0) {
    if (part === 'back') {
      for (const s of [-1, 1]) {
        m.group({ at: [s * 0.45, 0, 0.02], rz: Math.PI / 2 }, () => plankWall(m, 0.9, 0.3, 0.2 + s * 0.1));
        for (let i = 0; i < 3; i++) {
          m.use(roof(i + (s > 0 ? 3 : 0)));
          m.group({ at: [s * (0.5 - i * 0.062), 0, 0.315 + i * 0.035], ry: s * 0.5 }, () =>
            m.box(0.088, 1.0, 0.026, 0.008),
          );
        }
      }
      return m;
    }
    // ближний портал с часами: под ним из-за края стола приходят вагоны
    for (const s of [-1, 1]) post(m, s * 0.44, 0.47, 0.42);
    m.use(beam);
    m.group({ at: [0, 0.47, 0.385] }, () => m.box(0.86, 0.06, 0.07, 0.012));
    m.group({ at: [0, 0.455, 0.45] }, () => m.box(0.4, 0.05, 0.05, 0.012));
    m.group({ at: DEPOT_CLOCK[0] }, () => clockFace(m, DEPOT_CLOCK_R, D.door));
    return m;
  }

  if (part === 'back') {
    m.group({ at: [0, -0.45, 0.02] }, () => plankWall(m, 0.94, 0.44, 0.3));
    for (const s of [-1, 1]) post(m, s * 0.45, -0.45, 0.46);
    for (let i = 0; i < 4; i++) {
      m.use(roof(i));
      m.group({ at: [0, -0.47 + i * 0.068, 0.545 - i * 0.026], rx: -0.36 }, () =>
        m.box(1.02, 0.092, 0.026, 0.008),
      );
    }
    m.group({ at: DEPOT_CLOCK[1] }, () => clockFace(m, DEPOT_CLOCK_R, D.door));
    return m;
  }
  m.group({ at: [0, 0.45, 0.02] }, () => plankWall(m, 0.9, 0.1, 0.6));
  m.use(beam);
  m.group({ at: [0, 0.45, 0.115] }, () => m.box(0.92, 0.066, 0.028, 0.008));
  for (const s of [-1, 1]) post(m, s * 0.45, 0.45, 0.2);
  return m;
}

/** Ворота депо: две низкие створки; `open` 0..1 — насколько распахнуты */
export function gateMesh(out: Out, open: number): MeshBuilder {
  const m = new MeshBuilder();
  const angle = open * 2.94;
  // нарисованы для выезда вглубь (−y) и поворачиваются вместе с депо
  m.group({ rz: out === 0 ? 0 : Math.PI / 2 }, () => {
    for (const s of [-1, 1]) {
      m.group({ at: [s * 0.4, -0.532, 0.03], rz: s * angle }, () => {
        const w = 0.385;
        for (let i = 0; i < 3; i++) {
          m.use(
            enamel(mixCss(D.door, palette.white, i === 1 ? 0.1 : 0.03), {
              axis: 'z',
              seed: 0.2 + i * 0.3,
              grain: 0.8,
              rough: 0.3,
            }),
          );
          m.group({ at: [-s * ((i + 0.5) * (w / 3)), 0, 0] }, () => m.box(w / 3 - 0.005, 0.03, 0.22, 0.007));
        }
        m.use(paint(D.wall, { axis: 'x', grain: 0.6 }));
        for (const z of [0.03, 0.15])
          m.group({ at: [-s * (w / 2), 0, z] }, () => m.box(w - 0.02, 0.044, 0.032, 0.007));
        m.use(brass(palette.loco.brass));
        for (const y of [-0.02, 0.02])
          m.group({ at: [-s * (w - 0.036), y, 0.115] }, () => m.ellipsoid(0.015));
      });
    }
  });
  return m;
}
