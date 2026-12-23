import { palette } from '../../config/palette';
import type { Dir } from '../../core/pieces';
import { FIELD_CAMERA } from '../../shared/toy3d/engine';
import { MeshBuilder, brass, enamel, mixCss, paint, turned, type V3 } from '../../shared/woodKit';
import { glyphs } from '../glyphs';
import { BASE_COLOR, frontWindow, gableRoof, gableWalls } from './house';
import { RAIL } from './track';

const S = palette.station;
/** Наклон табличек и циферблатов: плоскость смотрит прямо на зрителя */
export const FACE_TILT = -Math.acos(FIELD_CAMERA.fwd[2]);

/** Где у вокзала циферблат — сцена кладёт сверху бегущую стрелку */
export const STATION_CLOCK: Record<0 | 1, V3> = { 0: [0.49, 0.38, 0.6], 1: [0, -0.31, 0.76] };
export const STATION_CLOCK_R = 0.092;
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

/** Стрелка часов: ось в начале координат, остриё смотрит вверх экрана */
export function clockHandMesh(r: number): MeshBuilder {
  const m = new MeshBuilder();
  m.group({ rx: FACE_TILT }, () => {
    m.use(enamel(S.sign, { grain: 0 }));
    m.group({ at: [0, -r * 0.3, 0] }, () => m.box(r * 0.11, r * 0.86, 0.012, 0.004));
    m.use(brass(palette.loco.brass)).cylinder(r * 0.13, 0.02, 0.005, 16);
  });
  return m;
}

/** Вывеска: тёмно-синяя доска с выпиленными кремовыми буквами, лицом к зрителю */
export function signBoard(m: MeshBuilder, text: string, w: number, h: number): void {
  m.group({ rx: FACE_TILT }, () => {
    m.use(brass(palette.loco.brass)).box(w + 0.045, h + 0.045, 0.03, 0.012);
    m.group({ at: [0, 0, 0.022] }, () => m.use(enamel(S.sign, { axis: 'x' })).box(w, h, 0.02, 0.008));
    const { list, width } = glyphs(text, { spacing: 0.09 });
    const k = Math.min((w - 0.08) / width, h * 0.62);
    m.use(enamel(palette.ivory.letter, { grain: 0.05 }));
    for (const g of list)
      m.group({ at: [g.x * k, 0, 0.04], scale: [k, k, 1] }, () => {
        for (const shape of g.shapes) m.extrude(shape, 0.016, 0.004, { segs: 2 });
      });
  });
}

/** Буферный упор нараспашку: столбик с отведённой в сторону створкой — здесь можно въехать */
function openBuffer(m: MeshBuilder, side: number): void {
  m.group({ at: [side * 0.4, 0, 0.026] }, () => {
    turned(
      m,
      [
        [0, 0],
        [0.042, 0],
        [0.036, 0.03],
        [0.026, 0.05],
        [0.026, 0.27],
        [0, 0.28],
      ],
      enamel(S.wall, { grain: 0.2 }),
      0.008,
      18,
    );
    m.use(enamel(S.buffer, { grain: 0 }));
    for (const z of [0.08, 0.165]) m.group({ at: [0, 0, z] }, () => m.cylinder(0.0285, 0.042, 0.004, 18));
    m.use(brass(palette.loco.brass));
    m.group({ at: [0, 0, 0.295] }, () => m.ellipsoid(0.033));
    // створка отведена вдоль пути
    m.use(enamel(S.wall, { grain: 0.2 }));
    m.group({ at: [side * 0.015, 0.1, 0.13] }, () => m.box(0.026, 0.17, 0.056, 0.008));
    m.use(enamel(S.buffer, { grain: 0 }));
    for (const y of [0.06, 0.13])
      m.group({ at: [side * 0.015, y, 0.129] }, () => m.box(0.0275, 0.032, 0.058, 0.008));
  });
}

