import { expect, type Page } from '@playwright/test';
import type { DevTools } from '../../src/app/debug';
import type { QuizConfig } from '../../src/shared/questions/topics';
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
  /** что выбрано в «Вопросах»; по умолчанию игрок ещё ничего не решал */
  quiz?: QuizConfig;
  /** сервер вопросов тест уже поставил сам */
  served?: boolean;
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

/** Блок заданий, как его отдаёт сервер: темы и номера видны в тексте */
let made = 0;
const block = (body: { grammarTopic?: string | null }, audio: boolean): unknown[] =>
  Array.from({ length: 10 }, () => {
    const n = ++made;
    return audio
      ? {
          text: 'Прослушай немецкое предложение и выбери точный русский перевод.',
          display: 'Немецкая фраза звучит вслух.',
          audioText: `Der Zug Nummer ${n} fährt heute später ab.`,
          options: ['позже', 'раньше', 'завтра', 'вчера'].map((w) => `Поезд ${n} сегодня отправится ${w}.`),
          correct: 0,
        }
      : {
          format: 'luecke',
          text: 'Выбери правильный вариант.',
          display: `${body.grammarTopic} ${n}: Der Zug ___ um acht Uhr ab.`,
          options: ['fährt', 'fahrt', 'fahren', 'gefahren'],
          correct: 0,
        };
  });

export interface FakeServer {
  /** что просили у генератора */
  asked: Record<string, unknown>[];
  /** отпустить задержанные ответы */
  release: () => void;
}
/**
 * Сервер вопросов понарошку: настоящий зависел бы от ключа в окружении. `ready` — есть ли ключ,
 * `hold` — задания «сочиняются», пока их не отпустят, `voice` — запись фразы для аудирования.
 */
export async function fakeServer(
  page: Page,
  o: { ready?: boolean; hold?: boolean; voice?: Buffer; missing?: boolean } = {},
): Promise<FakeServer> {
  const asked: Record<string, unknown>[] = [];
  let release: () => void = () => undefined;
  const gate = o.hold ? new Promise<void>((r) => (release = r)) : Promise.resolve();
  await page.route('**/api/**', async (route) => {
    const url = route.request().url();
    if (o.missing) return route.fulfill({ status: 404, body: '' });
    if (url.endsWith('/status'))
      return route.fulfill({ json: { ok: true, generationConfigured: o.ready ?? false } });
    if (url.endsWith('/tts'))
      return o.voice
        ? route.fulfill({ contentType: 'audio/wav', body: o.voice })
        : route.fulfill({ status: 503, json: { error: 'нет ключа' } });
    const body = route.request().postDataJSON() as { grammarTopic?: string | null };
    asked.push(body);
    await gate;
    // страница могла уже закрыться
    await route
      .fulfill(
        o.ready
          ? { json: { questions: block(body, url.includes('audio')) } }
          : { status: 503, json: { error: 'нет ключа' } },
      )
      .catch(() => undefined);
  });
  return { asked, release: () => release() };
}

