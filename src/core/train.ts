import type { LevelConfig } from '../config/levels';
import { balance } from '../config/balance';
import type { Cell } from './board';
import type { Dir } from './pieces';
import type { CrashCause } from './events';

export type TrainStatus = 'depot' | 'moving' | 'arrived' | 'crashed';

/** Паровоз. Время — в единицах темпа A от начала раунда. */
export interface Train {
  status: TrainStatus;
  /** клетка, в которой нос паровоза */
  cell: Cell;
  /** курс, которым паровоз покинет эту клетку */
  heading: Dir;
  departAt: number;
  lastStepAt: number;
  nextStepAt: number;
  /** сколько полных «десятков процентов» разгона уже отмечено событием SPEED */
  speedStep: number;
  /** пройденные клетки по порядку — по ним едут вагоны */
  trail: readonly TrailStep[];
  cause: CrashCause | null;
}

export interface TrailStep {
  cell: Cell;
  /** курс въезда и курс выезда */
  from: Dir;
  to: Dir;
}

type Speed = Pick<LevelConfig, 'slowA' | 'fastA'>;

/** Сколько единиц паровоз едет одну клетку через `sinceDepart` единиц после выезда (план 2.4.2) */
export function cellTimeAt(cfg: Speed, sinceDepart: number): number {
  const k = Math.min(1, Math.max(0, sinceDepart / balance.train.rampA));
  return cfg.slowA + (cfg.fastA - cfg.slowA) * k;
}

/** Скорость относительно стартовой: 1 — только выехал */
export const speedRatio = (cfg: Speed, sinceDepart: number): number =>
  cfg.slowA / cellTimeAt(cfg, sinceDepart);

/** Момент n-го шага от текущего момента (n ≥ 1) по настоящему расписанию с учётом разгона (план 8.3) */
export function stepMoment(cfg: Speed, train: Train, n: number): number {
  let at = train.nextStepAt;
  for (let i = 1; i < n; i++) at += cellTimeAt(cfg, at - train.departAt);
  return at;
}
