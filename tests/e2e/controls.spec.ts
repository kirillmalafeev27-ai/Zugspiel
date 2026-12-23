import { expect, test, type Page } from '@playwright/test';
import { aim, answer, openGame, roundIsOn, snapshot, startRound, tapCell } from './helpers';

const right = (page: Page): Promise<number> =>
  page.evaluate(() => window.__train.panel.current!.correctIndex);

test('вся игра — с клавиатуры', async ({ page }) => {
  const errors = await openGame(page, { fresh: true });
  await page.keyboard.press('Enter');
  await page.waitForSelector('.intro');
  await page.keyboard.press('Enter');

  // первая подсказка машиниста останавливает раунд
  await page.waitForSelector('.lesson');
  expect((await snapshot(page)).paused).toBe(true);
  await expect(page.locator('.lesson .btn')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.lesson')).toHaveCount(0);
  expect((await snapshot(page)).paused).toBe(false);

  // курсор встаёт на обрыв, Enter выбирает клетку, R поворачивает, X — в ящик, пробел снимает
  await page.evaluate(() =>
    window.__train.round!.patch((s) => ({ ...s, queue: { ...s.queue, current: 'curve' } })),
  );
  const intent = async (): Promise<{ kind: string; index?: number } | null> =>
    (await snapshot(page)).intent as never;
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  expect(await intent()).toMatchObject({ kind: 'lay', index: 0 });
  await page.keyboard.press('r');
  expect(await intent()).toMatchObject({ kind: 'lay', index: 1 });
  await page.keyboard.press('x');
  expect(await intent()).toMatchObject({ kind: 'crate' });
  await page.keyboard.press('Space');
  expect(await intent()).toBeNull();

  // цифра отвечает, рельс ложится
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  await page.keyboard.press(String((await right(page)) + 1));
  await expect.poll(async () => (await snapshot(page)).laid).toBe(1);

  // P — пауза, Tab ходит по кнопкам, Esc — дальше
  await page.keyboard.press('p');
  await page.waitForSelector('.pause');
  await expect(page.getByRole('button', { name: 'Поехали дальше' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Заново' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause')).toHaveCount(0);
  expect((await snapshot(page)).paused).toBe(false);
  expect(errors).toEqual([]);
});

test('двойной тап отвечает один раз, а на паузе вопрос не виден и время стоит', async ({ page }) => {
  const errors = await openGame(page);
  await startRound(page);
  await aim(page);
  await page.waitForTimeout(200);
  const first = await snapshot(page);
  await page
    .locator('.bar')
    .nth(await right(page))
    .dblclick();
  await expect.poll(async () => (await snapshot(page)).question).not.toBe(first.question);
  expect(await snapshot(page)).toMatchObject({ correct: 1, wrong: 0, laid: 1 });

  // окно потеряло фокус — игра сама встаёт на паузу
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForSelector('.pause');
  await expect(page.locator('.question')).toHaveClass(/is-blurred/);
  const text = page.locator('.question__body');
  await expect.poll(() => text.evaluate((n) => getComputedStyle(n).filter)).toContain('blur');
  const paused = await snapshot(page);
  await page.keyboard.press('1');
  await page.waitForTimeout(700);
  expect(await snapshot(page)).toEqual(paused);

  await page.getByRole('button', { name: 'Поехали дальше' }).click();
  await expect.poll(async () => (await snapshot(page)).time).toBeGreaterThan(paused.time);
  expect(errors).toEqual([]);
});

test('верный ответ без клетки: действие ждёт тапа, вторым не накопить', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await answer(page, true);
  await expect(page.locator('.question__does')).toHaveText('Готов! Выбери клетку');
  await expect(page.locator('.question')).toHaveClass(/is-idle/);
  await expect(page.locator('.bar').first()).toBeDisabled();
  const start = await page.evaluate(() => window.__train.round!.level.start);
  await tapCell(page, start);
  await expect.poll(async () => (await snapshot(page)).laid).toBe(1);
  await expect(page.locator('.question')).not.toHaveClass(/is-idle/);
  await answer(page, false);
  expect(await snapshot(page)).toMatchObject({ correct: 1, wrong: 1, laid: 1 });
});

test('поворот экрана посреди раунда: поле поворачивается, раунд продолжается', async ({ page }) => {
  const errors = await openGame(page);
  await startRound(page);
  for (let i = 0; i < 2; i++) {
    await aim(page);
    await answer(page, true);
  }
  const before = await snapshot(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(() => window.__train.layout.landscape && !window.__train.round!.state.paused);
  await roundIsOn(page);
  const after = await snapshot(page);
  expect(after).toMatchObject({ pieces: before.pieces, laid: before.laid, correct: before.correct });

  // те же клетки под пальцем, те же правила
  expect(await aim(page)).toBe(true);
  await answer(page, true);
  await expect
    .poll(async () => {
      const s = await snapshot(page);
      return s.laid + s.crated;
    })
    .toBe(before.laid + before.crated + 1);

  // обратно — на паузе: пауза остаётся, время стоит
  await page.keyboard.press('p');
  await page.waitForSelector('.pause');
  const paused = await snapshot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => !window.__train.layout.landscape);
  await expect(page.getByRole('button', { name: 'Поехали дальше' })).toBeVisible();
  expect(await snapshot(page)).toEqual(paused);
  expect(errors).toEqual([]);
});
