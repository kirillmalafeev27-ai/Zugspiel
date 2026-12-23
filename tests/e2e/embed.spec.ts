import { expect, test, type Page } from '@playwright/test';
import { ALL_LESSONS, aim, answer, roundIsOn, snapshot, startRound, watchErrors } from './helpers';

declare global {
  interface Window {
    /** слушатели на window и document, которые ещё не сняты */
    listeners: () => string[];
    gl: (WebGLRenderingContext | WebGL2RenderingContext)[];
    audio: AudioContext[];
    intervals: Set<unknown>;
  }
}

/** Учёт всего, что игра обязана вернуть странице */
const keepAccounts = (page: Page): Promise<unknown> =>
  page.addInitScript(() => {
    /** звали ли из кода игры: на странице слушают ещё Vite и сам Playwright */
    const byGame = (): boolean => /\/(?:src|deps)\//.test(new Error().stack ?? '');
    const live = new Map<string, number>();
    for (const [name, target] of [
      ['window', window],
      ['document', document],
    ] as const) {
      const { addEventListener: add, removeEventListener: remove } = target;
      const seen = new Map<unknown, Set<string>>();
      const id = (type: string, o: unknown): string =>
        `${name}:${type}:${typeof o === 'object' ? !!(o as AddEventListenerOptions | null)?.capture : !!o}`;
      target.addEventListener = (type: string, f: never, o?: never): void => {
        add.call(target, type, f, o);
        if (!byGame()) return;
        const key = id(type, o);
        const mine = seen.get(f) ?? seen.set(f, new Set()).get(f)!;
        if (!mine.has(key)) live.set(key, (live.get(key) ?? 0) + 1);
        mine.add(key);
      };
      target.removeEventListener = (type: string, f: never, o?: never): void => {
        const key = id(type, o);
        if (seen.get(f)?.delete(key)) live.set(key, live.get(key)! - 1);
        remove.call(target, type, f, o);
      };
    }
    window.listeners = () => [...live].filter(([, n]) => n > 0).map(([k, n]) => `${k} ×${n}`);

    window.gl = [];
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: [string, unknown?]) {
      const c = getContext.apply(this, a as never) as RenderingContext | null;
      if (/webgl/.test(a[0]) && c && !window.gl.includes(c as never)) window.gl.push(c as never);
      return c;
    } as never;

    window.audio = [];
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor(o?: AudioContextOptions) {
        super(o);
        window.audio.push(this);
      }
    };

    window.intervals = new Set();
    const every = window.setInterval.bind(window) as (...a: unknown[]) => unknown;
    const stop = window.clearInterval.bind(window) as (t: unknown) => void;
    Object.assign(window, {
      setInterval: (...a: unknown[]) => {
        const t = every(...a);
        if (byGame()) window.intervals.add(t);
        return t;
      },
      clearInterval: (t: unknown) => {
        window.intervals.delete(t);
        stop(t);
      },
    });
  });

const seedProgress = (page: Page): Promise<unknown> =>
  page.addInitScript((lessons) => {
    localStorage.setItem('train:progress', JSON.stringify({ levels: {}, streak: 0, bestStreak: 0, lessons }));
  }, ALL_LESSONS);

const menu = (page: Page): Promise<unknown> => page.waitForSelector('.menu .btn--big', { timeout: 60_000 });

test('игра живёт внутри чужой страницы: тапы, клавиши, отчёт', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await seedProgress(page);
  const errors = watchErrors(page);
  await page.goto('/dev/embed.html?samples=2&seed=4');
  await menu(page);
  // игра занимает только своё место
  const slot = await page.locator('#slot').boundingBox();
  expect(await page.locator('.train').boundingBox()).toEqual(slot);

  // Пробел и Enter на кнопке страницы достаются ей, а не игре
  await page.locator('#mount').focus();
  await page.evaluate(() =>
    document.getElementById('mount')!.addEventListener('keydown', (e) => {
      (window as unknown as { stolen: boolean }).stolen = e.defaultPrevented;
    }),
  );
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__train.mode)).toBe('menu');
  // тап мимо игры — и клавиши снова у страницы
  await page.getByRole('heading', { name: 'Урок 12' }).click();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__train.mode)).toBe('menu');

  // страница прокручена до и во время раунда, а тап попадает в ту же клетку
  await page.evaluate(() => window.scrollTo(0, 60));
  await startRound(page);
  await page.evaluate(() => window.scrollTo(0, 130));
  expect(await aim(page)).toBe(true);
  await answer(page, true);
  await expect
    .poll(async () => {
      const s = await snapshot(page);
      return s.laid + s.crated;
    })
    .toBe(1);

  await page.evaluate(() => {
    const round = window.__train.round!;
    round.patch((s) => ({ ...s, time: s.train.departAt - 0.1 }));
    Object.assign(window.__dev.balance, { maxFrameMs: 900 });
  });
  await expect(page.locator('#log')).toContainText('"cause"', { timeout: 45_000 });
  const report = JSON.parse((await page.locator('#log').textContent())!) as Record<string, unknown>;
  expect(report).toMatchObject({ level: 1, won: false, stars: 0, passengers: 0, cause: 'gap' });
  expect(report.timeMs).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('destroy() убирает за собой всё, и игру можно поставить снова', async ({ page }) => {
  await keepAccounts(page);
  await seedProgress(page);
  const errors = watchErrors(page);
  await page.goto('/dev/embed.html?samples=2&seed=4');
  const slotIsEmpty = (): Promise<boolean> =>
    page.locator('#slot').evaluate((n) => n.childElementCount === 0);
  const left = (): Promise<unknown> =>
    page.evaluate(() => ({
      listeners: window.listeners(),
      // канва 1×1 — разовая проверка WebGL при загрузке Phaser, она не растёт
      gl: window.gl.filter((c) => !c.isContextLost() && c.drawingBufferWidth > 1).length,
      audio: window.audio.filter((a) => a.state !== 'closed').length,
      intervals: window.intervals.size,
    }));
  const nothing = { listeners: [], gl: 0, audio: 0, intervals: 0 };

  await menu(page);
  await startRound(page);
  await aim(page);
  await answer(page, true);
  // учёт и правда видит игру
  expect(await left()).toMatchObject({ gl: 2, audio: 1 });
  expect((await page.evaluate(() => window.listeners())).length).toBeGreaterThan(4);
  await page.click('#destroy');
  await page.waitForTimeout(600);
  expect(await slotIsEmpty()).toBe(true);
  expect(await left()).toEqual(nothing);

  await page.click('#mount');
  await menu(page);
  await page.click('.menu .btn--big');
  await page.waitForSelector('.intro');
  await page.click('.intro');
  await roundIsOn(page);
  expect(await aim(page)).toBe(true);

  // поставить заново поверх старой и убрать, пока новая ещё грузится, — тоже без следов
  await page.click('#mount');
  await page.waitForTimeout(350);
  await page.click('#destroy');
  await page.waitForTimeout(1500);
  expect(await slotIsEmpty()).toBe(true);
  expect(await left()).toEqual(nothing);
  expect(errors).toEqual([]);
});
