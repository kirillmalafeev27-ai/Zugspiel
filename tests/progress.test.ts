import { describe, expect, it, vi } from 'vitest';
import { dueLesson } from '../src/app/lessons';
import { Progress, type LessonId } from '../src/app/progress';
import { SettingsStore } from '../src/app/settings';
import { memoryStorage } from '../src/shared/storage';
import { OPEN, at, lay, levelFrom, play, right, stateOn, withQueue, V } from './helpers';

describe('прогресс (план 4.5)', () => {
  it('первый уровень открыт, следующий — после победы с любым числом звёзд', () => {
    const p = new Progress(memoryStorage());
    expect([1, 2, 3].map((i) => p.isOpen(i))).toEqual([true, false, false]);
    expect(p.finish(1, 0, 60_000).unlocked).toBeNull();
    expect(p.isOpen(2)).toBe(false);
    expect(p.finish(1, 1, 60_000).unlocked).toBe(2);
    expect(p.isOpen(2)).toBe(true);
    expect(p.finish(1, 3, 60_000).unlocked).toBeNull();
    expect(p.frontier).toBe(2);
  });

  it('звёзды не убывают, рекорд — лучшее время победы', () => {
    const p = new Progress(memoryStorage());
    expect(p.finish(1, 3, 90_000)).toMatchObject({ record: false, bestMs: 90_000 });
    expect(p.finish(1, 1, 80_000)).toMatchObject({ record: true, bestMs: 80_000 });
    expect(p.finish(1, 0, 10_000)).toMatchObject({ record: false, bestMs: 80_000 });
    expect(p.stars(1)).toBe(3);
  });

  it('на бесконечном пути рекорд — серия вокзалов', () => {
    const p = new Progress(memoryStorage());
    expect(p.finish(7, 1, 1).streak).toBe(1);
    expect(p.finish(7, 2, 1)).toMatchObject({ streak: 2, bestStreak: 2, record: true, bestMs: null });
    expect(p.finish(7, 0, 1)).toMatchObject({ streak: 0, bestStreak: 2, record: false });
  });

  it('сохраняется и не верит мусору', () => {
    const s = memoryStorage();
    new Progress(s).finish(1, 2, 50_000);
    new Progress(s).learn('start');
    const again = new Progress(s);
    expect(again.stars(1)).toBe(2);
    expect(again.knows('start')).toBe(true);
    s.set('progress', '{"levels":{"1":{"stars":9}}}');
    expect(new Progress(s).stars(1)).toBe(0);
  });
});

describe('настройки (план 11.5.6)', () => {
  it('«меньше движения» следует за системой, пока игрок не решил сам', () => {
    let reduced = true;
    const s = new SettingsStore(memoryStorage(), { reducedMotion: () => reduced });
    expect(s.now.calm).toBe(true);
    reduced = false;
    expect(s.now.calm).toBe(false);
    s.set({ calm: true });
    expect(s.now.calm).toBe(true);
  });

  it('хранится только выбор игрока, а автоматическое «быстро» живёт до конца сессии', () => {
    const store = memoryStorage();
    const s = new SettingsStore(store, { reducedMotion: () => false });
    const heard = vi.fn();
    s.onChange(heard);
    s.setForSession({ quality: 'low' });
    expect(s.now.quality).toBe('low');
    expect(s.autoLow).toBe(true);
    s.set({ effects: 0.3 });
    expect(heard).toHaveBeenCalledTimes(2);
    const later = new SettingsStore(store, { reducedMotion: () => false });
    expect(later.now).toMatchObject({ quality: 'high', effects: 0.3 });
    s.set({ quality: 'high' });
    expect(s.now.quality).toBe('high');
    expect(s.autoLow).toBe(false);
  });

  it('негодные значения из хранилища отбрасываются', () => {
    const store = memoryStorage();
    store.set('settings', '{"effects":7,"ambient":0.2,"words":"fr","muted":"да"}');
    const { now } = new SettingsStore(store, { reducedMotion: () => false });
    expect(now).toMatchObject({ effects: 0.8, ambient: 0.2, words: 'de', muted: false });
  });
});

describe('подсказки машиниста (план 11.5.7)', () => {
  const level = levelFrom(OPEN);
  const knows =
    (...ids: LessonId[]) =>
    (id: LessonId) =>
      ids.includes(id);
  const shown = { route: true };
  const front = at(level, 3, 7);

  it('первая — сразу, на клетке обрыва; повторно не звучит', () => {
    const s = stateOn(level);
    expect(dueLesson(s, knows(), shown)).toEqual({ id: 'start', cell: front });
    expect(dueLesson(s, knows('start'), shown)).toBeNull();
  });

  it('кусок не подходит к обрыву, но нужен дальше — «впрок»', () => {
    // вокзал в стороне: путь где-то поворачивает
    const side = levelFrom(`
      ......S
      .......
      .......
      .......
      .......
      .......
      .......
      .......
      ...D...
    `);
    const { state } = play(withQueue(stateOn(side), 'straight', 'curve'), lay(at(side, 3, 7), 0), right);
    const curve = withQueue(state, 'curve');
    const straightAhead = dueLesson(withQueue(state, 'straight'), knows('start'), { route: false });
    const lesson = dueLesson(curve, knows('start'), { route: false });
    // хотя бы один из двух видов куска не нужен прямо перед паровозом
    const spare = [straightAhead, lesson].filter((l) => l?.id === 'spare');
    expect(spare).toHaveLength(1);
    expect(spare[0]!.cell).not.toBe(at(side, 3, 6));
  });

  it('кусок не нужен нигде — «в ящик», показывает на ящик', () => {
    const { state } = play(withQueue(stateOn(level), 'straight'), lay(front, 0), right);
    expect(dueLesson(withQueue(state, 'curve'), knows('start', 'spare'), shown)).toEqual({
      id: 'crate',
      cell: null,
    });
  });

  it('первый жёлтый — про клетку обрыва', () => {
    const { state } = play(withQueue(stateOn(level), 'straight'), lay(front, 0), right);
    expect(dueLesson({ ...state, signal: 'yellow' }, knows('start'), shown)).toEqual({
      id: 'yellow',
      cell: at(level, 3, 6),
    });
  });

  it('путь идёт рядом с платформой — «пассажиры»', () => {
    const near = levelFrom(`
      ...S...
      .......
      .......
      ..o....
      .......
      .......
      .......
      .......
      ...D...
    `);
    const { state } = play(withQueue(stateOn(near), 'straight'), lay(at(near, 3, 7), 0), right);
    const s = withQueue(state, 'straight');
    expect(dueLesson(s, knows('start'), shown)).toEqual({ id: 'platform', cell: at(near, 2, 3) });
    expect(dueLesson(s, knows('start'), { route: false })).toBeNull();
  });

  it('когда путь готов или раунд на паузе, машинист молчит', () => {
    const pieces = [7, 6, 5, 4, 3, 2, 1].map((r) => [at(level, 3, r), V] as [number, typeof V]);
    expect(dueLesson(stateOn(level, { pieces }), knows(), shown)).toBeNull();
    expect(dueLesson({ ...stateOn(level), paused: true }, knows(), shown)).toBeNull();
  });
});
