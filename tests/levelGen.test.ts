import { describe, expect, it } from 'vitest';
import { balance } from '../src/config/balance';
import { levels } from '../src/config/levels';
import { colOf, neighbor, rowOf } from '../src/core/board';
import { generateLevel, stationEnds } from '../src/core/levelGen';
import { DIRS } from '../src/core/pieces';
import { freeDistance, isBuildable, searchRoute } from '../src/core/route';

describe('генератор уровня (план 5): 1000 сидов', () => {
  it('поле всегда с путём нужной длины и двумя платформами', () => {
    const warnings: string[] = [];
    for (let i = 0; i < 1000; i++) {
      const cfg = levels[i % levels.length]!;
      const level = generateLevel(cfg, i * 7919 + 3, (m) => warnings.push(m));
      const count = (t: string): number => level.terrain.filter((x) => x === t).length;

      // депо на нижнем крае, не в углу; клетка перед ним свободна
      expect(rowOf(level, level.depot)).toBe(balance.field.rows - 1);
      expect(colOf(level, level.depot)).toBeGreaterThan(0);
      expect(colOf(level, level.depot)).toBeLessThan(balance.field.cols - 1);
      expect(level.start).toBe(neighbor(level, level.depot, 0));
      expect(level.terrain[level.start]).toBe('felt');

      // вокзал в трёх дальних рядах, хотя бы один конец внутри поля и свободен
      expect(rowOf(level, level.station.cell)).toBeLessThan(3);
      const ends = stationEnds(level);
      expect(ends.length).toBeGreaterThan(0);
      for (const e of ends) expect(level.terrain[e]).toBe('felt');

      // препятствия по таблице
      expect(count('tree') + count('house')).toBe(cfg.props);
      expect(level.ponds).toHaveLength(cfg.ponds);
      for (const pond of level.ponds) {
        expect([2, 3]).toContain(pond.length);
        for (const c of pond) expect(level.terrain[c]).toBe('pond');
      }

      // путь
      expect(level.pathLength).toBe(freeDistance(level, level.start, ends));
      expect(level.pathLength).toBeGreaterThanOrEqual(cfg.path[0]);
      expect(level.pathLength).toBeLessThanOrEqual(cfg.path[1]);

      // платформы
      expect(level.platforms).toHaveLength(2);
      const [a, b] = level.platforms as [number, number];
      expect(DIRS.some((d) => neighbor(level, a, d) === b)).toBe(false);
      for (const p of level.platforms) {
        expect(level.terrain[p]).toBe('felt');
        expect(ends).not.toContain(p);
        expect(freeDistance(level, level.start, [p])).toBeGreaterThanOrEqual(2);
      }
      // за каждой группой и за обеими сразу можно заехать и всё ещё попасть на вокзал
      const empty = new Array<null>(level.terrain.length).fill(null);
      for (const visit of [[a], [b], [a, b]]) {
        const route = searchRoute(level, empty, level.start, level.startHeading, visit);
        expect(route && isBuildable(route)).toBe(true);
      }
    }
    expect(warnings).toEqual([]);
  });

  it('один сид — одно и то же поле', () => {
    for (const cfg of levels) expect(generateLevel(cfg, 77)).toEqual(generateLevel(cfg, 77));
    expect(generateLevel(levels[0]!, 1)).not.toEqual(generateLevel(levels[0]!, 2));
  });
});