/** Закрытый конец пути: упор-перекладина (этот край — за полем) */
function closedBuffer(m: MeshBuilder): void {
  m.use(enamel(S.buffer, { grain: 0.1 }));
  for (const s of [-1, 1]) m.group({ at: [s * 0.2, 0, 0.08] }, () => m.box(0.05, 0.06, 0.16, 0.01));
  m.use(enamel(S.wall, { grain: 0.2 }));
  m.group({ at: [0, 0.02, 0.17] }, () => m.box(0.62, 0.05, 0.08, 0.012));
  m.use(enamel(S.buffer, { grain: 0 }));
  for (const x of [-0.21, -0.07, 0.07, 0.21])
    m.group({ at: [x, 0.021, 0.169] }, () => m.box(0.07, 0.052, 0.082, 0.012));
}

/**
 * Концы сквозного пути. `front` — какие столбики рисовать: ближние к зрителю стоят перед
 * паровозом, дальние — позади него, поэтому они уходят в разные спрайты.
 */
function trackEnds(m: MeshBuilder, axis: 0 | 1, open: readonly boolean[], front: boolean): void {
  const ends: Dir[] = axis === 0 ? [0, 2] : [1, 3];
  ends.forEach((d, i) => {
    m.group({ rz: (d * Math.PI) / 2 }, () =>
      m.group({ at: [0, -0.45, 0] }, () => {
        if (!open[i]) {
          if ((axis === 0 && d === 2) === front) closedBuffer(m);
          return;
        }
        for (const side of [1, -1]) {
          // куда столбик попадает после поворота: у оси 1 решает сторона, у оси 0 — конец пути
          const near = axis === 0 ? d === 2 : d === 1 ? side > 0 : side < 0;
          if (near === front) openBuffer(m, side);
        }
      }),
    );
  });
}

function building(m: MeshBuilder, w: number, d: number, h: number, rise: number): void {
  m.use(enamel(BASE_COLOR, { axis: 'x', rough: 0.34 }));
  m.box(w + 0.05, d + 0.04, 0.05, 0.012);
  m.group({ at: [0, 0, 0.045] }, () => {
    gableWalls(m, paint(S.wall, { seed: 0.3 }), w, d, h, rise);
    gableRoof(m, enamel(S.roof, { axis: 'x', rough: 0.2, seed: 0.4 }), {
      w,
      d,
      z: h,
      rise,
      over: 0.035,
      rows: 3,
    });
  });
}

/** Башенка с часами и четырёхскатной крышей */
function clockTower(m: MeshBuilder, w: number, z: number, x: number, y: number, peak: number): void {
  m.group({ at: [x, y, 0] }, () => {
    m.use(paint(S.wall, { seed: 0.6 }));
    m.group({ at: [0, 0, 0.05] }, () => m.box(w, w, z - 0.05, 0.016));
    const top = z - 0.015;
    m.use(enamel(S.roof, { rough: 0.2 }));
    m.group({ at: [0, 0, top] }, () => m.box(w + 0.07, w + 0.07, 0.03, 0.01));
    const r = (w + 0.045) / 2;
    for (let i = 0; i < 4; i++) {
      m.group({ rz: (i * Math.PI) / 2 }, () => {
        const n: V3 = [0, peak / Math.hypot(peak, r), r / Math.hypot(peak, r)];
        m.grid(1, 1, (u, v) => ({ p: v ? [0, 0, top + 0.02 + peak] : [(u ? 1 : -1) * r, r, top + 0.02], n }));
      });
    }
    m.use(brass(palette.loco.brass));
    m.group({ at: [0, 0, top + peak + 0.03] }, () => m.ellipsoid(0.026));
  });
}

/** Парадная дверь */
function entrance(m: MeshBuilder, h = 0.2): void {
  m.group({ at: [0, 0, h / 2 + 0.01], rx: -Math.PI / 2 }, () => {
    m.use(paint(palette.house.frame)).box(0.19, h + 0.03, 0.016, 0.008);
    m.use(enamel(S.roof, { axis: 'y' }));
    for (const s of [-1, 1]) m.group({ at: [s * 0.041, 0.004, 0.008] }, () => m.box(0.076, h, 0.016, 0.006));
    m.use(brass(palette.loco.brass));
    for (const s of [-1, 1]) m.group({ at: [s * 0.014, 0.02, 0.026] }, () => m.ellipsoid(0.01));
  });
}

