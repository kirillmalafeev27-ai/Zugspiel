import { palette } from '../../config/palette';
import type { Dir } from '../../core/pieces';
import { MeshBuilder, brass, enamel, mixCss, paint, woodGrain, type V2, type V3 } from '../../shared/woodKit';
import { clockFace } from './station';
import { gableRoof } from './house';

const D = palette.depot;

/** Центр циферблата депо для каждого направления выезда — сюда сцена ставит стрелку */
export const DEPOT_CLOCK: Record<0 | 1 | 3, V3> = {
  0: [0, -0.33, 0.8],
  1: [0, -0.34, 0.74],
  3: [0, -0.34, 0.74],
};
export const DEPOT_CLOCK_R = 0.13;
/** Сколько промежуточных положений ворот печётся */
export const GATE_FRAMES = 6;

function plankWall(m: MeshBuilder, w: number, h: number, color: string, seed: number): void {
  // стена из вертикальных досок на глухой подложке: лежит в плоскости x–z, центр по x
  m.use(paint(mixCss(color, palette.depot.door, 0.6), { grain: 0.5 }));
  m.box(w - 0.02, 0.03, h - 0.01, 0.004);
  const n = Math.max(3, Math.round(w / 0.11));
  for (let i = 0; i < n; i++) {
    m.use(
      paint(mixCss(color, '#ffffff', ((i * 37) % 10) / 90), {
        seed: (seed + i * 0.17) % 1,
        grain: 0.7,
        axis: 'z',
      }),
    );
    m.group({ at: [-w / 2 + ((i + 0.5) * w) / n, 0, 0] }, () => m.box(w / n - 0.006, 0.05, h, 0.008));
  }
}

/**
 * Депо-сарай насквозь: крыша открыта посередине, чтобы паровоз и машинист были видны.
 * `out` — курс выезда: 0 вглубь, 1 вправо, 3 влево.
 */
