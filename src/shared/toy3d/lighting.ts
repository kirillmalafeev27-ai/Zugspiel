import { dot, mix3, mul, norm, add, smooth, type V3 } from './vec';

/**
 * Свет мастерской: тёплая настольная лампа сверху слева и прохладное вечернее окно справа.
 * Один и тот же свет падает на всё — и на запечённые игрушки, и на живой паровоз.
 */
export const KEY_DIR: V3 = norm([-0.6, -0.16, 0.78]);
export const KEY_COLOR: V3 = [1.1, 0.95, 0.755];
/** угловой радиус абажура: чем больше, тем мягче края теней */
export const KEY_RADIUS = 0.13;

export const WINDOW_DIR: V3 = norm([0.62, 0.42, 0.66]);
const FRONT_DIR: V3 = norm([0.05, 0.85, 0.5]);

/** Свет, отражённый от зелёного фетра и стола снизу */
export const BOUNCE: V3 = [0.115, 0.125, 0.07];

/** Яркость комнаты в направлении d (верхняя полусфера) */
export function domeRadiance(d: V3): V3 {
  const up = Math.max(0, d[2]);
  let c = mix3([0.2, 0.175, 0.17], [0.36, 0.315, 0.27], up);
  c = add(c, mul([0.2, 0.33, 0.6], smooth(0.45, 0.98, dot(d, WINDOW_DIR)) * 1.15));
  c = add(c, mul([0.42, 0.35, 0.27], smooth(0.2, 1, dot(d, FRONT_DIR)) * 0.75));
  c = add(c, mul([0.55, 0.42, 0.26], smooth(0.3, 1, dot(d, KEY_DIR)) * 0.5));
  return c;
}

const frac = (x: number): number => x - Math.floor(x);

export interface LightSample {
  jitter: [number, number];
  keyDir: V3;
  domeDir: V3;
  domeColor: V3;
}

/** Любой набор первых n точек последовательности покрывает лампу, комнату и пиксель равномерно */
export function lightSample(i: number): LightSample {
  const a = frac(0.5 + (i + 1) * 0.7548776662466927);
  const b = frac(0.5 + (i + 1) * 0.5698402909980532);
  const c = frac(0.25 + (i + 1) * 0.8191725133961645);
  const d = frac(0.75 + (i + 1) * 0.6710436067037893);
  const e = frac(0.1 + (i + 1) * 0.5497004779019703);
  // лампа — диск
  const r = Math.sqrt(a) * KEY_RADIUS;
  const phi = b * Math.PI * 2;
  const tx = norm([KEY_DIR[2], 0, -KEY_DIR[0]]);
  const ty: V3 = [
    KEY_DIR[1] * tx[2] - KEY_DIR[2] * tx[1],
    KEY_DIR[2] * tx[0] - KEY_DIR[0] * tx[2],
    KEY_DIR[0] * tx[1] - KEY_DIR[1] * tx[0],
  ];
  const keyDir = norm(add(KEY_DIR, add(mul(tx, r * Math.cos(phi)), mul(ty, r * Math.sin(phi)))));
  // комната — равномерно по верхней полусфере
  const z = 0.16 + 0.84 * c;
  const s = Math.sqrt(1 - z * z);
  const psi = d * Math.PI * 2;
  const domeDir: V3 = [s * Math.cos(psi), s * Math.sin(psi), z];
  return {
    // фильтр пикселя чуть шире самого пикселя — края без лесенки, но и без мыла
    jitter: [(a - 0.5) * 1.15, (e - 0.5) * 1.15],
    keyDir,
    domeDir,
    // равномерная плотность 1/2π, освещённость делится на π — множитель 2
    domeColor: mul(domeRadiance(domeDir), 2),
  };
}

/**
 * Сферические гармоники освещённости комнаты — для живого рендера, где лучей по небу нет.
 * Девять троек: освещённость / π = Σ coeff[k] · Y[k](n); базис — тот же, что в шейдере.
 */
export function irradianceSH(): number[] {
  const sh = new Array<number>(27).fill(0);
  const n = 4096;
  for (let i = 0; i < n; i++) {
    const z = (i + 0.5) / n;
    const s = Math.sqrt(1 - z * z);
    const p = frac(i * 0.6180339887498949) * Math.PI * 2;
    const d: V3 = [s * Math.cos(p), s * Math.sin(p), z];
    const c = domeRadiance(d);
    const y = shBasis(d);
    for (let k = 0; k < 9; k++)
      for (let j = 0; j < 3; j++) sh[k * 3 + j]! += (c[j]! * y[k]! * 2 * Math.PI) / n;
  }
  // свёртка с косинусом: A0 = π, A1 = 2π/3, A2 = π/4, и сразу делим на π
  const band = [1, 2 / 3, 1 / 4];
  return sh.map((v, i) => {
    const k = Math.floor(i / 3);
    return v * band[k === 0 ? 0 : k < 4 ? 1 : 2]!;
  });
}

const shBasis = ([x, y, z]: V3): number[] => [
  0.282095,
  0.488603 * y,
  0.488603 * z,
  0.488603 * x,
  1.092548 * x * y,
  1.092548 * y * z,
  0.315392 * (3 * z * z - 1),
  1.092548 * x * z,
  0.546274 * (x * x - y * y),
];
