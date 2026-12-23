import { palette } from '../../config/palette';
import { DIRS, type Dir } from '../../core/pieces';
import { MeshBuilder, brass, enamel, mixCss, paint, turned, type V3 } from '../../shared/woodKit';
import { FIELD_CAMERA } from '../../shared/toy3d/engine';
import { glyphs } from '../glyphs';
import { BASE_COLOR, frontWindow, gableRoof, gableWalls } from './house';
import { trackMesh } from './track';

const S = palette.station;
/** Наклон табличек и циферблатов: плоскость смотрит прямо на зрителя */
export const FACE_TILT = -Math.acos(FIELD_CAMERA.fwd[2]);

/** Где у вокзала циферблат — сцена кладёт сверху бегущую стрелку */
export const STATION_CLOCK: Record<0 | 1, V3> = { 0: [0.62, 0.42, 0.68], 1: [0, -0.4, 0.8] };
export const STATION_CLOCK_R = 0.1;
/** Крашеные доски перронов и платформ: темнее бука, чтобы рельсы на них читались */
export const DECK_COLOR = mixCss(S.wall, S.roof, 0.86);

/** Циферблат, повёрнутый к зрителю: центр — в начале координат */
export function clockFace(m: MeshBuilder, r: number, rim: string): void {
  m.group({ rx: FACE_TILT }, () => {
    m.group({ at: [0, 0, -0.05] }, () => {
      m.use(brass(palette.loco.brass)).cylinder(r * 1.16, 0.062, 0.012, 32);
      m.group({ at: [0, 0, 0.055] }, () =>
        m.use(enamel(S.clock, { rough: 0.1, grain: 0 })).cylinder(r, 0.014, 0.003, 32),
      );
      m.group({ at: [0, 0, 0.066] }, () => m.use(enamel(rim, { grain: 0 })).torus(r * 1.0, r * 0.075, 32, 8));
      m.use(enamel(S.sign, { grain: 0 }));
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const big = i % 3 === 0;
        m.group({ at: [Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78, 0.068], rz: a }, () =>
          m.box(r * (big ? 0.24 : 0.13), r * (big ? 0.1 : 0.06), 0.005, 0.002),
        );
      }
    });
  });
}

/** Вывеска: тёмно-синяя доска с выпиленными кремовыми буквами, лицом к зрителю */
export function signBoard(m: MeshBuilder, text: string, w: number, h: number): void {
  m.group({ rx: FACE_TILT }, () => {
    m.use(brass(palette.loco.brass)).box(w + 0.045, h + 0.045, 0.03, 0.012);
    m.group({ at: [0, 0, 0.022] }, () => m.use(enamel(S.sign, { axis: 'x' })).box(w, h, 0.02, 0.008));
    const { list, width } = glyphs(text, { spacing: 0.09 });
    const k = Math.min((w - 0.08) / width, h * 0.62);
    m.use(enamel('#fdf6e6', { grain: 0.05 }));
    for (const g of list)
      m.group({ at: [g.x * k, 0, 0.04], scale: [k, k, 1] }, () => {
        for (const shape of g.shapes) m.extrude(shape, 0.016, 0.004, { segs: 2 });
      });
  });
}

/** Буферный упор нараспашку: столбик со створкой, отведённой в сторону, и синий вымпел */
function openBuffer(m: MeshBuilder, side: number): void {
  const x = side * 0.395;
  m.group({ at: [x, 0, 0] }, () => {
    turned(
      m,
      [
        [0, 0],
        [0.042, 0],
        [0.036, 0.03],
        [0.026, 0.05],
        [0.026, 0.36],
        [0, 0.37],
      ],
      enamel(S.wall, { grain: 0.2 }),
      0.008,
      18,
    );
    m.use(enamel(S.buffer, { grain: 0 }));
    for (const z of [0.1, 0.2, 0.3]) m.group({ at: [0, 0, z] }, () => m.cylinder(0.0285, 0.045, 0.004, 18));
    m.use(brass(palette.loco.brass));
    m.group({ at: [0, 0, 0.385] }, () => m.ellipsoid(0.034));
    // створка отведена вдоль пути
    m.use(enamel(S.wall, { grain: 0.2 }));
    m.group({ at: [side * 0.015, 0.1, 0.2] }, () => m.box(0.026, 0.17, 0.062, 0.008));
    m.use(enamel(S.buffer, { grain: 0 }));
    for (const y of [0.06, 0.13])
      m.group({ at: [side * 0.015, y, 0.199] }, () => m.box(0.0275, 0.032, 0.064, 0.008));
    m.group({ at: [-side * 0.004, 0.155, 0.232], ry: (-side * Math.PI) / 2 }, () =>
      m.cylinder(0.03, 0.026, 0.006, 16),
    );
  });
}

