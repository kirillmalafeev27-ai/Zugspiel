import { palette } from '../../config/palette';
import {
  MeshBuilder,
  brass,
  circle,
  enamel,
  felt,
  mixCss,
  paint,
  turned,
  woodGrain,
  type V3,
} from '../../shared/woodKit';

import { BASE_COLOR } from './house';

export type Hat = 'bowler' | 'top' | 'scarf' | 'beret' | 'cap' | 'straw' | 'none';

export interface PersonLook {
  coat: string;
  hat: Hat;
  hatColor: string;
  hair?: string;
  /** усы, борода, косы — чтобы человечки различались силуэтом */
  extra?: 'beard' | 'moustache' | 'braids';
  buttons?: string;
}

const P = palette.people;

/** Шесть пассажиров: по трое на платформу. Без зелёного, жёлтого и красного. */
export const PASSENGERS: readonly PersonLook[] = [
  {
    coat: P.blue,
    hat: 'bowler',
    hatColor: palette.hats.bowler,
    extra: 'moustache',
    hair: palette.hair.dark,
    buttons: palette.loco.brass,
  },
  { coat: P.purple, hat: 'scarf', hatColor: P.white, hair: palette.hair.brown },
  { coat: P.brown, hat: 'beret', hatColor: P.blue, hair: palette.hair.black, buttons: P.white },
  {
    coat: P.white,
    hat: 'straw',
    hatColor: palette.hats.straw,
    hair: palette.hair.chestnut,
    extra: 'braids',
    buttons: P.purple,
  },
  {
    coat: P.purple,
    hat: 'top',
    hatColor: palette.hats.top,
    hair: palette.hair.grey,
    extra: 'beard',
    buttons: palette.loco.brass,
  },
  { coat: P.blue, hat: 'cap', hatColor: P.brown, hair: palette.hair.umber, buttons: P.white },
];

export const PERSON_HEAD_Z = 0.4;

/** Голова с лицом: центр — в начале координат, лицо смотрит на зрителя (+y) и чуть вверх */
export function head(
  m: MeshBuilder,
  r: number,
  skin: string,
  { smile = true, hair, nose = true }: { smile?: boolean; hair?: string; nose?: boolean } = {},
): void {
  m.use(paint(skin, { rough: 0.3, coat: 0.8, grain: 0.15 })).ellipsoid(r, r, r * 1.02, 26);
  const on = (yaw: number, pitch: number, k = 1): V3 => [
    Math.sin(yaw) * Math.cos(pitch) * r * k,
    Math.cos(yaw) * Math.cos(pitch) * r * k,
    Math.sin(pitch) * r * k,
  ];
  // глазки-точки
  for (const s of [-1, 1]) {
    m.use(enamel(palette.face.eye, { rough: 0.05, grain: 0 }));
    m.group({ at: on(s * 0.36, 0.2, 0.95) }, () => m.ellipsoid(r * 0.13, r * 0.1, r * 0.17, 12));
    // румяные щёки
    m.use(paint(P.cheek, { rough: 0.5, coat: 0.3, grain: 0.1 }));
    m.group({ at: on(s * 0.68, -0.16, 0.9) }, () => m.ellipsoid(r * 0.2, r * 0.14, r * 0.16, 12));
  }
  if (nose) {
    m.use(paint(mixCss(skin, P.cheek, 0.35), { rough: 0.3, grain: 0.1 }));
    m.group({ at: on(0, 0.02, 1.0) }, () => m.ellipsoid(r * 0.13, r * 0.13, r * 0.12, 12));
  }
  if (smile) {
    m.use(paint(palette.face.mouth, { grain: 0 }));
    const pts: V3[] = [];
    for (let i = 0; i <= 8; i++) {
      const yaw = -0.34 + (i / 8) * 0.68;
      pts.push(on(yaw, -0.36 - 0.16 * Math.cos((yaw / 0.34) * (Math.PI / 2)), 1.0));
    }
    m.tube(pts, r * 0.035, 5);
  }
  if (hair) {
    m.use(paint(hair, { grain: 0.9, rough: 0.45 }));
    m.group({ at: [0, -r * 0.16, r * 0.1] }, () => m.ellipsoid(r * 1.04, r * 0.98, r * 0.98, 22));
  }
}

