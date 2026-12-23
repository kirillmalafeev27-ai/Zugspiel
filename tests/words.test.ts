import { describe, expect, it } from 'vitest';
import { ru } from '../src/i18n/ru';
import { sfx, sfxIds } from '../src/i18n/sfx.de';
import { tips } from '../src/i18n/tips.ru';
import { plural } from '../src/shared/i18n/plural';

describe('тексты (план 11.7)', () => {
  it('русские числительные', () => {
    const f = (n: number): string => plural(n, 'кусок', 'куска', 'кусков');
    expect([1, 2, 5, 11, 12, 21, 22, 25, 111, 101].map(f)).toEqual([
      'кусок',
      'куска',
      'кусков',
      'кусков',
      'кусков',
      'кусок',
      'куска',
      'кусков',
      'кусков',
      'кусок',
    ]);
  });

  it('слова-звуки есть на обоих языках и набраны капсом', () => {
    for (const lang of ['de', 'ru'] as const)
      for (const id of sfxIds) {
        expect(sfx[lang][id]).toBeTruthy();
        expect(sfx[lang][id]).toBe(sfx[lang][id].toUpperCase());
      }
  });

  it('в интерфейсе капса нет', () => {
    const walk = (v: unknown): string[] =>
      typeof v === 'string' ? [v] : typeof v === 'object' && v ? Object.values(v).flatMap(walk) : [];
    for (const s of walk(ru)) expect(/[А-ЯЁ]{3,}/.test(s), s).toBe(false);
  });

  it('шесть фактов для экрана загрузки', () => {
    expect(tips).toHaveLength(6);
  });
});
