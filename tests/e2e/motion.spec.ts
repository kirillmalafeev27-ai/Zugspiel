import { expect, test, type Page } from '@playwright/test';
import { aim, answer, openGame, startRound } from './helpers';

declare global {
  interface Window {
    /** все положения камеры, какие были */
    cameraAt: Set<string>;
  }
}

const watchCamera = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const cam = window.__train.stage!.scene.cameras.main;
    window.cameraAt = new Set();
    const look = (): void => {
      window.cameraAt.add([cam.scrollX, cam.scrollY, cam.zoom].map((v) => v.toFixed(3)).join(' '));
      requestAnimationFrame(look);
    };
    look();
  });
const positions = (page: Page): Promise<number> => page.evaluate(() => window.cameraAt.size);

/** Бесконечные анимации интерфейса: пульсация и покачивание */
const pulses = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations === Infinity)
        .length,
  );

for (const calm of [true, false])
  test(
    calm ? '«меньше движения»: камера стоит, ничего не пульсирует' : 'обычно камера вздрагивает',
    async ({ page }) => {
      // режим берётся из системы сам, без похода в настройки
      await page.emulateMedia({ reducedMotion: calm ? 'reduce' : 'no-preference' });
      const errors = await openGame(page, { level: 2, seed: 4 });
      await expect(page.locator('.train')).toHaveClass(calm ? /is-calm/ : /^train(?!.*is-calm)/);
      await startRound(page);
      await page.waitForTimeout(400);
      await watchCamera(page);
      await aim(page);
      await answer(page, true);
      await page.waitForTimeout(900);
      if (calm) expect(await pulses(page)).toBe(0);

      await page.evaluate(() => {
        const round = window.__train.round!;
        round.patch((s) => ({ ...s, time: s.train.departAt - 0.1 }));
        Object.assign(window.__dev.balance, { maxFrameMs: 300 });
      });
      await expect(page.locator('.results')).toBeVisible({ timeout: 60_000 });
      if (calm) expect(await positions(page)).toBe(1);
      else expect(await positions(page)).toBeGreaterThan(3);
      expect(errors).toEqual([]);
    },
  );

test('настройки применяются сразу и переживают перезагрузку', async ({ page }) => {
  const errors = await openGame(page);
  await page.getByRole('button', { name: 'Настройки' }).click();
  const choose = (group: string, name: string): Promise<void> =>
    page.getByRole('radiogroup', { name: group }).getByRole('radio', { name }).click();

  await choose('Меньше движения', 'Да');
  await expect(page.locator('.train')).toHaveClass(/is-calm/);
  await choose('Без звука', 'Да');
  await choose('Подсказки пути', 'Нет');
  await choose('Слова-звуки', 'Русский');
  await page.getByRole('slider', { name: 'Звуки' }).fill('30');
  const chosen = { calm: true, muted: true, hints: false, words: 'ru', effects: 0.3 };
  expect(await page.evaluate(() => window.__train.settings.now)).toMatchObject(chosen);
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page.locator('.menu')).toBeVisible();

  await page.reload();
  await page.waitForSelector('.menu .btn--big', { timeout: 60_000 });
  expect(await page.evaluate(() => window.__train.settings.now)).toMatchObject(chosen);
  await expect(page.locator('.train')).toHaveClass(/is-calm/);
  expect(errors).toEqual([]);
});