export function hat(m: MeshBuilder, r: number, kind: Hat, color: string): void {
  const look = enamel(color, { rough: 0.22 });
  if (kind === 'bowler') {
    m.group({ at: [0, -r * 0.06, r * 0.5], rx: 0.12 }, () => {
      turned(
        m,
        [
          [0, 0],
          [r * 1.34, 0],
          [r * 1.34, r * 0.12],
          [r * 0.9, r * 0.16],
          [r * 0.86, r * 0.62],
          [r * 0.5, r * 0.86],
          [0, r * 0.9],
        ],
        look,
        r * 0.16,
        26,
      );
      m.use(enamel(P.white, { grain: 0.1 }));
      m.group({ at: [0, 0, r * 0.22] }, () => m.torus(r * 0.89, r * 0.055, 26, 8));
    });
  } else if (kind === 'top') {
    m.group({ at: [0, -r * 0.06, r * 0.5], rx: 0.1 }, () => {
      turned(
        m,
        [
          [0, 0],
          [r * 1.3, 0],
          [r * 1.3, r * 0.12],
          [r * 0.8, r * 0.15],
          [r * 0.88, r * 1.25],
          [0, r * 1.25],
        ],
        look,
        r * 0.08,
        26,
      );
      m.use(enamel(P.purple, { grain: 0.1 }));
      m.group({ at: [0, 0, r * 0.26] }, () => m.torus(r * 0.83, r * 0.08, 26, 8));
    });
  } else if (kind === 'straw') {
    m.group({ at: [0, -r * 0.08, r * 0.52], rx: 0.16 }, () => {
      turned(
        m,
        [
          [0, 0],
          [r * 1.5, 0],
          [r * 1.5, r * 0.1],
          [r * 0.84, r * 0.14],
          [r * 0.78, r * 0.55],
          [0, r * 0.6],
        ],
        woodGrain(color, { rough: 0.6, coat: 0.2 }),
        r * 0.06,
        26,
      );
      m.use(enamel(P.blue, { grain: 0.1 }));
      m.group({ at: [0, 0, r * 0.24] }, () => m.torus(r * 0.83, r * 0.07, 26, 8));
    });
  } else if (kind === 'beret') {
    m.group({ at: [r * 0.12, -r * 0.12, r * 0.78], ry: 0.22, rx: 0.06 }, () => {
      m.use(felt(color)).ellipsoid(r * 1.16, r * 1.12, r * 0.42, 22);
      m.group({ at: [0, 0, r * 0.38] }, () => m.cylinder(r * 0.07, r * 0.2, r * 0.03, 8));
    });
  } else if (kind === 'cap') {
    m.group({ at: [0, -r * 0.05, r * 0.42], rx: 0.1 }, () => {
      turned(
        m,
        [
          [0, 0],
          [r * 1.02, 0],
          [r * 1.05, r * 0.24],
          [r * 1.14, r * 0.46],
          [r * 0.8, r * 0.78],
          [0, r * 0.86],
        ],
        look,
        r * 0.14,
        26,
      );
      visor(m, r, palette.hats.visor);
    });
  } else if (kind === 'scarf') {
    // платок: купол до затылка и узелок под подбородком
    m.use(enamel(color, { rough: 0.3 }));
    m.group({ at: [0, -r * 0.2, r * 0.12] }, () => m.ellipsoid(r * 1.14, r * 1.02, r * 1.06, 24));
    m.group({ at: [0, r * 0.62, -r * 0.92] }, () => m.ellipsoid(r * 0.26, r * 0.18, r * 0.2, 12));
    m.use(enamel(P.purple, { grain: 0 }));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const e = i % 2 ? 0.55 : 1.0;
      m.group(
        {
          at: [
            Math.cos(a) * Math.cos(e) * r * 1.12,
            -r * 0.2 + Math.sin(a) * Math.cos(e) * r,
            r * 0.12 + Math.sin(e) * r * 1.04,
          ],
        },
        () => m.ellipsoid(r * 0.1, r * 0.1, r * 0.08, 8),
      );
    }
  }
}

