import { describe, expect, it } from 'vitest';
import { balance } from '../src/config/balance';
import { GROUND_Y } from '../src/shared/toy3d/engine';
import { layoutFor, type Rect } from '../src/shared/layout';

const { cols, rows } = balance.field;
const v = balance.view;
/** то же, что меряет игра: коврик с рамкой и запасом под высокие игрушки */
const wide = (c: number): number => c + 0.4 + v.sideCells * 2;
const tall = (r: number): number => (r + 0.4) * GROUND_Y + v.headCells + v.footCells;
const span = { portrait: { w: wide(cols), h: tall(rows) }, landscape: { w: wide(rows), h: tall(cols) } };
const none = { top: 0, right: 0, bottom: 0, left: 0 };

const cellOf = (field: Rect, landscape: boolean): number => {
  const [c, r] = landscape ? [rows, cols] : [cols, rows];
  return Math.min(field.w / wide(c), field.h / tall(r));
};
const apart = (a: Rect, b: Rect): boolean =>
  a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5;

// на самых низких телефонах девять рядов не помещаются по 44 px: место делят поле и бруски (DECISIONS.md)
describe.each([
  ['старый телефон 360×640', 360, 640, 39.9, 200],
  ['маленький телефон 375×667', 375, 667, 42, 200],
  ['узкий телефон 360×800', 360, 800, 44, 300],
  ['телефон 390×844', 390, 844, 44, 300],
  ['большой телефон 430×932', 430, 932, 44, 300],
  ['планшет 768×1024', 768, 1024, 44, 300],
  ['ноутбук 1280×720', 1280, 720, 44, 340],
  ['монитор 1920×1080', 1920, 1080, 44, 340],
  ['телефон боком 844×390', 844, 390, 44, 300],
])('раскладка: %s (план 11.1)', (_, w, h, minCell, minPanel) => {
  const l = layoutFor(w, h, none, span);

  it('портрет или ландшафт — по порогу 1.2', () => {
    expect(l.landscape).toBe(w / h >= 1.2);
  });

  it('панели не заходят друг на друга и не вылезают за экран', () => {
    expect(apart(l.hud, l.question)).toBe(true);
    expect(apart(l.hud, l.field)).toBe(true);
    expect(apart(l.field, l.question)).toBe(true);
    for (const r of [l.hud, l.field, l.question]) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(w + 0.5);
      expect(r.y + r.h).toBeLessThanOrEqual(h + 0.5);
    }
  });

  it('клетка — под палец, вопросу хватает места', () => {
    expect(cellOf(l.field, l.landscape)).toBeGreaterThanOrEqual(minCell);
    expect(l.landscape ? l.question.w : l.question.h).toBeGreaterThanOrEqual(minPanel);
  });
});

describe('вырез и полоса жестов', () => {
  it('ничего не лезет под них', () => {
    const inset = { top: 47, right: 0, bottom: 34, left: 0 };
    const l = layoutFor(390, 844, inset, span);
    expect(l.hud.y).toBeGreaterThanOrEqual(47);
    expect(l.question.y + l.question.h).toBeLessThanOrEqual(844 - 34);
    const side = layoutFor(844, 390, { top: 0, right: 47, bottom: 21, left: 47 }, span);
    expect(side.field.x).toBeGreaterThanOrEqual(47);
    expect(side.question.x + side.question.w).toBeLessThanOrEqual(844 - 47);
  });
});

describe('раскладка под длинные задания', () => {
  const sizes = [
    ['360×640', 360, 640, 35.5, 270],
    ['390×664', 390, 664, 38.5, 280],
    ['360×800', 360, 800, 39, 340],
    ['390×844', 390, 844, 43, 355],
    ['768×1024', 768, 1024, 44, 400],
    ['844×390', 844, 390, 39, 340],
    ['1280×800', 1280, 800, 44, 480],
  ] as const;

  it.each(sizes)('%s: панель крупнее, клетка почти не мельчает', (_, w, h, minCell, minPanel) => {
    const l = layoutFor(w, h, none, span, { task: true });
    expect(cellOf(l.field, l.wide)).toBeGreaterThanOrEqual(minCell);
    expect(l.landscape ? l.question.w : l.question.h).toBeGreaterThanOrEqual(minPanel);
    expect(apart(l.field, l.question)).toBe(true);
    expect(apart(l.hud, l.question)).toBe(true);
    expect(l.question.y + l.question.h).toBeLessThanOrEqual(h + 0.5);
  });

  it('на невысоком телефоне поле ложится на бок, на высоком — стоит', () => {
    expect(layoutFor(360, 640, none, span, { task: true }).wide).toBe(true);
    expect(layoutFor(390, 844, none, span, { task: true }).wide).toBe(false);
    // короткие вопросы — поле стоит всегда
    expect(layoutFor(360, 640, none, span).wide).toBe(false);
  });

  it('посреди раунда поле не переворачивается, даже если высота чуть изменилась', () => {
    for (const wide of [true, false])
      expect(layoutFor(390, 720, none, span, { task: true, wide }).wide).toBe(wide);
  });
});