/** Закрытый конец пути: упор-перекладина (этот край — за полем) */
function closedBuffer(m: MeshBuilder): void {
  m.use(enamel(S.buffer, { grain: 0.1 }));
  for (const s of [-1, 1]) m.group({ at: [s * 0.2, 0, 0.09] }, () => m.box(0.05, 0.06, 0.22, 0.01));
  m.use(enamel(S.wall, { grain: 0.2 }));
  m.group({ at: [0, 0.02, 0.24] }, () => m.box(0.62, 0.05, 0.08, 0.012));
  m.use(enamel(S.buffer, { grain: 0 }));
  for (const x of [-0.21, -0.07, 0.07, 0.21])
    m.group({ at: [x, 0.021, 0.239] }, () => m.box(0.07, 0.052, 0.082, 0.012));
}

/** Концы пути вокзала: открытые — с упорами нараспашку */
function trackEnds(m: MeshBuilder, axis: 0 | 1, open: readonly boolean[]): void {
  const ends: Dir[] = axis === 0 ? [0, 2] : [1, 3];
  ends.forEach((d, i) => {
    m.group({ rz: (d * Math.PI) / 2 }, () =>
      m.group({ at: [0, -0.45, 0] }, () => {
        if (open[i]) {
          openBuffer(m, 1);
          openBuffer(m, -1);
        } else closedBuffer(m);
      }),
    );
  });
  void DIRS;
}

function building(m: MeshBuilder, w: number, d: number): void {
  const wall = paint(S.wall, { seed: 0.3 });
  const roof = enamel(S.roof, { axis: 'x', rough: 0.2, seed: 0.4 });
  const h = 0.36;
  m.use(enamel(BASE_COLOR, { axis: 'x', rough: 0.34 }));
  m.box(w + 0.1, d + 0.1, 0.06, 0.012);
  m.group({ at: [0, 0, 0.055] }, () => {
    gableWalls(m, wall, w, d, h, 0.16);
    gableRoof(m, roof, { w, d, z: h, rise: 0.16, over: 0.05, rows: 3 });
  });
}

/** Башенка с часами и четырёхскатной крышей */
function clockTower(m: MeshBuilder, w: number, z: number, at: V3): void {
  m.group({ at: [at[0], at[1], 0] }, () => {
    m.use(paint(S.wall, { seed: 0.6 }));
    m.group({ at: [0, 0, 0.05] }, () => m.box(w, w, z - 0.05, 0.016));
    const top = z - 0.015;
    m.use(enamel(S.roof, { rough: 0.2 }));
    m.group({ at: [0, 0, top] }, () => m.box(w + 0.09, w + 0.09, 0.03, 0.01));
    const r = (w + 0.06) / 2;
    for (let i = 0; i < 4; i++) {
      m.group({ rz: (i * Math.PI) / 2 }, () => {
        const hh = 0.2;
        const n: V3 = [0, hh / Math.hypot(hh, r), r / Math.hypot(hh, r)];
        m.grid(1, 1, (u, v) => ({ p: v ? [0, 0, top + 0.02 + hh] : [(u ? 1 : -1) * r, r, top + 0.02], n }));
      });
    }
    m.use(brass(palette.loco.brass));
    m.group({ at: [0, 0, top + 0.235] }, () => m.ellipsoid(0.028));
  });
}

/**
 * Вокзал на одну клетку. Ось 0 — путь от зрителя вглубь, здание справа; ось 1 — путь слева
 * направо, здание позади. `open` — какие концы пути лежат внутри поля.
 */
