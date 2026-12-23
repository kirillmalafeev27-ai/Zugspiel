import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers';

/** Тест читаемости поля (план 8.4): контрасты меряются по настоящему кадру */
for (const [name, viewport, deviceScaleFactor] of [
  ['телефон', { width: 390, height: 844 }, 2],
  ['ноутбук', { width: 1280, height: 720 }, 1],
] as const)
  test.describe(name, () => {
    test.use({ viewport, deviceScaleFactor });
    test('бук, пазы, призрак и крыло семафора различимы: 3 : 1', async ({ page }) => {
      const errors = watchErrors(page);
      await page.goto('/?scene=board&samples=8');
      await expect(page).toHaveTitle('ready', { timeout: 60_000 });
      const contrasts = await page.evaluate(
        () => (window as unknown as { __board: { result: Record<string, number> } }).__board.result,
      );
      expect(Object.keys(contrasts)).toHaveLength(6);
      for (const [what, ratio] of Object.entries(contrasts)) expect(ratio, what).toBeGreaterThanOrEqual(3);
      expect(errors).toEqual([]);
    });
  });
