import { describe, expect, it } from 'vitest';
import { bellRate, presets, tapeOf } from '../src/audio/presets';
import { RATE } from '../src/shared/audio/synth';

const names = Object.keys(presets) as (keyof typeof presets)[];

describe('звуки синтезируются числами (план 10)', () => {
  it.each(names)('%s: чистый, без перегруза и щелчка в конце', (name) => {
    const { data } = tapeOf(name)!;
    let peak = 0;
    let sum = 0;
    let bad = 0;
    for (const x of data) {
      if (!Number.isFinite(x)) bad++;
      peak = Math.max(peak, Math.abs(x));
      sum += x * x;
    }
    expect(bad).toBe(0);
    expect(peak).toBeGreaterThan(0.05);
    expect(peak).toBeLessThanOrEqual(0.7);
    // не тишина
    expect(Math.sqrt(sum / data.length)).toBeGreaterThan(0.002);
    expect(Math.abs(data.at(-1)!)).toBeLessThan(0.001);
    expect(data.length / RATE).toBeLessThan(3);
  });

  it('звук одинаков от запуска к запуску', () => {
    const a = presets.lay();
    const b = presets.lay();
    expect(Buffer.from(a.data.buffer).equals(Buffer.from(b.data.buffer))).toBe(true);
  });

  it('удар слышен сразу: реакция на ответ не запаздывает', () => {
    for (const name of ['lay', 'swap', 'crate', 'right', 'wrong', 'press', 'pick'] as const) {
      const { data } = tapeOf(name)!;
      const peak = data.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
      expect(data.findIndex((x) => Math.abs(x) > peak * 0.3) / RATE).toBeLessThan(0.01);
    }
  });

  it('звоночки пассажиров растут по ступеням', () => {
    const steps = [0, 1, 2, 3, 4, 5].map(bellRate);
    expect(steps[0]).toBe(1);
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeGreaterThan(steps[i - 1]!);
  });

  it('незнакомое имя — не ошибка', () => {
    expect(tapeOf('нет такого')).toBeNull();
  });
});
