import { describe, expect, it } from 'vitest';
import { balance } from '../src/config/balance';
import { levelById } from '../src/config/levels';
import { runMany, taskSide } from '../tools/simCore';

/**
 * Быстрая проверка целей баланса (план 14.5). Прогоны короче, чем в `npm run sim`,
 * поэтому к границам добавлен запас на случайный разброс.
 */
const NOISE = 0.05;
const opt = { runs: 160, p: 0.8, medianSec: 5, seed: 3 };

describe('баланс (план 14.5)', () => {
  it.each([
    [1, 0.96, 1],
    [2, 0.93, 0.98],
    [3, 0.88, 0.96],
    [4, 0.82, 0.91],
    [5, 0.74, 0.84],
    [6, 0.7, 0.82],
    [7, 0.6, 0.72],
  ])('уровень %i: осторожный бот побеждает в нужной доле раундов', (id, lo, hi) => {
    const { win } = runMany(levelById(id), 'careful', opt);
    expect(win).toBeGreaterThanOrEqual(lo - NOISE);
    expect(win).toBeLessThanOrEqual(hi + NOISE);
  });

  it('укладка впрок окупается', () => {
    for (const id of [3, 4]) {
      const careful = runMany(levelById(id), 'careful', opt).win;
      expect(careful - runMany(levelById(id), 'frontOnly', opt).win).toBeGreaterThan(0.15);
    }
  });

  it('пассажиры — настоящий выбор', () => {
    const cfg = levelById(4);
    const careful = runMany(cfg, 'careful', opt);
    const direct = runMany(cfg, 'direct', opt);
    const greedy = runMany(cfg, 'greedy', opt);
    expect(direct.two).toBeLessThan(careful.two * 0.6);
    expect(greedy.three).toBeGreaterThan(careful.three);
    expect(careful.win - greedy.win).toBeGreaterThan(0.03);
  });

  it('знание окупается', () => {
    const cfg = levelById(4);
    const strong = runMany(cfg, 'careful', { ...opt, p: 0.9 }).win;
    const weak = runMany(cfg, 'careful', { ...opt, p: 0.65 }).win;
    expect(strong).toBeGreaterThan(0.88);
    expect(weak).toBeLessThan(0.72 + NOISE);
  });

  // над заданием от ИИ думают втрое дольше и неровнее, но раунд от этого не становится труднее
  it.each([1, 3, 5])('уровень %i: на заданиях от ИИ побед столько же, сколько на словах', (id) => {
    const cfg = levelById(id);
    const words = runMany(cfg, 'careful', opt);
    const tasks = runMany(cfg, 'careful', { ...opt, ...taskSide(balance.paceTask.tMedByLevel.B1) });
    expect(Math.abs(tasks.win - words.win)).toBeLessThan(0.03 + NOISE);
  });
});