/** Козырёк фуражки */
export function visor(m: MeshBuilder, r: number, color: string): void {
  m.use(enamel(color, { rough: 0.1, grain: 0 }));
  const pts = circle(r * 0.98, 24).map(([x, y]): [number, number] => [
    x * 0.82,
    Math.max(0, y) * 0.62 + r * 0.62,
  ]);
  m.group({ at: [0, 0, r * 0.08], rx: -0.16 }, () => m.extrude({ outer: pts }, r * 0.09, r * 0.04));
}

/**
 * Рука от плеча: палочка с шариком-ладонью. `swing` — поворот вперёд-вверх (0 — опущена),
 * `out` — в сторону.
 */
export function arm(
  m: MeshBuilder,
  side: number,
  shoulder: V3,
  l: number,
  r: number,
  coat: string,
  skin: string,
  swing: number,
  out: number,
): void {
  const dir: V3 = [side * Math.sin(out), Math.sin(swing) * Math.cos(out), -Math.cos(swing) * Math.cos(out)];
  const elbow: V3 = [
    shoulder[0] + dir[0] * l * 0.55 + side * l * 0.1,
    shoulder[1] + dir[1] * l * 0.55,
    shoulder[2] + dir[2] * l * 0.55,
  ];
  const hand: V3 = [shoulder[0] + dir[0] * l, shoulder[1] + dir[1] * l + l * 0.04, shoulder[2] + dir[2] * l];
  m.use(enamel(coat)).tube([shoulder, elbow, hand], (t) => r * (1 - t * 0.18), 10);
  m.use(paint(skin, { rough: 0.3, coat: 0.8, grain: 0.1 }));
  m.group({ at: [hand[0] + dir[0] * r * 0.8, hand[1] + dir[1] * r * 0.8, hand[2] + dir[2] * r * 0.8] }, () =>
    m.ellipsoid(r * 1.02, r * 1.02, r * 1.02, 12),
  );
}

/** Точёное тело-кегля: подставка, пальто, воротник */
export function pegBody(m: MeshBuilder, look: PersonLook, { base = true } = {}): void {
  if (base) {
    turned(
      m,
      [
        [0, 0],
        [0.125, 0],
        [0.125, 0.03],
        [0, 0.03],
      ],
      enamel(BASE_COLOR, { rough: 0.34 }),
      0.012,
      24,
    );
  }
  const z = base ? 0.026 : 0;
  m.group({ at: [0, 0, z] }, () => {
    turned(
      m,
      [
        [0, 0],
        [0.092, 0],
        [0.108, 0.05],
        [0.104, 0.15],
        [0.082, 0.23],
        [0.062, 0.285],
        [0, 0.3],
      ],
      enamel(look.coat),
      0.02,
      28,
    );
    m.use(enamel(mixCss(look.coat, palette.white, 0.45), { grain: 0.1 }));
    m.group({ at: [0, 0, 0.268] }, () => m.torus(0.062, 0.018, 24, 8));
    if (look.buttons) {
      m.use(look.buttons === palette.loco.brass ? brass(look.buttons) : enamel(look.buttons, { grain: 0 }));
      for (const [bz, by] of [
        [0.09, 0.105],
        [0.15, 0.1],
        [0.205, 0.087],
      ] as const) {
        m.group({ at: [0, by, bz] }, () => m.ellipsoid(0.013, 0.01, 0.013, 10));
      }
    }
  });
}

