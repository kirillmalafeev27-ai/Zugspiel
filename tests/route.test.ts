import { describe, expect, it } from 'vitest';
import { levels } from '../src/config/levels';
import { generateLevel } from '../src/core/levelGen';
import { exitOf, rotFor } from '../src/core/pieces';
import { suggestRouteFor } from '../src/core/route';
import { findFrontOf } from '../src/core/track';
import type { Placed } from '../src/core/board';
import { H, OPEN, V, at, levelFrom, stateOn } from './helpers';

const level = levelFrom(OPEN);

describe('подсказка пути (план 13.3.6, 14.3)', () => {
  it('кратчайший путь начинается от обрыва и кончается у вокзала', () => {
    const s = stateOn(level, { pieces: [[at(level, 3, 7), V]] });
    const route = suggestRouteFor(level, s.pieces, s.train)!;
    expect(route.steps[0]!.cell).toBe(at(level, 3, 6));
    expect(route.steps.at(-1)!.cell).toBe(at(level, 3, 1));
    expect(route.cost).toBe(6);
  });

  it('уложенный впрок подходящий кусок стоит 0, замена — 1.5', () => {
    const fits = stateOn(level, { pieces: [[at(level, 3, 4), V]] });
    expect(suggestRouteFor(level, fits.pieces, fits.train)!.cost).toBe(6);
    const wall = levelFrom(`
      ...S...
      .......
      .......
      .......
      TTT.TTT
      .......
      .......
      .......
      ...D...
    `);
    const across = stateOn(wall, { pieces: [[at(wall, 3, 4), H]] });
    const route = suggestRouteFor(wall, across.pieces, across.train)!;
    expect(route.cost).toBe(7.5 - 0);
    expect(route.steps.find((s) => s.cell === at(wall, 3, 4))!.need).toBe('replace');
  });

  it('путь дотянут — подсказки нет', () => {
    const s = stateOn(level, {
      pieces: [7, 6, 5, 4, 3, 2, 1].map((r) => [at(level, 3, r), V]),
    });
    expect(suggestRouteFor(level, s.pieces, s.train)).toBeNull();
  });

  it('по подсказке на любом поле можно доложить рельсы до вокзала', () => {
    for (let seed = 1; seed <= 140; seed++) {
      const cfg = levels[seed % levels.length]!;
      const lvl = generateLevel(cfg, seed);
      const s = stateOn(lvl);
      const route = suggestRouteFor(lvl, s.pieces, s.train)!;
      expect(route.cost).toBeGreaterThanOrEqual(lvl.pathLength);
      const pieces: (Placed | null)[] = s.pieces.slice();
      for (const step of route.steps) {
        const kind = step.from === step.to ? 'straight' : 'curve';
        const rot = rotFor(kind, step.from, step.to)!;
        expect(exitOf({ kind, rot }, step.from)).toBe(step.to);
        pieces[step.cell] = { kind, rot, passed: 0, serial: 0 };
      }
      expect(findFrontOf(lvl, pieces, s.train).kind).toBe('station');
    }
  });
});
