import { expect, test, type Page } from '@playwright/test';
import { fakeServer, openGame, snapshot, startRound } from './helpers';
import { blank, changed, likeIpad, prints } from './silence';

// iPad: игра грузится, а игрок ушёл в другую программу. Раньше она открывалась полупустой.

const menuIsOn = (page: Page): Promise<unknown> =>
  page.waitForSelector('.menu .btn--big', { timeout: 60_000 });
/** В фоне кадров нет, поэтому ждать надо по часам */
const byClock = { polling: 50, timeout: 60_000 };

test('страницу открыли в фоне: игра собирается, когда её увидят', async ({ page }) => {
  await likeIpad(page, { away: true });
  await page.goto('/?samples=2&seed=3&level=1');
  await page.waitForFunction(() => window.__train, null, byClock);
  await page.waitForTimeout(1500);
  // видеокарту не тревожили: всё равно промолчит
  expect(await page.evaluate(() => [window.__ipad.sent, window.__train.mode])).toEqual([0, 'boot']);
  await page.evaluate(() => {
    window.__ipad.mute = false;
    window.__ipad.away(false);
  });
  await menuIsOn(page);
  const now = await prints(page);
  expect(now.missing).toEqual([]);
  expect(blank(now)).toEqual([]);
});

test('ушли посреди загрузки, а видеокарта замолчала раньше: все картинки как были', async ({ page }) => {
  // без сервера вопросов: от того, когда он ответит, зависит раскладка меню, а от неё — размер стола
  await fakeServer(page, { missing: true });
  await openGame(page, { served: true });
  const clean = await prints(page);
  await likeIpad(page, { fall: 150 });
  await page.reload();
  // трижды за загрузку, на разных листах: через сколько команд случится следующий раз
  for (const more of [300, 300, 1e9]) {
    await page.waitForFunction(() => window.__ipad.mute, null, byClock);
    await page.waitForTimeout(150);
    await page.evaluate(() => window.__ipad.away(true));
    await page.waitForTimeout(250);
    await page.evaluate(() => window.__ipad.away(false));
    // и просыпается она не сразу
    await page.waitForTimeout(150);
    await page.evaluate((n) => {
      window.__ipad.mute = false;
      window.__ipad.fall = window.__ipad.sent + n;
    }, more);
  }
  await menuIsOn(page);
  const now = await prints(page);
  expect(now.missing).toEqual([]);
  expect(changed(clean, now)).toEqual([]);
});

/** Оба контекста WebGL: сцена и мини-рендер. Сначала отобрать, потом вернуть. */
const grab = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const { game, engine } = window.__train.stage!;
    const { gl } = game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
    const gone = [gl, engine.gl].map((c) => c.getExtension('WEBGL_lose_context')!);
    Object.assign(window, { giveBack: () => gone.forEach((e) => e.restoreContext()) });
    gone.forEach((e) => e.loseContext());
  });
const giveBack = (page: Page): Promise<void> =>
  page.evaluate(() => (window as unknown as { giveBack: () => void }).giveBack());

/** Опустошить все канвы: старые браузеры держат их в памяти видеокарты и теряют вместе с ней */
const wipe = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const { skins, art, stage } = window.__train as unknown as {
      skins: { cache: Map<string, { body: { page: HTMLCanvasElement } }> };
      art: { tiles: Map<string, { body: { page: HTMLCanvasElement } }> };
      stage: { game: { textures: { list: Record<string, Phaser.Textures.Texture> } } };
    };
    const sheets = [...skins.cache.values(), ...art.tiles.values()].map((t) => t.body.page);
    for (const [key, { source }] of Object.entries(stage.game.textures.list))
      if (/^(toy-page|soft:)/.test(key)) sheets.push(source[0]!.image as unknown as HTMLCanvasElement);
    sheets.push(...document.querySelectorAll<HTMLCanvasElement>('canvas:is(.skin, .toy)'));
    for (const c of sheets) c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
  });

/** Какую долю сцены занимает зелёное сукно — на том кадре, который видит игрок */
const felt = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const shot = await window.__train.stage!.scene.picture();
    const c = document.createElement('canvas');
    [c.width, c.height] = [shot.width, shot.height];
    const g = c.getContext('2d')!;
    g.drawImage(shot, 0, 0);
    const { data } = g.getImageData(0, 0, c.width, c.height);
    let green = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 1]! > data[i]! + 25) green++;
    return green / (data.length / 4);
  });

for (const empty of [false, true])
  test(`контекст WebGL отобрали и вернули посреди раунда${empty ? ', а канвы опустели' : ''}`, async ({
    page,
  }) => {
    await openGame(page, { settings: { calm: true } });
    await startRound(page);
    const scope = ':is(.hud, .question)';
    const was = await prints(page, scope);
    const green = await felt(page);
    expect(green).toBeGreaterThan(0.2);

    await grab(page);
    if (empty) await wipe(page);
    // раунд ждёт, а не идёт вслепую
    await expect.poll(async () => (await snapshot(page)).paused).toBe(true);
    await page.waitForTimeout(400);
    await giveBack(page);

    await expect(page.locator('.pause')).toBeVisible();
    // опустевшее печётся заново под занавесом, целое остаётся каким было
    await expect
      .poll(async () => {
        const now = await prints(page, scope);
        return [...now.missing, ...blank(now), ...(empty ? [] : changed(was, now))];
      })
      .toEqual([]);
    await expect(page.locator('.curtain')).toBeHidden();
    expect(Math.abs((await felt(page)) - green)).toBeLessThan(0.05);

    await page.keyboard.press('Escape');
    const { time } = await snapshot(page);
    await expect.poll(async () => (await snapshot(page)).time).toBeGreaterThan(time);
  });

test('контекст WebGL не вернули: об этом честно говорит экран', async ({ page }) => {
  await openGame(page);
  await grab(page);
  await expect(page.locator('.train__screens')).toContainText('Видеокарта отвлеклась');
  await expect(page.locator('.curtain')).toBeHidden();
});

test('чужие размеры в фоне: игра их не примеряет', async ({ page }) => {
  await likeIpad(page);
  await openGame(page);
  const made = (): Promise<number> => page.evaluate(() => window.__train.stage!.engine['prints']);
  const before = await made();
  await page.evaluate(() => window.__ipad.away(true));
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(600);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__ipad.away(false));
  await page.waitForTimeout(600);
  // одна проявка — проверка, что видеокарта проснулась
  expect((await made()) - before).toBe(1);
  await expect(page.locator('.menu .btn--big')).toBeVisible();
});