function deck(m: MeshBuilder, axis: 0 | 1): void {
  // доски поперёк хода, белая кромка вдоль рельсов
  const n = 7;
  for (let i = 0; i < n; i++) {
    m.use(
      enamel(mixCss(DECK_COLOR, i % 2 ? palette.white : palette.deep.deck, 0.07), {
        axis: axis === 0 ? 'x' : 'y',
        seed: (0.11 + i * 0.29) % 1,
        grain: 0.9,
        rough: 0.34,
      }),
    );
    const at = -0.49 + ((i + 0.5) * 0.98) / n;
    const plank = 0.98 / n - 0.006;
    if (axis === 1) m.group({ at: [at, 0, 0] }, () => m.box(plank, 0.98, 0.026, 0.007));
    // путь от зрителя вглубь прорезает настил: иначе его кромка легла бы полосой поперёк рельсов
    else {
      const w = 0.49 - RAIL.half - 0.004;
      for (const s of [-1, 1])
        m.group({ at: [s * (0.49 - w / 2), at, 0] }, () => m.box(w, plank, 0.026, 0.007));
    }
  }
  m.use(enamel(S.wall, { grain: 0.1 }));
  for (const s of [-1, 1]) {
    if (axis === 0) m.group({ at: [s * 0.345, 0, 0.0] }, () => m.box(0.018, 0.97, 0.031, 0.004));
    else m.group({ at: [0, s * 0.345, 0.0] }, () => m.box(0.97, 0.018, 0.031, 0.004));
  }
}

/**
 * Вокзал на одну клетку. Ось 0 — путь от зрителя вглубь, здание справа; ось 1 — путь слева
 * направо, здание позади. `open` — какие концы пути (дальний-ближний или правый-левый) лежат
 * внутри поля. Задняя часть рисуется под паровозом, передняя — поверх него.
 */
export function stationMesh(axis: 0 | 1, open: readonly boolean[], part: 'back' | 'front'): MeshBuilder {
  const m = new MeshBuilder();
  trackEnds(m, axis, open, part === 'front');
  if (part === 'front') return m;
  deck(m, axis);
  if (axis === 1) {
    m.group({ at: [0, -0.44, 0] }, () => {
      building(m, 0.9, 0.2, 0.3, 0.13);
      for (const x of [-0.3, 0.3])
        m.group({ at: [x, 0.1, 0.17] }, () => frontWindow(m, 0.12, 0.12, palette.house.frame, S.roof));
      m.group({ at: [0, 0.1, 0.045] }, () => entrance(m));
    });
    clockTower(m, 0.21, 0.87, 0, -0.44, 0.16);
    m.group({ at: STATION_CLOCK[1] }, () => clockFace(m, STATION_CLOCK_R, S.sign));
    m.group({ at: [0, -0.31, 0.425] }, () => signBoard(m, 'Bahnhof', 0.86, 0.17));
  } else {
    m.group({ at: [0.49, 0.0, 0] }, () => {
      m.group({ rz: Math.PI / 2 }, () => building(m, 0.86, 0.2, 0.3, 0.12));
      m.group({ at: [0, 0.43, 0.045] }, () => entrance(m, 0.18));
    });
    clockTower(m, 0.2, 0.68, 0.49, 0.26, 0.16);
    m.group({ at: STATION_CLOCK[0] }, () => clockFace(m, STATION_CLOCK_R, S.sign));
  }
  return m;
}

/** Вывеска-портал над дальним концом пути — отдельный спрайт: поезд проходит под ней */
export function stationPortalMesh(): MeshBuilder {
  const m = new MeshBuilder();
  m.use(enamel(S.roof, { grain: 0.3 }));
  for (const s of [-1, 1]) m.group({ at: [s * 0.44, -0.47, 0.02] }, () => m.box(0.05, 0.05, 0.5, 0.01));
  m.group({ at: [0, -0.46, 0.5] }, () => signBoard(m, 'Bahnhof', 0.95, 0.185));
  return m;
}