/** Лицо, волосы, шляпа и приметы: центр головы — в начале координат */
export function personHead(m: MeshBuilder, look: PersonLook, r = 0.092): void {
  head(m, r, P.skin, { hair: look.hair });
  hat(m, r, look.hat, look.hatColor);
  if (look.extra === 'beard') {
    m.use(paint(look.hair ?? palette.hair.grey, { grain: 1, rough: 0.6 }));
    m.group({ at: [0, r * 0.56, -r * 0.62] }, () => m.ellipsoid(r * 0.62, r * 0.42, r * 0.6, 16));
  } else if (look.extra === 'moustache') {
    m.use(paint(look.hair ?? palette.hair.dark, { grain: 0.8 }));
    for (const s of [-1, 1]) {
      m.group({ at: [s * r * 0.26, r * 0.95, -r * 0.2], ry: s * 0.4 }, () =>
        m.ellipsoid(r * 0.28, r * 0.12, r * 0.11, 12),
      );
    }
  } else if (look.extra === 'braids') {
    m.use(paint(look.hair ?? palette.hair.chestnut, { grain: 1 }));
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++)
        m.group({ at: [s * r * (1.02 + i * 0.04), r * 0.1, -r * (0.2 + i * 0.34)] }, () =>
          m.ellipsoid(r * 0.2, r * 0.18, r * 0.22, 10),
        );
  }
}

export function suitcase(m: MeshBuilder, color: string): void {
  m.use(enamel(color, { axis: 'x', rough: 0.3 })).box(0.15, 0.062, 0.105, 0.016);
  m.use(brass(palette.loco.brass));
  for (const s of [-1, 1]) {
    m.group({ at: [s * 0.045, 0.031, 0.062] }, () => m.box(0.018, 0.012, 0.022, 0.004));
    m.group({ at: [s * 0.069, 0, 0.0] }, () => m.box(0.014, 0.068, 0.02, 0.005));
  }
  m.use(woodGrain(P.brown, { grain: 0.4 }));
  m.tube(
    [
      [-0.034, 0, 0.1],
      [-0.026, 0, 0.128],
      [0.026, 0, 0.128],
      [0.034, 0, 0.1],
    ],
    0.009,
    8,
  );
}

export type PersonPose = 'stand' | 'wave' | 'waveHigh' | 'jump';

/** Пассажир на платформе: стоит с чемоданом, машет или подпрыгивает */
export function personMesh(index: number, pose: PersonPose): MeshBuilder {
  const look = PASSENGERS[index]!;
  const m = new MeshBuilder();
  const lift = pose === 'jump' ? 0.0 : 0;
  m.group({ at: [0, 0, lift] }, () => {
    pegBody(m, look);
    const swing = { stand: 0.3, wave: 2.5, waveHigh: 2.95, jump: 2.8 }[pose];
    const out = { stand: 0.32, wave: 0.62, waveHigh: 0.18, jump: 0.5 }[pose];
    arm(m, 1, [0.075, 0.01, 0.255], 0.145, 0.03, look.coat, P.skin, swing, out);
    arm(
      m,
      -1,
      [-0.075, 0.01, 0.255],
      0.13,
      0.03,
      look.coat,
      P.skin,
      pose === 'jump' ? 2.8 : 0.2,
      pose === 'jump' ? 0.5 : 0.34,
    );
    if (pose !== 'jump')
      m.group({ at: [-0.135, 0.045, 0.004], rz: 0.25 }, () =>
        suitcase(m, index % 2 ? P.brown : palette.suitcase),
      );
    m.group(
      {
        at: [0, 0.004, PERSON_HEAD_Z],
        rx: 0.1,
        ry: pose === 'wave' ? 0.09 : pose === 'waveHigh' ? -0.05 : 0,
      },
      () => personHead(m, look),
    );
  });
  return m;
}

