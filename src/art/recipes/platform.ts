import { palette } from '../../config/palette';
import { sidesOf, type Piece } from '../../core/pieces';
import { MeshBuilder, brass, enamel, mixCss, turned, type V2 } from '../../shared/woodKit';
import { DECK_COLOR, FACE_TILT } from './station';

/** Крашеный настил на всю клетку: рельсы ложатся прямо на него */
export const DECK_Z = 0.03;

export function platformMesh(): MeshBuilder {
  const m = new MeshBuilder();
  const n = 6;
  for (let i = 0; i < n; i++) {
    m.use(
      enamel(mixCss(DECK_COLOR, i % 2 ? palette.white : palette.deep.deck, 0.08), {
        axis: 'x',
        seed: (0.13 + i * 0.31) % 1,
        grain: 0.9,
        rough: 0.36,
      }),
    );
    m.group({ at: [0, -0.46 + ((i + 0.5) * 0.92) / n, 0] }, () =>
      m.box(0.94, 0.92 / n - 0.008, DECK_Z, 0.008),
    );
  }
  // белая кромка по краям настила
  m.use(enamel(palette.station.wall, { grain: 0.1 }));
  for (const s of [-1, 1]) {
    m.group({ at: [0, s * 0.452, 0] }, () => m.box(0.95, 0.022, DECK_Z + 0.006, 0.005));
    m.group({ at: [s * 0.462, 0, 0] }, () => m.box(0.022, 0.92, DECK_Z + 0.006, 0.005));
  }
  return m;
}

/** Табличка остановки: синий щит с белым человечком */
export function platformSignMesh(): MeshBuilder {
  const m = new MeshBuilder();
  turned(
    m,
    [
      [0, 0],
      [0.05, 0],
      [0.05, 0.018],
      [0.016, 0.03],
      [0.016, 0.5],
      [0, 0.5],
    ],
    enamel(palette.station.wall, { grain: 0.2 }),
    0.006,
    16,
  );
  m.group({ at: [0, 0.018, 0.52], rx: FACE_TILT }, () => {
    m.use(brass(palette.loco.brass)).box(0.23, 0.23, 0.02, 0.01);
    m.group({ at: [0, 0, 0.012] }, () =>
      m.use(enamel(palette.station.sign, { grain: 0.1 })).box(0.205, 0.205, 0.016, 0.007),
    );
    m.use(enamel(palette.ivory.letter, { grain: 0 }));
    m.group({ at: [-0.026, -0.048, 0.022] }, () => m.cylinder(0.028, 0.014, 0.004, 18));
    m.group({ at: [-0.026, 0.028, 0.022] }, () => m.box(0.075, 0.105, 0.014, 0.005));
    m.group({ at: [0.05, 0.046, 0.022] }, () => m.box(0.05, 0.062, 0.014, 0.005));
  });
  return m;
}

/**
 * Где стоять трём человечкам, чтобы не мешать рельсам: свободные стороны клетки ищутся по куску.
 * Координаты — в клетках от центра; первая точка — у таблички.
 */
export function standSpots(piece: Piece | null): V2[] {
  if (!piece)
    return [
      [-0.24, 0.02],
      [0.03, 0.12],
      [0.29, 0.0],
    ];
  const sides = sidesOf(piece);
  if (piece.kind === 'cross')
    return [
      [-0.4, 0.4],
      [0.4, 0.4],
      [0.41, -0.37],
    ];
  if (piece.kind === 'straight') {
    return piece.rot === 0
      ? [
          [0.42, -0.26],
          [0.42, 0.06],
          [0.42, 0.38],
        ]
      : [
          [-0.3, 0.43],
          [0.02, 0.44],
          [0.33, 0.43],
        ];
  }
  // у поворота свободен внешний угол — напротив центра дуги
  const dx = sides.includes(1) ? -1 : 1;
  const dy = sides.includes(2) ? -1 : 1;
  return [
    [dx * 0.41, dy * 0.12],
    [dx * 0.38, dy * 0.4],
    [dx * 0.1, dy * 0.42],
  ];
}
