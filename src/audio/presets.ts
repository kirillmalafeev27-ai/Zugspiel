import { Tape, clamp01, decay, hump, reed, smooth, squeak } from '../shared/audio/synth';
import type { SoundName } from './types';

/** Звуки игры: дерево, пар, латунь. Каждый — маленькая физическая модель (план 10.3). */
type Recipe = () => Tape;

const chuff =
  (seed: number, accent: boolean): Recipe =>
  () => {
    // выхлоп: шум, у которого быстро закрываются верха, и мягкий толчок поршня
    const t = new Tape(0.34, seed);
    const soft = accent ? 0.13 : 0.1;
    t.noise(
      0,
      0.32,
      { pass: 'low', freq: (u) => 260 + 2300 * decay(u, accent ? 0.2 : 0.15), q: 0.9 },
      (s) => clamp01(s / 0.009) * decay(s, soft),
    );
    t.noise(
      0.012,
      0.26,
      { pass: 'band', freq: (u) => 900 - 380 * u, q: 1.6 },
      (s) => 0.55 * clamp01(s / 0.02) * decay(s, 0.07),
    );
    t.tone(
      0,
      0.16,
      (s) => 118 - 260 * s,
      (s) => (accent ? 0.55 : 0.34) * clamp01(s / 0.004) * decay(s, 0.045),
    );
    return t.warm(1.3).master(accent ? 0.5 : 0.38);
  };