export function depotMesh(out: 0 | 1 | 3): MeshBuilder {
  const m = new MeshBuilder();
  const beam = enamel(D.door, { axis: 'x', rough: 0.3 });
  const roof = enamel(D.roof, { axis: 'x', rough: 0.24, seed: 0.7 });
  m.use(enamel(mixCss(D.wall, D.roof, 0.85), { axis: 'x', rough: 0.45, grain: 0.8 }));
  m.box(0.98, 0.98, 0.024, 0.01);

  if (out === 0) {
    // боковые стены и скаты по краям, посередине — стропила
    for (const s of [-1, 1]) {
      m.group({ at: [s * 0.43, 0, 0.02], rz: Math.PI / 2 }, () =>
        plankWall(m, 0.92, 0.46, D.wall, 0.2 + s * 0.1),
      );
      for (let i = 0; i < 3; i++) {
        m.use({ ...roof, seed: (0.2 + i * 0.2 + (s > 0 ? 0.5 : 0)) % 1, axis: 'y' });
        m.group({ at: [s * (0.47 - i * 0.066), 0, 0.475 + i * 0.038], ry: s * 0.5 }, () =>
          m.box(0.092, 1.02, 0.026, 0.008),
        );
      }
    }
    m.use(beam);
    for (const y of [0.44, 0.0]) {
      m.group({ at: [0, y, 0.6] }, () => m.box(0.72, 0.045, 0.045, 0.008));
    }
    for (const s of [-1, 1]) m.group({ at: [s * 0.4, 0.46, 0.02] }, () => m.box(0.07, 0.07, 0.6, 0.01));
    // портал с часами
    for (const s of [-1, 1]) m.group({ at: [s * 0.41, -0.45, 0.02] }, () => m.box(0.08, 0.08, 0.6, 0.012));
    m.group({ at: [0, -0.45, 0.56] }, () => m.box(0.94, 0.07, 0.075, 0.012));
    const gable: V2[] = [
      [-0.3, 0],
      [0.3, 0],
      [0.2, -0.2],
      [0, -0.42],
      [-0.2, -0.2],
    ];
    m.use(paint(D.wall, { axis: 'y', seed: 0.8, grain: 0.7 }));
    m.group({ at: [0, -0.47, 0.62], rx: -Math.PI / 2 }, () => m.extrude({ outer: gable }, 0.05, 0.01));
    m.group({ at: DEPOT_CLOCK[0] }, () => clockFace(m, DEPOT_CLOCK_R, D.door));
  } else {
    // путь слева направо: высокая задняя стена с часами, спереди — низкий борт
    m.group({ at: [0, -0.44, 0.02] }, () => plankWall(m, 0.94, 0.56, D.wall, 0.3));
    m.group({ at: [0, 0.445, 0.02] }, () => plankWall(m, 0.94, 0.15, D.wall, 0.6));
    m.use(beam);
    m.group({ at: [0, 0.445, 0.165] }, () => m.box(0.98, 0.07, 0.03, 0.008));
    for (const s of [-1, 1]) {
      m.group({ at: [s * 0.45, -0.44, 0.02] }, () => m.box(0.08, 0.08, 0.72, 0.012));
      m.group({ at: [s * 0.45, 0.44, 0.02] }, () => m.box(0.08, 0.08, 0.42, 0.012));
      // стропильная балка от высокой стены к низкой
      const l = Math.hypot(0.88, 0.24);
      m.group({ at: [s * 0.45, 0, 0.56], rx: -Math.atan2(0.26, 0.88) }, () =>
        m.box(0.05, l + 0.06, 0.045, 0.008),
      );
    }
    // узкий скат у задней стены
    for (let i = 0; i < 3; i++) {
      m.use({ ...roof, seed: (0.1 + i * 0.27) % 1 });
      m.group({ at: [0, -0.46 + i * 0.075, 0.72 - i * 0.028], rx: -0.36 }, () =>
        m.box(1.04, 0.1, 0.026, 0.008),
      );
    }
    m.group({ at: DEPOT_CLOCK[out] }, () => clockFace(m, DEPOT_CLOCK_R, D.door));
  }
  void gableRoof;
  return m;
}

/** Ворота депо: две створки, `open` 0..1 — насколько распахнуты */
export function gateMesh(out: 0 | 1 | 3, open: number): MeshBuilder {
  const m = new MeshBuilder();
  const turnTo: Record<0 | 1 | 3, number> = { 0: 0, 1: Math.PI / 2, 3: -Math.PI / 2 };
  const angle = open * 1.72;
  // ворота смотрят «вглубь» (−y) и поворачиваются вместе с депо
  m.group({ rz: turnTo[out] }, () => {
    for (const s of [-1, 1]) {
      m.group({ at: [s * 0.365, -0.49, 0.06], rz: s * angle }, () => {
        const w = 0.35;
        for (let i = 0; i < 3; i++) {
          m.use(
            enamel(mixCss(D.door, '#ffffff', i === 1 ? 0.1 : 0.03), {
              axis: 'z',
              seed: 0.2 + i * 0.3,
              grain: 0.8,
              rough: 0.3,
            }),
          );
          m.group({ at: [-s * ((i + 0.5) * (w / 3)), 0, 0] }, () => m.box(w / 3 - 0.006, 0.034, 0.44, 0.007));
        }
        m.use(paint(D.wall, { axis: 'x', grain: 0.6 }));
        for (const z of [0.07, 0.33])
          m.group({ at: [-s * (w / 2), 0, z] }, () => m.box(w - 0.02, 0.05, 0.036, 0.007));
        m.use(brass(palette.loco.brass));
        m.group({ at: [-s * (w - 0.04), -0.022, 0.23] }, () => m.ellipsoid(0.016));
        m.group({ at: [-s * (w - 0.04), 0.022, 0.23] }, () => m.ellipsoid(0.016));
      });
    }
  });
  void woodGrain;
  return m;
}

export const gateDirs: readonly Dir[] = [0, 1, 3];
