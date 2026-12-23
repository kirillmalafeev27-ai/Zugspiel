import { expect, type Page } from '@playwright/test';
import type { DevTools } from '../../src/app/debug';
import type { Question } from '../../src/shared/questions/types';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Window extends DevTools {}
}

export const ALL_LESSONS = ['start', 'spare', 'yellow', 'platform', 'crate'];

export interface OpenOptions {
  level?: number;
  seed?: number;
  /** с чистого листа: ни звёзд, ни пройденных подсказок */
  fresh?: boolean;
  settings?: Record<string, unknown>;
}

/** Ошибки страницы собираются с самого начала: в консоли должно быть пусто */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e.stack ?? e)));
  page.on('console', (m) => {
    // драйвер без видеокарты жалуется на чтение кадра — к игре это не относится
    const noise = /GPU stall|swiftshader|GL Driver Message/i.test(m.text());
    if (m.type() === 'error' || (m.type() === 'warning' && !noise)) errors.push(m.text());
  });
  return errors;
}

/** Открыть игру и дождаться меню */
export async function openGame(page: Page, o: OpenOptions = {}): Promise<string[]> {
  const errors = watchErrors(page);
  await page.addInitScript(
    ([fresh, lessons, settings]) => {
      if (localStorage.getItem('test:seeded')) return;
      localStorage.setItem('test:seeded', '1');
      if (!fresh)
        localStorage.setItem(
          'train:progress',
          JSON.stringify({ levels: { 1: { stars: 1, bestMs: null } }, streak: 0, bestStreak: 0, lessons }),
        );
      if (settings) localStorage.setItem('train:settings', JSON.stringify(settings));
    },
    [o.fresh ?? false, ALL_LESSONS, o.settings ?? null] as const,
  );
  await page.goto(`/?samples=2&seed=${o.seed ?? 3}&level=${o.level ?? 1}`);
  await page.waitForSelector('.menu .btn--big', { timeout: 60_000 });
  await expect(page.locator('.loading')).toHaveCount(0);
  return errors;
}

/** Нажать «Играть», пропустить пролёт камеры и дождаться первого вопроса */
export async function startRound(page: Page): Promise<void> {
  await page.click('.menu .btn--big');
  await page.waitForSelector('.intro');
  await expect(page.locator('.question__prompt')).toHaveText('Приготовься…');
  await page.click('.intro');
  await roundIsOn(page);
}

export const roundIsOn = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => {
    const app = window.__train;
    return app.mode === 'play' && app.panel.current && !app.stage?.scene.flying;
  });

export interface Snapshot {
  mode: string;
  time: number;
  paused: boolean;
  intent: unknown;
  ready: boolean;
  laid: number;
  crated: number;
  correct: number;
  wrong: number;
  pieces: string;
  question: string | null;
}

export const snapshot = (page: Page): Promise<Snapshot> =>
  page.evaluate(() => {
    const { round, mode, panel } = window.__train;
    const s = round!.state;
    const { laid, crated, correct, wrong } = s.stats;
    return {
      mode,
      time: s.time,
      paused: s.paused,
      intent: s.intent,
      ready: s.ready,
      laid,
      crated,
      correct,
      wrong,
      pieces: JSON.stringify(s.pieces),
      question: panel.current?.id ?? null,
    };
  });

/** Клик по середине клетки поля — как пальцем */
export async function tapCell(page: Page, cell: number): Promise<void> {
  const p = await page.evaluate((c) => {
    const r = window.__train.stage!.scene.cellRect(c);
    const o = window.__train.root.getBoundingClientRect();
    return { x: o.x + r.x + r.w / 2, y: o.y + r.y + r.h / 2 };
  }, cell);
  await page.mouse.click(p.x, p.y);
}

/** Дождаться живого вопроса и нажать верный или неверный брусок */
export async function answer(page: Page, right: boolean): Promise<void> {
  await page.waitForFunction(() => {
    const { panel, round } = window.__train;
    return panel.current && !panel.isAnswered && !round?.state.ready;
  });
  // свежий вопрос 120 мс защищён от двойного тапа
  await page.waitForTimeout(160);
  const i = await page.evaluate((ok) => {
    const q = window.__train.panel.current!;
    return ok ? q.correctIndex : (q.correctIndex + 1) % q.options.length;
  }, right);
  await page.locator('.bar').nth(i).click();
}

/** Ход внимательного игрока: выбрать клетку и положение кликами. false — ходить больше некуда */
export async function aim(page: Page): Promise<boolean> {
  const move = await page.evaluate(() => window.__dev.botMove(window.__train.round!.state, 'careful'));
  if (!move) return false;
  if (move.kind === 'crate') {
    await page.click('.crate');
    return true;
  }
  for (let i = 0; i < 5; i++) {
    await tapCell(page, move.cell);
    const rot = await page.evaluate((cell) => {
      const intent = window.__train.round!.state.intent;
      return intent?.kind === 'lay' && intent.cell === cell ? intent.order[intent.index]! : null;
    }, move.cell);
    if (rot === move.rot) return true;
  }
  throw new Error(`Клетка ${move.cell} не выбирается тапом`);
}

/** Показать свой вопрос вместо очередного */
export const showQuestion = (page: Page, q: Question): Promise<void> =>
  page.evaluate((x) => window.__train.panel.show(x), q);