export function stationMesh(axis: 0 | 1, open: readonly boolean[]): MeshBuilder {
  const m = new MeshBuilder();
  // перрон под путём: доски поперёк хода, белая кромка вдоль рельсов
  const n = 7;
  for (let i = 0; i < n; i++) {
    m.use(
      enamel(mixCss(DECK_COLOR, i % 2 ? '#ffffff' : '#1c2a3c', 0.07), {
        axis: axis === 0 ? 'x' : 'y',
        seed: (0.11 + i * 0.29) % 1,
        grain: 0.9,
        rough: 0.34,
      }),
    );
    const at = -0.495 + ((i + 0.5) * 0.99) / n;
    m.group({ at: axis === 0 ? [0, at, 0] : [at, 0, 0] }, () =>
      axis === 0 ? m.box(0.99, 0.99 / n - 0.006, 0.026, 0.007) : m.box(0.99 / n - 0.006, 0.99, 0.026, 0.007),
    );
  }
  m.use(enamel(S.wall, { grain: 0.1 }));
  for (const s of [-1, 1]) {
    if (axis === 0) m.group({ at: [s * 0.355, 0, 0.0] }, () => m.box(0.018, 0.98, 0.031, 0.004));
    else m.group({ at: [0, s * 0.355, 0.0] }, () => m.box(0.98, 0.018, 0.031, 0.004));
  }
  return finish(m, axis, open);
}

function finish(m: MeshBuilder, axis: 0 | 1, open: readonly boolean[]): MeshBuilder {
  if (axis === 1) {
    m.group({ at: [0, -0.56, 0] }, () => {
      building(m, 0.92, 0.3);
      for (const x of [-0.31, 0.31])
        m.group({ at: [x, 0.15, 0.27] }, () => frontWindow(m, 0.11, 0.14, palette.house.frame, S.roof));
      m.group({ at: [0, 0.15, 0.055] }, () => arch(m));
    });
    clockTower(m, 0.24, 0.92, [0, -0.6, 0]);
    m.group({ at: STATION_CLOCK[1] }, () => clockFace(m, STATION_CLOCK_R, S.sign));
    m.group({ at: [0, -0.33, 0.485] }, () => signBoard(m, 'Bahnhof', 0.86, 0.18));
  } else {
    m.group({ at: [0.62, 0.02, 0] }, () => {
      m.group({ rz: Math.PI / 2 }, () => building(m, 0.84, 0.28));
    });
    clockTower(m, 0.24, 0.8, [0.62, 0.22, 0]);
    m.group({ at: STATION_CLOCK[0] }, () => clockFace(m, STATION_CLOCK_R, S.sign));
    m.group({ at: [0.62, 0.44, 0.15] }, () => arch(m));
    // вывеска-портал над дальним концом пути
    m.use(enamel(S.roof, { grain: 0.3 }));
    for (const s of [-1, 1]) m.group({ at: [s * 0.44, -0.47, 0.02] }, () => m.box(0.05, 0.05, 0.72, 0.01));
    m.group({ at: [0, -0.46, 0.7] }, () => signBoard(m, 'Bahnhof', 0.96, 0.19));
  }
  trackEnds(m, axis, open);
  return m;
}

/** Парадная дверь */
function arch(m: MeshBuilder): void {
  m.group({ at: [0, 0, 0.1], rx: -Math.PI / 2 }, () => {
    m.use(paint(palette.house.frame)).box(0.2, 0.26, 0.016, 0.008);
    m.use(enamel(S.roof, { axis: 'y' }));
    for (const s of [-1, 1])
      m.group({ at: [s * 0.044, 0.004, 0.008] }, () => m.box(0.08, 0.23, 0.016, 0.006));
    m.use(brass(palette.loco.brass));
    for (const s of [-1, 1]) m.group({ at: [s * 0.014, 0.02, 0.026] }, () => m.ellipsoid(0.01));
  });
}

/** Рельсы внутри вокзала рисуются отдельно — под паровозом, но над перроном */
export const stationTrack = (axis: 0 | 1): MeshBuilder => trackMesh({ kind: 'straight', rot: axis }, 0.66);
