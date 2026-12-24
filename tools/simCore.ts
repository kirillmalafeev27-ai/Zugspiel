import { balance } from '../src/config/balance';
import type { LevelConfig } from '../src/config/levels';
import { botMove, type BotKind } from '../src/core/bots';
import type { CrashCause } from '../src/core/events';
import { generateLevel } from '../src/core/levelGen';
import { mulberry32, type Rng } from '../src/core/rng';
import { starsOf } from '../src/core/rules';
import { createState, isOver, reduce, type GameState } from '../src/core/state';

export interface SimOptions {
  runs: number;
  /** доля верных ответов */
  p: number;
  medianSec: number;
  seed?: number;
  /** разброс времени ответа; без него — как у вопросов банка */
  sigma?: number;
  /** сколько висит показ ошибки, с */
  wrongSec?: number;
  /** запас темпа: во сколько раз раунд медленнее настоящей медианы */
  allowance?: number;
}

/** Чем задания генератора отличаются от вопросов банка для часов: думают дольше и неровнее */
export const taskSide = (
  medianSec: number,
): Pick<SimOptions, 'medianSec' | 'sigma' | 'wrongSec' | 'allowance'> => ({
  medianSec,
  sigma: balance.sim.sigmaTask,
  wrongSec: balance.question.wrongTaskMs / 1000,
  allowance: balance.paceTask.allowance,
});

export interface SimReport {
  win: number;
  two: number;
  three: number;
  causes: Record<CrashCause, number>;
  laid: number;
  crated: number;
  replaced: number;
  seconds: number;
}

/** Стандартная нормальная величина (Бокс — Мюллер) */
const normal = (rng: Rng): number => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

/** Время ответа — логнормальное с заданной медианой (план 14.2) */
export const answerSec = (rng: Rng, medianSec: number, sigma: number = balance.sim.sigma): number =>
  medianSec * Math.exp(sigma * normal(rng));

/** Один раунд ботом: возвращает последнее состояние */
export function runOnce(cfg: LevelConfig, bot: BotKind, opt: SimOptions, seed: number): GameState {
  const rng = mulberry32(seed ^ 0x1234567);
  const { medianSec, allowance = 1, wrongSec = balance.sim.wrongSec } = opt;
  let state = createState(cfg, generateLevel(cfg, seed), { tMedSec: medianSec * allowance, accuracy: opt.p });
  const tick = (sec: number): void => {
    state = reduce(state, { type: 'TICK', dt: sec * 1000 }).state;
  };
  while (!isOver(state)) {
    const sec = answerSec(rng, medianSec, opt.sigma);
    tick(sec);
    if (isOver(state)) break;
    const correct = rng() < opt.p;
    if (correct) {
      const move = botMove(state, bot);
      if (move) state = reduce(state, move).state;
    }
    state = reduce(state, { type: 'ANSWER', correct, timeMs: sec * 1000 }).state;
    tick((correct ? 0 : wrongSec) + balance.sim.swapSec);
  }
  return state;
}

export function runMany(cfg: LevelConfig, bot: BotKind, opt: SimOptions): SimReport {
  const sum: SimReport = {
    win: 0,
    two: 0,
    three: 0,
    causes: { gap: 0, mismatch: 0, wall: 0 },
    laid: 0,
    crated: 0,
    replaced: 0,
    seconds: 0,
  };
  for (let i = 0; i < opt.runs; i++) {
    const s = runOnce(cfg, bot, opt, ((opt.seed ?? 1) * 1_000_003 + i * 7919) | 0);
    const stars = starsOf(s);
    if (stars >= 1) sum.win++;
    if (stars >= 2) sum.two++;
    if (stars >= 3) sum.three++;
    if (s.train.cause) sum.causes[s.train.cause]++;
    sum.laid += s.stats.laid;
    sum.crated += s.stats.crated;
    sum.replaced += s.stats.replaced;
    sum.seconds += s.time * s.unitSec;
  }
  const n = opt.runs;
  return {
    win: sum.win / n,
    two: sum.two / n,
    three: sum.three / n,
    causes: { gap: sum.causes.gap / n, mismatch: sum.causes.mismatch / n, wall: sum.causes.wall / n },
    laid: sum.laid / n,
    crated: sum.crated / n,
    replaced: sum.replaced / n,
    seconds: sum.seconds / n,
  };
}
