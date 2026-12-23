import { describe, expect, it, vi } from 'vitest';
import { balance } from '../src/config/balance';
import { PaceTracker, median } from '../src/shared/pace';
import { QualityWatch } from '../src/shared/quality';
import { memoryStorage, readJson } from '../src/shared/storage';

describe('темп игрока (план 3)', () => {
  it('без истории — 5 секунд и 0.8', () => {
    expect(new PaceTracker(memoryStorage()).pace).toEqual({ tMedSec: 5, accuracy: 0.8 });
  });

  it('медиана последних 20 ответов и доля верных за 30', () => {
    const t = new PaceTracker(memoryStorage());
    for (let i = 0; i < 40; i++) t.add(9000, false);
    for (let i = 0; i < 20; i++) t.add(4000, true);
    expect(t.pace.tMedSec).toBe(4);
    expect(t.pace.accuracy).toBeCloseTo(20 / 30);
  });

  it('темп зажат: 3–10 секунд, точность не ниже 0.5', () => {
    const quick = new PaceTracker(memoryStorage());
    for (let i = 0; i < 20; i++) quick.add(600, true);
    expect(quick.pace).toEqual({ tMedSec: 3, accuracy: 1 });
    const slow = new PaceTracker(memoryStorage());
    for (let i = 0; i < 20; i++) slow.add(60_000, false);
    expect(slow.pace).toEqual({ tMedSec: 10, accuracy: 0.5 });
  });

  it('переживает перезагрузку под общим ключом серии', () => {
    const s = memoryStorage();
    const t = new PaceTracker(s);
    for (let i = 0; i < 6; i++) t.add(7000, i % 2 === 0);
    expect(s.get('series:pace')).toBeTruthy();
    expect(new PaceTracker(s).pace).toEqual(t.pace);
  });

  it('медиана', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

describe('хранилище', () => {
  it('битая или чужая запись заменяется запасной', () => {
    const s = memoryStorage();
    const isNumber = (v: unknown): v is number => typeof v === 'number';
    s.set('a', '{не json');
    s.set('b', '"строка"');
    s.set('c', '5');
    expect(readJson(s, 'a', 1, isNumber)).toBe(1);
    expect(readJson(s, 'b', 1, isNumber)).toBe(1);
    expect(readJson(s, 'c', 1, isNumber)).toBe(5);
    expect(readJson(s, 'нет', 1, isNumber)).toBe(1);
  });
});

describe('качество графики (план 13.6.4)', () => {
  const run = (w: QualityWatch, ms: number, frame: number): void => {
    for (let t = 0; t < ms; t += frame) w.frame(frame);
  };

  it('три секунды ниже 45 FPS — один раз просит «быстро»', () => {
    const low = vi.fn();
    const w = new QualityWatch(low);
    run(w, 5000, 1000 / 60);
    expect(low).not.toHaveBeenCalled();
    run(w, 2500, 1000 / 30);
    expect(low).not.toHaveBeenCalled();
    run(w, 2500, 1000 / 30);
    expect(low).toHaveBeenCalledTimes(1);
    run(w, 20_000, 1000 / 30);
    expect(low).toHaveBeenCalledTimes(1);
  });

  it('короткая запинка и проснувшаяся вкладка не считаются', () => {
    const low = vi.fn();
    const w = new QualityWatch(low);
    for (let i = 0; i < 6; i++) {
      run(w, 1500, 1000 / 30);
      run(w, 2000, 1000 / 60);
      w.frame(9000);
    }
    expect(low).not.toHaveBeenCalled();
  });

  it('порог и выдержка — из баланса', () => {
    expect(balance.quality.lowFps).toBe(45);
    expect(balance.quality.lowFpsHoldMs).toBe(3000);
  });
});