export const presets: Record<SoundName | Extra, Recipe> = {
  // ── рельсы ──
  /** тихое «тук» выбранной клетки */
  pick: () => new Tape(0.2, 3).knock(0, 760, 0.8, { ring: 0.7, click: 0.3 }).master(0.24),
  turn: () =>
    new Tape(0.24, 4).knock(0, 640, 0.6, { ring: 0.6 }).knock(0.045, 830, 0.8, { ring: 0.6 }).master(0.24),
  /** рельс лёг: один конец чуть раньше другого, и отзывается стол */
  lay: () => {
    const t = new Tape(0.5, 5).knock(0, 430, 1, { ring: 1.15 }).knock(0.027, 545, 0.72, { ring: 1.1 });
    t.tone(
      0,
      0.24,
      (s) => 132 - 120 * s,
      (s) => 0.8 * decay(s, 0.05),
    );
    return t
      .noise(0.02, 0.2, { pass: 'band', freq: 2600, q: 0.7 }, (s) => 0.05 * decay(s, 0.05))
      .master(0.62);
  },
  swap: () => {
    const t = new Tape(0.6, 6)
      .knock(0, 700, 0.62, { ring: 0.8 })
      .knock(0.11, 440, 1, { ring: 1.1 })
      .knock(0.136, 560, 0.7);
    return t
      .tone(
        0.11,
        0.24,
        (s) => 130 - 110 * s,
        (s) => 0.7 * decay(s, 0.05),
      )
      .master(0.6);
  },
  /** ящик: глухо, и деревяшка ещё перекатывается */
  crate: () => {
    const t = new Tape(0.75, 7)
      .knock(0, 215, 1, { ring: 2.1, click: 0.35 })
      .knock(0.004, 330, 0.5, { ring: 1.4, click: 0 });
    for (const [at, f, g] of [
      [0.13, 520, 0.3],
      [0.21, 610, 0.2],
      [0.27, 470, 0.14],
      [0.33, 680, 0.08],
    ] as const)
      t.knock(at, f, g, { ring: 0.7 });
    return t.master(0.6);
  },
  deny: () =>
    new Tape(0.32, 8)
      .knock(0, 185, 1, { ring: 1.2, click: 0.2 })
      .knock(0.085, 160, 0.8, { ring: 1.2, click: 0.15 })
      .master(0.4),

  // ── ответы ──
  right: () => {
    const t = new Tape(0.4, 9).knock(0, 880, 0.8, { ring: 1, click: 0.6 });
    return t.bell(0.045, 1318.5, 0.09, 0.45).bell(0.1, 1760, 0.1, 0.32).master(0.4);
  },
  /** «бонк»: упругий и добродушный */
  wrong: () => {
    const t = new Tape(0.5, 10).knock(0, 300, 0.7, { ring: 1.3, click: 0.25 });
    t.tone(
      0,
      0.42,
      (s) => 236 * (1 + 0.5 * decay(s, 0.03)) - 90 * s + Math.sin(s * 70) * 9 * decay(s, 0.18),
      (s) => 0.8 * clamp01(s / 0.004) * decay(s, 0.12),
    );
    return t.master(0.42);
  },
  press: () => new Tape(0.16, 11).knock(0, 520, 0.8, { ring: 0.7, click: 0.4 }).master(0.3),

  // ── депо и выезд ──
  /** ворота скрипят рывками: петля то цепляет, то отпускает */
  gate: () => {
    const t = new Tape(1.05, 12);
    let phase = 0;
    let level = 0;
    t.add(0, 0.78, (_s, u) => {
      phase += (95 + 130 * Math.sin(u * Math.PI) ** 2 + 34 * Math.sin(u * 23)) / 44100;
      if (phase >= 1) {
        phase -= 1;
        level = 0.6 + t.rand() * 0.4;
      }
      level *= 0.9905;
      const x = phase * Math.PI * 2;
      return (
        level *
        (Math.sin(x * 7) + 0.7 * Math.sin(x * 11 + 1) + 0.4 * Math.sin(x * 16)) *
        hump(u, 0.12, 0.2) *
        0.4
      );
    });
    return t.knock(0.79, 240, 0.9, { ring: 1.4 }).knock(0.83, 300, 0.45, { ring: 1.1 }).master(0.34);
  },
  /** свисток с горошиной: трель и воздух */
  whistle: () => {
    const t = new Tape(1.1, 13);
    const blow = (at: number, dur: number, g: number): void => {
      const trill = (s: number): number => Math.sin(s * Math.PI * 2 * 27);
      const env = (_s: number, u: number): number => g * hump(u, 0.05, 0.12);
      t.tone(
        at,
        dur,
        (s, u) => 2120 + 95 * trill(s) - 160 * smooth((u - 0.8) / 0.2),
        (s, u) => env(s, u) * (0.72 + 0.28 * trill(s)),
      );
      t.tone(
        at,
        dur,
        (s) => 2490 + 80 * trill(s + 0.007),
        (s, u) => 0.42 * env(s, u) * (0.7 + 0.3 * trill(s + 0.01)),
      );
      t.noise(at, dur, { pass: 'band', freq: 3100, q: 1.1 }, (s, u) => 0.36 * env(s, u));
    };
    blow(0, 0.2, 0.8);
    blow(0.27, 0.72, 1);
    return t.master(0.3);
  },
  tick: () =>
    new Tape(0.2, 14)
      .knock(0, 1240, 0.8, { ring: 0.7, click: 0.8 })
      .knock(0.004, 620, 0.35, { click: 0 })
      .master(0.42),

  // ── вокзал ──
  /** паровой гудок: три трубочки, сначала не строят, потом сходятся */
  horn: () => {
    const t = new Tape(1.75, 15);
    const toot = (at: number, dur: number): void => {
      for (const [f, g] of [
        [523.3, 1],
        [659.3, 0.8],
        [784, 0.66],
        [1046.5, 0.2],
      ] as const)
        t.tone(
          at,
          dur,
          (s, u) =>
            f *
            (1 - 0.075 * decay(s, 0.035) - 0.05 * smooth((u - 0.86) / 0.14)) *
            (1 + 0.0035 * Math.sin(s * 36 + f)),
          (_s, u) => g * 0.3 * hump(u, 0.09, 0.16),
          reed,
        );
      t.noise(at, dur, { pass: 'band', freq: 1500, q: 0.7 }, (_s, u) => 0.24 * hump(u, 0.03, 0.2));
    };
    toot(0, 0.3);
    toot(0.42, 1.2);
    return t.warm(1.15).master(0.44);
  },
  bell: () =>
    new Tape(2.6, 16).bell(0, 698.5, 0.62, 1, 'bronze').bell(0.46, 698.5, 0.7, 0.85, 'bronze').master(0.4),
  /** звонок переезда — один удар; повторяет его голос напряжения */
  crossing: () =>
    new Tape(0.6, 17).bell(0, 1174.7, 0.13, 1, 'bronze').knock(0, 1500, 0.2, { ring: 0.4 }).master(0.34),

  // ── пассажиры ──
  steps: () => {
    const t = new Tape(1.1, 18);
    for (let i = 0; i < 11; i++)
      t.knock(0.03 + i * 0.088 + t.rand() * 0.022, 700 + t.rand() * 420, 0.5 + t.rand() * 0.5, {
        ring: 0.5,
        click: 0.4,
      });
    return t.master(0.28);
  },
  ding: () => new Tape(1.1, 19).bell(0, 1046.5, 0.26, 1).master(0.36),
  /** «ю-ху!» трёх деревянных человечков */
  cheer: () => {
    const t = new Tape(0.95, 20);
    for (const [at, f, g] of [
      [0, 610, 1],
      [0.055, 745, 0.8],
      [0.1, 880, 0.7],
    ] as const) {
      t.tone(
        at,
        0.13,
        (_s, u) => f * (0.78 + 0.3 * u),
        (_s, u) => g * 0.3 * hump(u, 0.2, 0.3),
        squeak,
      );
      t.tone(
        at + 0.15,
        0.46,
        (s, u) => f * (1.5 - 0.42 * smooth(u)) * (1 + 0.012 * Math.sin(s * 44)),
        (_s, u) => g * 0.34 * hump(u, 0.1, 0.6),
        squeak,
      );
    }
    return t.master(0.26);
  },

  // ── крушение ──
  crack: () => {
    const t = new Tape(0.7, 21);
    for (let i = 0; i < 15; i++) {
      const u = i / 15;
      t.knock(0.46 * u ** 1.5 + t.rand() * 0.02, 420 + t.rand() * 1300, 1 - u * 0.6, {
        ring: 0.55,
        click: 1,
      });
    }
    return t
      .noise(0, 0.32, { pass: 'band', freq: (u) => 2600 - 1500 * u, q: 0.8 }, (s) => 0.35 * decay(s, 0.08))
      .master(0.52);
  },
  /** бум — и рассыпались кубики */
  boom: () => {
    const t = new Tape(1.5, 22);
    t.tone(
      0,
      0.6,
      (s) => 46 + 62 * decay(s, 0.07),
      (s) => 1.25 * clamp01(s / 0.004) * decay(s, 0.17),
    );
    t.noise(0, 0.5, { pass: 'low', freq: (u) => 900 - 700 * u, q: 0.7 }, (s) => 0.8 * decay(s, 0.1));
    for (const [at, f, g] of [
      [0.03, 230, 0.8],
      [0.17, 420, 0.5],
      [0.29, 350, 0.42],
      [0.43, 560, 0.3],
      [0.55, 480, 0.24],
      [0.71, 640, 0.17],
      [0.83, 520, 0.12],
      [0.99, 700, 0.08],
    ] as const)
      t.knock(at, f, g, { ring: 1.1 });
    return t.warm(1.2).master(0.66);
  },
  steam: () => {
    const t = new Tape(1.7, 23);
    t.noise(
      0,
      1.65,
      { pass: 'high', freq: (u) => 2300 + 1700 * u, q: 0.7 },
      (s, u) => 0.8 * hump(u, 0.02, 0.75) * decay(s, 0.6),
    );
    t.noise(0, 0.8, { pass: 'band', freq: (u) => 1100 - 500 * u, q: 1.2 }, (s) => 0.4 * decay(s, 0.16));
    return t.master(0.26);
  },

  // ── праздник ──
  star: () =>
    new Tape(1.4, 24)
      .bell(0, 1318.5, 0.34, 1)
      .bell(0.06, 1975.5, 0.3, 0.6)
      .bell(0.12, 2637, 0.26, 0.4)
      .master(0.34),
  sparkle: () => {
    const t = new Tape(1, 25);
    const scale = [2093, 2349, 2637, 3136, 3520, 4186];
    for (let i = 0; i < 9; i++)
      t.bell(i * 0.052 + t.rand() * 0.02, scale[Math.floor(t.rand() * scale.length)]!, 0.12, 0.8 - i * 0.07);
    return t.master(0.18);
  },

  // ── паровоз ──
  'chug:0': chuff(31, true),
  'chug:1': chuff(32, false),
  'chug:2': chuff(33, false),
  'chug:3': chuff(34, false),
  /** колёсная пара на стыке: «та-дам» */
  joint: () =>
    new Tape(0.24, 35)
      .knock(0, 330, 1, { ring: 0.8, click: 0.9 })
      .tone(0, 0.1, 96, (s) => 0.5 * decay(s, 0.03))
      .master(0.34),

  // ── комната ──
  'clock:0': () =>
    new Tape(0.24, 41)
      .knock(0, 940, 0.7, { ring: 0.9, click: 0.5 })
      .knock(0.006, 410, 0.5, { ring: 1.3, click: 0 })
      .master(0.2),
  'clock:1': () =>
    new Tape(0.24, 42)
      .knock(0, 790, 0.7, { ring: 0.9, click: 0.4 })
      .knock(0.006, 350, 0.5, { ring: 1.3, click: 0 })
      .master(0.18),
  /** язычок музыкальной шкатулки, нота до второй октавы */
  comb: () => {
    const t = new Tape(2.4, 43);
    for (const [k, a, l] of [
      [1, 1, 0.62],
      [2.0, 0.16, 0.3],
      [3.01, 0.1, 0.18],
      [6.27, 0.12, 0.05],
    ] as const)
      t.tone(0, 2.38, 523.25 * k, (s) => a * 0.5 * decay(s, l) * clamp01(s / 0.0015));
    return t.noise(0, 0.008, { pass: 'high', freq: 4200 }, (s) => 0.1 * decay(s, 0.0015)).master(0.3);
  },
  /** угольки в печке: редкие тихие щелчки */
  ember: () => {
    const t = new Tape(0.5, 44);
    for (let i = 0; i < 4; i++)
      t.noise(
        t.rand() * 0.4,
        0.02,
        { pass: 'band', freq: 1500 + t.rand() * 2500, q: 2 },
        (s) => (0.3 + t.rand() * 0.02) * decay(s, 0.003),
      );
    return t.master(0.1);
  },
};

export type Extra =
  'chug:0' | 'chug:1' | 'chug:2' | 'chug:3' | 'joint' | 'clock:0' | 'clock:1' | 'comb' | 'ember';

const made = new Map<string, Tape>();
/** Лента по имени; считается один раз */
export function tapeOf(name: string): Tape | null {
  const ready = made.get(name);
  if (ready) return ready;
  if (!(name in presets)) return null;
  const tape = presets[name as SoundName | Extra]();
  made.set(name, tape);
  return tape;
}

/** Звоночки растут по пентатонике: шесть пассажиров — шесть ступеней (план 9.2) */
const STEPS = [0, 2, 4, 7, 9, 12, 14, 16];
export const bellRate = (i: number): number => 2 ** (STEPS[Math.min(i, STEPS.length - 1)]! / 12);
