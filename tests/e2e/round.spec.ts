import { expect, test } from '@playwright/test';
import { aim, answer, openGame, snapshot, startRound } from './helpers';

test('довести паровоз до вокзала', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = await openGame(page, { level: 1 });
  await startRound(page);

  // один раз ошибиться: рельс не ложится, верный вариант подсвечен, вопрос сменяется сам
  await aim(page);
  const before = await snapshot(page);
  await answer(page, false);
  await expect(page.locator('.bar--bad')).toHaveCount(1);
  await expect(page.locator('.bar--good')).toHaveCount(1);
  await expect(page.locator('.question__oops')).toBeVisible();
  const after = await snapshot(page);
  expect(after).toMatchObject({ laid: before.laid, wrong: 1, pieces: before.pieces });

  // ходить, пока путь не замкнётся; выбранная клетка после ошибки сохраняется
  let turns = 0;
  while (await aim(page)) {
    const was = await snapshot(page);
    await answer(page, true);
    const now = await snapshot(page);
    expect(now.laid + now.crated).toBe(was.laid + was.crated + 1);
    expect(++turns).toBeLessThan(40);
  }
  await expect(page.locator('.question__does')).toHaveText('Путь готов!');

  // ждать отправления незачем: «Полный ход»
  await page.evaluate(() => Object.assign(window.__dev.balance.train, { fullSteam: 14 }));
  await page.getByRole('button', { name: 'Полный ход' }).click();
  await expect(page.locator('.results')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.results')).toContainText('Паровоз на вокзале!');
  await expect(page.getByRole('button', { name: 'Дальше' })).toBeVisible();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('train:progress')!));
  expect(saved.levels['1'].stars).toBeGreaterThanOrEqual(1);
  expect(saved.levels['1'].bestMs).toBeGreaterThan(0);
  const pace = await page.evaluate(() => JSON.parse(localStorage.getItem('series:pace')!));
  expect(pace.marks.filter((m: boolean) => !m)).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('рельсы кончились: крушение, итоги и новая попытка', async ({ page }) => {
  const errors = await openGame(page, { level: 2, seed: 4 });
  await startRound(page);
  await aim(page);
  await answer(page, true);
  // время — почти к отправлению, рельсы — только один кусок
  await page.evaluate(() => {
    const round = window.__train.round!;
    round.patch((s) => ({ ...s, time: s.train.departAt - 0.1 }));
    Object.assign(window.__dev.balance, { maxFrameMs: 900 });
  });
  await expect(page.locator('.results')).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('.results')).toContainText('Рельсы кончились');
  // семафор убран целиком: огонь не висит в воздухе без столбика
  const lit = await page.evaluate(() => {
    const { hints } = window.__train.stage!.scene as unknown as {
      hints: { semaphore: { parts: { visible: boolean }[] } };
    };
    return hints.semaphore.parts.filter((p) => p.visible).length;
  });
  expect(lit).toBe(0);
  await expect(page.getByRole('button', { name: 'Дальше' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ещё раз' }).click();
  await page.waitForSelector('.intro');
  expect(await snapshot(page)).toMatchObject({ laid: 0, correct: 0, time: 0 });
  expect(errors).toEqual([]);
});
