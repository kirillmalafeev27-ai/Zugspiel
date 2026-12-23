import { describe, expect, it } from 'vitest';
import { createQueue, shiftQueue } from '../src/core/queue';
import { levels } from '../src/config/levels';

const usual = { straight: 36, curve: 52, cross: 12 };

describe('очередь кусков (план 2.2.2–2.2.3)', () => {
  it('видны текущий кусок и два следующих; очередь сдвигается, в конец выпадает новый', () => {
    const q = createQueue(7, usual);
    expect(q.next).toHaveLength(2);
    const s = shiftQueue(q, usual);
    expect(s.current).toBe(q.next[0]);
    expect(s.next[0]).toBe(q.next[1]);
    expect(s.next).toHaveLength(2);
  });

  it('один сид — одна и та же последовательность', () => {
    const draw = (seed: number): string[] => {
      let q = createQueue(seed, usual);
      return Array.from({ length: 60 }, () => {
        const k = q.current;
        q = shiftQueue(q, usual);
        return k;
      });
    };
    expect(draw(42)).toEqual(draw(42));
    expect(draw(42)).not.toEqual(draw(43));
  });

  it.each(levels.map((l) => [l.id, l] as const))('уровень %i: доли кусков близки к таблице', (_id, cfg) => {
    const count = { straight: 0, curve: 0, cross: 0 };
    let q = createQueue(cfg.id * 991, cfg.weights);
    const n = 20000;
    for (let i = 0; i < n; i++) {
      count[q.current]++;
      q = shiftQueue(q, cfg.weights);
    }
    for (const k of ['straight', 'curve', 'cross'] as const) {
      expect(Math.abs((count[k] / n) * 100 - cfg.weights[k])).toBeLessThan(1.5);
    }
  });
});
