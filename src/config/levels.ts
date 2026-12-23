/** Таблица уровней (план 4). Длительности и скорости — в единицах темпа A. */
export type HintMode = 'all' | 'glow' | 'none';

export interface LevelConfig {
  /** 1–6, затем 7 — бесконечный (∞) */
  id: number;
  endless: boolean;
  /** фора до выезда */
  departA: number;
  /** время клетки в начале и после разгона */
  slowA: number;
  fastA: number;
  /** кратчайший путь до вокзала, шагов */
  path: readonly [number, number];
  /** деревьев и домиков */
  props: number;
  ponds: number;
  /** доли кусков, % */
  weights: { straight: number; curve: number; cross: number };
  hints: HintMode;
}

const usual = { straight: 36, curve: 52, cross: 12 };

export const levels: readonly LevelConfig[] = [
  {
    id: 1,
    endless: false,
    departA: 14,
    slowA: 3.4,
    fastA: 2.8,
    path: [7, 9],
    props: 3,
    ponds: 1,
    weights: { straight: 34, curve: 50, cross: 16 },
    hints: 'all',
  },
  {
    id: 2,
    endless: false,
    departA: 12,
    slowA: 3.2,
    fastA: 2.6,
    path: [8, 10],
    props: 4,
    ponds: 2,
    weights: usual,
    hints: 'all',
  },
  {
    id: 3,
    endless: false,
    departA: 10,
    slowA: 2.9,
    fastA: 2.3,
    path: [9, 12],
    props: 5,
    ponds: 2,
    weights: usual,
    hints: 'glow',
  },
  {
    id: 4,
    endless: false,
    departA: 9,
    slowA: 2.7,
    fastA: 2.1,
    path: [9, 13],
    props: 5,
    ponds: 2,
    weights: usual,
    hints: 'glow',
  },
  {
    id: 5,
    endless: false,
    departA: 8,
    slowA: 2.6,
    fastA: 2.0,
    path: [10, 13],
    props: 6,
    ponds: 2,
    weights: usual,
    hints: 'none',
  },
  {
    id: 6,
    endless: false,
    departA: 8,
    slowA: 2.5,
    fastA: 1.9,
    path: [10, 13],
    props: 6,
    ponds: 3,
    weights: usual,
    hints: 'none',
  },
  {
    id: 7,
    endless: true,
    departA: 7,
    slowA: 2.3,
    fastA: 1.7,
    path: [10, 13],
    props: 7,
    ponds: 3,
    weights: usual,
    hints: 'none',
  },
];

export const levelById = (id: number): LevelConfig => levels.find((l) => l.id === id) ?? levels[0]!;