/** Открыть игру и дождаться меню. Без `fakeServer` генерации «нет»: вопросы — встроенные */
export async function openGame(page: Page, o: OpenOptions = {}): Promise<string[]> {
  const errors = watchErrors(page);
  if (!o.served) await fakeServer(page);
  await page.addInitScript(
    ([fresh, lessons, settings, quiz]) => {
      if (localStorage.getItem('test:seeded')) return;
      localStorage.setItem('test:seeded', '1');
      if (!fresh)
        localStorage.setItem(
          'train:progress',
          JSON.stringify({ levels: { 1: { stars: 1, bestMs: null } }, streak: 0, bestStreak: 0, lessons }),
        );
      if (settings) localStorage.setItem('train:settings', JSON.stringify(settings));
      if (quiz) localStorage.setItem('train:quiz', JSON.stringify({ chosen: true, config: quiz }));
    },
    [o.fresh ?? false, ALL_LESSONS, o.settings ?? null, o.quiz ?? null] as const,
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
  await expect.poll(() => misdressed(page, '.question')).toEqual([]);
  await page.click('.intro');
  await roundIsOn(page);
}

/** Элементы внутри `root`, на которых доска испечена не под их нынешний размер */
export const misdressed = (page: Page, root: string): Promise<string[]> =>
  page.evaluate((selector) => {
    const box = document.querySelector<HTMLElement>(selector)!;
    const boards = [box, ...box.querySelectorAll<HTMLElement>('[data-skin]')].filter((n) => n.dataset.skin);
    return boards.flatMap((n) => {
      const [w, h, skin] = [n.offsetWidth, n.offsetHeight, n.dataset.skin!];
      const worn = n.dataset[`worn${skin.replace(/[^a-z]/g, '')}`] ?? '';
      return w < 4 || worn.startsWith(`${skin}:${w}x${h}@`)
        ? []
        : [`${n.className}: доска ${worn}, а нужно ${w}x${h}`];
    });
  }, root);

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

/**
 * Всё, что успела показать доска задания, по порядку. Верный ответ виден 150 мс, дальше уже новый
 * вопрос: опросом страницы его не застать. Вернёт функцию, которая читает накопленное.
 */
export async function watchSign(page: Page): Promise<() => Promise<{ text: string; filled: string[] }[]>> {
  await page.evaluate(() => {
    const prompt = document.querySelector<HTMLElement>('.question__prompt')!;
    const seen = ((window as unknown as { seen: unknown[] }).seen = [] as unknown[]);
    new MutationObserver(() => {
      const filled = [...prompt.querySelectorAll('.gap--filled')].map((g) => g.textContent);
      if (!prompt.hidden && prompt.textContent) seen.push({ text: prompt.textContent, filled });
    }).observe(prompt, { attributes: true, childList: true, characterData: true, subtree: true });
  });
  return () => page.evaluate(() => (window as unknown as { seen: never[] }).seen);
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

/** Что вылезло за свою доску: текст меряется настоящими строками, а не рамкой элемента */
export const spills = (page: Page, least = 12): Promise<string[]> =>
  page.evaluate((min) => {
    const out: string[] = [];
    const { current } = window.__train.panel;
    const check = (text: Element, box: Element, name: string): void => {
      const range = document.createRange();
      range.selectNodeContents(text);
      const b = box.getBoundingClientRect();
      for (const r of range.getClientRects())
        if (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 2 || r.bottom > b.bottom + 2)
          out.push(
            `${name}: «${text.textContent}» ${Math.round(r.width)}×${Math.round(r.height)} в ${Math.round(b.width)}×${Math.round(b.height)}`,
          );
      const size = parseFloat(getComputedStyle(text).fontSize);
      if (size < min) out.push(`${name}: «${text.textContent}» мельче ${min} px`);
    };
    // материал, который листается, вылезает по праву
    if (!document.querySelector('.question__sheet.is-long'))
      check(
        document.querySelector('.question__prompt')!,
        document.querySelector('.question__sign')!,
        `${current!.id} задание`,
      );
    const bars = [...document.querySelectorAll('.bar')].filter((b) => !(b as HTMLElement).hidden);
    if (bars.length !== current!.options.length) out.push(`${current!.id}: брусков ${bars.length}`);
    bars.forEach((b, i) => check(b.querySelector('.bar__text')!, b, `${current!.id} вариант ${i + 1}`));
    // варианты — ровня: размер букв не подсказывает ответ
    const sizes = bars.map((b) => parseFloat(getComputedStyle(b.querySelector('.bar__text')!).fontSize));
    if (Math.min(...sizes) < Math.max(...sizes) * 0.72) out.push(`${current!.id}: буквы ${sizes.join(', ')}`);
    return out;
  }, least);

/** Кнопки, которые вылезли за экран */
export const outside = (page: Page, scope: string): Promise<string[]> =>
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

/** Бесконечные анимации интерфейса: пульсация и покачивание */
export const pulses = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations === Infinity)
        .length,
  );