/** Начальник станции: тёмно-синий мундир, жезл с белым диском */
export function stationMasterMesh(pose: 'idle' | 'up' | 'whistle'): MeshBuilder {
  const c = palette.stationMaster;
  const look: PersonLook = {
    coat: c.coat,
    hat: 'none',
    hatColor: c.cap,
    buttons: palette.loco.brass,
    hair: palette.hair.grey,
    extra: 'moustache',
  };
  const m = new MeshBuilder();
  pegBody(m, look);
  const r = 0.094;
  m.group({ at: [0, 0.004, PERSON_HEAD_Z], rx: 0.08 }, () => {
    head(m, r, P.skin, { hair: look.hair, smile: pose !== 'whistle' });
    m.use(paint(look.hair!, { grain: 0.8 }));
    for (const s of [-1, 1])
      m.group({ at: [s * r * 0.26, r * 0.95, -r * 0.2], ry: s * 0.4 }, () =>
        m.ellipsoid(r * 0.3, r * 0.13, r * 0.12, 12),
      );
    uniformCap(m, r, c.cap);
    if (pose === 'whistle') {
      m.use(brass(palette.loco.brass));
      m.group({ at: [0, r * 1.12, -r * 0.42] }, () => m.box(0.03, 0.06, 0.026, 0.008));
    }
  });
  const up = pose !== 'idle';
  const swing = up ? 2.75 : 0.5;
  arm(m, 1, [0.078, 0.01, 0.258], 0.15, 0.031, c.coat, P.skin, swing, up ? 0.3 : 0.35);
  arm(
    m,
    -1,
    [-0.078, 0.01, 0.258],
    0.14,
    0.031,
    c.coat,
    P.skin,
    pose === 'whistle' ? 1.9 : 0.2,
    pose === 'whistle' ? -0.35 : 0.32,
  );
  // жезл
  const hand: V3 = up ? [0.137, 0.075, 0.405] : [0.142, 0.075, 0.12];
  m.group({ at: hand, rx: up ? 0.05 : -0.9, ry: up ? 0.12 : 0.1 }, () => {
    m.use(woodGrain(palette.plain.stick, { grain: 0.4 })).cylinder(0.011, 0.2, 0.004, 10);
    m.group({ at: [0, 0.012, 0.25], rx: -Math.PI / 2 }, () => {
      m.group({ at: [0, 0, -0.012] }, () =>
        m.use(enamel(c.wand, { grain: 0 })).cylinder(0.072, 0.024, 0.008, 26),
      );
      m.group({ at: [0, 0, 0.011] }, () => m.use(enamel(P.blue, { grain: 0 })).torus(0.056, 0.0085, 26, 8));
      m.group({ at: [0, 0, 0.005] }, () =>
        m.use(enamel(P.blue, { grain: 0 })).cylinder(0.022, 0.012, 0.005, 18),
      );
    });
  });
  return m;
}

/** Форменная фуражка с кантом, кокардой и козырьком */
export function uniformCap(m: MeshBuilder, r: number, color: string): void {
  m.group({ at: [0, -r * 0.05, r * 0.42], rx: 0.12 }, () => {
    turned(
      m,
      [
        [0, 0],
        [r * 1.0, 0],
        [r * 1.02, r * 0.3],
        [r * 1.32, r * 0.56],
        [r * 1.2, r * 0.8],
        [0, r * 0.9],
      ],
      enamel(color, { rough: 0.2 }),
      r * 0.1,
      28,
    );
    m.use(brass(palette.loco.brass));
    m.group({ at: [0, 0, r * 0.29] }, () => m.torus(r * 1.02, r * 0.05, 28, 8));
    m.group({ at: [0, r * 1.04, r * 0.4] }, () => m.ellipsoid(r * 0.15, r * 0.08, r * 0.15, 12));
    visor(m, r, palette.hats.visor);
  });
}
