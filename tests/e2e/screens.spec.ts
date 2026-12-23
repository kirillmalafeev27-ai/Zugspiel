import { expect, test, type Page } from '@playwright/test';
import { aim, answer, openGame, startRound } from './helpers';

const SIZES = [
  { w: 360, h: 640, cell: 39.9, bar: 40, touch: true },
  { w: 390, h: 844, cell: 44, bar: 52, touch: true },
  { w: 768, h: 1024, cell: 44, bar: 52, touch: true },
  { w: 1280, h: 720, cell: 44, bar: 56, touch: false },
  { w: 1920, h: 1080, cell: 44, bar: 56, touch: false },
];

/** Кнопки, которые вылезли за экран */
const outside = (page: Page, scope: string): Promise<string[]> =>
  page.evaluate(
    (s) =>
      [...document.querySelectorAll(`${s} button`)]
        .filter((b) => (b as HTMLElement).offsetParent !== null)
        .flatMap((b) => {
          const r = b.getBoundingClientRect();
          const ok = r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
          return ok || r.width === 0 ? [] : [`${b.className} ${JSON.stringify(r)}`];
        }),
    scope,
  );

for (const { w, h, cell, bar, touch } of SIZES)
  test.describe(`${w}×${h}`, () => {
    test.use({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch });

    test('меню и раунд помещаются, клетки — под палец', async ({ page }) => {
      const errors = await openGame(page, { level: 2 });
      await page.waitForTimeout(900);
      // полка и вопрос ждут за краем: они въедут вместе с раундом
      expect(await outside(page, '.menu')).toEqual([]);
      await page.screenshot({ path: `tests/e2e/.shots/menu-${w}x${h}.png` });

      await startRound(page);
      for (let i = 0; i < 2; i++) {
        await aim(page);
        await answer(page, true);
      }
      await aim(page);
      await page.waitForTimeout(500);
      expect(await outside(page, '.train')).toEqual([]);
      const m = await page.evaluate(() => {
        const box = (s: string): DOMRect => document.querySelector(s)!.getBoundingClientRect();
        const bars = [...document.querySelectorAll('.bar')].filter((b) => !(b as HTMLElement).hidden);
        const key = document.querySelector('.bar__key')!;
        return {
          cell: window.__train.stage!.scene.cellPx / Math.min(devicePixelRatio, 2),
          bar: Math.min(...bars.map((b) => b.getBoundingClientRect().height)),
          panel: box('.question').toJSON() as DOMRect,
          key: getComputedStyle(key).display !== 'none',
          landscape: window.__train.layout.landscape,
        };
      });
      expect(m.cell).toBeGreaterThanOrEqual(cell);
      expect(m.bar).toBeGreaterThanOrEqual(bar);
      expect(m.landscape).toBe(w / h >= 1.2);
      // подсказки клавиш — только там, где есть клавиатура (план 11.2.4)
      expect(m.key).toBe(!touch);
      await page.screenshot({ path: `tests/e2e/.shots/round-${w}x${h}.png` });
      expect(errors).toEqual([]);
    });
  });
