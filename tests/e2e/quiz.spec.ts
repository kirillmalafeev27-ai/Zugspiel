import { expect, test, type Page } from '@playwright/test';
import type { QuizConfig } from '../../src/shared/questions/topics';
import {
  answer,
  aim,
  fakeServer,
  misdressed,
  openGame,
  outside,
  pulses,
  roundIsOn,
  showQuestion,
  snapshot,
  spills,
  watchSign,
} from './helpers';
import { FORMATS, HARD, LISTENING, SHORT } from './tasks';

const B1: QuizConfig = {
  level: 'B1',
  lexicalTopic: null,
  grammarTopics: ['Dativ', 'Perfekt'],
  wortstellung: false,
  listening: false,
};
const kinds = (page: Page): Promise<string> =>
  page.evaluate(() => (window.__train.panel.current?.instruction ? 'task' : 'bank'));

/** «Играть» и пролёт камеры — без ожидания первого вопроса */
async function fly(page: Page): Promise<void> {
  await page.click('.menu .btn--big');
  await page.waitForSelector('.intro');
  await expect.poll(() => misdressed(page, '.question')).toEqual([]);
  await page.click('.intro');
}

/** Полсекунды тона: «запись» фразы */
function tone(): Buffer {
  const rate = 8000;
  const n = rate / 2;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 3) * 6000), 44 + i * 2);
  return b;
}

test('первое «Играть» предлагает темы: они едут вагонами и доезжают до вопросов', async ({ page }) => {
  const server = await fakeServer(page, { ready: true });
  const errors = await openGame(page, { served: true });
  await expect(page.locator('.ticket')).toContainText('Встроенный набор');

  await page.click('.menu .btn--big');
  const screen = page.getByRole('dialog', { name: 'Вопросы' });
  await expect(screen).toBeVisible();
  const go = page.getByRole('button', { name: 'Поехали!' });
  await expect(go).toBeDisabled();
  await expect(page.locator('.rake__spare')).toBeVisible();

  await page.getByRole('radio', { name: /^B1/ }).click();
  await page.getByRole('button', { name: 'Perfekt', exact: true }).click();
  await page.getByRole('button', { name: 'Падежи, артикли, местоимения' }).click();
  await page.getByRole('button', { name: 'Dativ', exact: true }).click();
  await expect(page.locator('.wagon__label')).toHaveText(['Perfekt', 'Dativ']);
  await expect(page.locator('.rake__spare')).toBeHidden();
  // порядок слов открылся вместе с грамматикой, аудирование — само по себе
  await page.getByRole('radiogroup', { name: 'Порядок слов' }).getByRole('radio', { name: 'Да' }).click();
  await page.getByRole('radiogroup', { name: 'Аудирование' }).getByRole('radio', { name: 'Да' }).click();
  await expect(page.locator('.wagon')).toHaveCount(4);
  // тап по вагону отцепляет тему
  await page.getByRole('button', { name: 'Убрать: Аудирование' }).click();
  await expect(page.locator('.wagon')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Perfekt', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await go.click();
  await page.waitForSelector('.intro');
  await page.click('.intro');
  await roundIsOn(page);
  expect(await kinds(page)).toBe('task');
  await expect(page.locator('.question__how')).toHaveText('Выбери правильный вариант.');
  await expect(page.locator('.question__prompt .gap')).toBeVisible();
  expect(server.asked.map((b) => [b.level, b.grammarTopic, b.isWortstellung])).toEqual([
    ['B1', 'Perfekt', false],
    ['B1', 'Dativ', false],
    ['B1', 'Perfekt', true],
  ]);
  // ответ встаёт в пропуск, и кусок ложится, как всегда
  await aim(page);
  const shown = await watchSign(page);
  await answer(page, true);
  await expect.poll(shown).toContainEqual(expect.objectContaining({ filled: ['fährt'] }));
  await expect.poll(async () => (await snapshot(page)).laid).toBe(1);

  // выбор запомнился: в меню — билет с темами
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'В меню' }).click();
  await expect(page.locator('.ticket')).toContainText('B1 · Perfekt, Dativ', { timeout: 30_000 });
  await page.reload();
  await expect(page.locator('.ticket')).toContainText('B1 · Perfekt, Dativ', { timeout: 60_000 });
  expect(errors).toEqual([]);
});

test('с клавиатуры и без лишнего движения: темы выбраны, состав стоит, фокус не теряется', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const server = await fakeServer(page, { ready: true, hold: true });
  const errors = await openGame(page, { served: true });
  await page.keyboard.press('Tab');
  await page.locator('.ticket').focus();
  await page.keyboard.press('Enter');
  // «Готово» ещё недоступна, поэтому фокус получает сам экран: его название прочтут вслух
  await expect(page.getByRole('dialog', { name: 'Вопросы' })).toBeFocused();
  await page.getByRole('button', { name: 'Падежи, артикли, местоимения' }).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Artikel', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.wagon__label')).toHaveText(['Artikel']);
  expect(await pulses(page)).toBe(0);
  await page.getByRole('button', { name: 'Готово' }).focus();
  await page.keyboard.press('Enter');

  const play = page.getByRole('button', { name: 'Играть' });
  await expect(play).toBeFocused();
  await page.keyboard.press('Enter');
  await page.waitForSelector('.intro');
  await page.keyboard.press('Enter');
  await expect(page.locator('.brew .wagon__label')).toHaveText(['Artikel']);
  expect(await pulses(page)).toBe(0);
  await expect(page.locator('.brew')).toBeFocused();
  // дождаться заданий можно и не сидя здесь: Esc возвращает в меню
  await page.keyboard.press('Escape');
  await expect(play).toBeFocused({ timeout: 30_000 });
  server.release();
  expect(errors).toEqual([]);
});

test('ключа на сервере нет: играем сразу, а экран тем честно об этом говорит', async ({ page }) => {
  await fakeServer(page, { ready: false });
  const errors = await openGame(page, { served: true });
  await page.click('.ticket');
  await expect(page.locator('.topics__note')).toContainText('не задан ключ');
  await page.keyboard.press('Escape');
  await expect(page.locator('.topics__card')).toBeHidden();
  await fly(page);
  await roundIsOn(page);
  expect(await kinds(page)).toBe('bank');
  expect(errors).toEqual([]);
});

test('простой хостинг без API: билета в меню нет, игра идёт на встроенных вопросах', async ({ page }) => {
  await fakeServer(page, { missing: true });
  const errors = await openGame(page, { served: true, quiz: B1 });
  await expect(page.locator('.ticket')).toHaveCount(0);
  await fly(page);
  await roundIsOn(page);
  expect(await kinds(page)).toBe('bank');
  // о ненайденном адресе браузер пишет сам
  expect(errors.filter((e) => !/status of 404/.test(e))).toEqual([]);
});

test('пока задания сочиняются, время стоит; надоело ждать — есть встроенные', async ({ page }) => {
  const server = await fakeServer(page, { ready: true, hold: true });
  const errors = await openGame(page, { served: true, quiz: B1 });
  await fly(page);
  await expect(page.locator('.brew__title')).toHaveText('Готовлю вопросы…');
  await expect(page.locator('.brew .wagon__label')).toHaveText(['Dativ', 'Perfekt']);
  const still = (): Promise<[string, number]> =>
    page.evaluate(() => [window.__train.mode, window.__train.round!.state.time]);
  expect(await still()).toEqual(['intro', 0]);
  await page.waitForTimeout(700);
  expect(await still()).toEqual(['intro', 0]);
  await page.getByRole('button', { name: 'Встроенные вопросы' }).click();
  await roundIsOn(page);
  expect(await kinds(page)).toBe('bank');
  // задания подоспели посреди раунда — он всё равно доиграет на одном виде вопросов
  server.release();
  await aim(page);
  await answer(page, true);
  await expect.poll(async () => (await snapshot(page)).laid).toBe(1);
  await page.waitForFunction(() => window.__train.panel.current && !window.__train.panel.isAnswered);
  expect(await kinds(page)).toBe('bank');
  expect(errors).toEqual([]);
});

test('задания пришли — ожидание само кончается, и раунд пошёл', async ({ page }) => {
  const server = await fakeServer(page, { ready: true, hold: true });
  const errors = await openGame(page, { served: true, quiz: B1 });
  await fly(page);
  await expect(page.locator('.brew')).toBeVisible();
  server.release();
  await roundIsOn(page);
  await expect(page.locator('.brew')).toHaveCount(0);
  expect(await kinds(page)).toBe('task');
  // единица времени — по меркам заданий, а не слов
  expect(await page.evaluate(() => window.__train.round!.state.unitSec)).toBeGreaterThan(12);
  expect(errors).toEqual([]);
});

test('аудирование: фраза звучит, а текстом видна только после ответа', async ({ page }) => {
  await fakeServer(page, { ready: true, voice: tone() });
  const quiz = { ...B1, grammarTopics: [], listening: true };
  const errors = await openGame(page, { served: true, quiz });
  await page.evaluate(() => {
    const { mixer } = window.__train.sound;
    const say = mixer.say.bind(mixer);
    const heard = ((window as unknown as { heard: number[] }).heard = [] as number[]);
    mixer.say = (buffer, end) => (heard.push(buffer.duration), say(buffer, end));
  });
  const heard = (): Promise<number> =>
    page.evaluate(() => (window as unknown as { heard: number[] }).heard.length);
  await fly(page);
  await roundIsOn(page);
  await expect.poll(heard).toBe(1);
  await expect(page.locator('.question__prompt')).toBeHidden();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Слушать' }).click();
  await expect.poll(heard).toBe(2);
  await page.keyboard.press('l');
  await expect.poll(heard).toBe(3);
  await aim(page);
  const shown = await watchSign(page);
  await answer(page, true);
  const phrase = /^Der Zug Nummer \d+ fährt heute später ab\.$/;
  await expect.poll(shown).toContainEqual({ text: expect.stringMatching(phrase), filled: [] });
  expect(errors).toEqual([]);
});

test('без звука аудирование становится чтением', async ({ page }) => {
  await fakeServer(page, { ready: true });
  const quiz = { ...B1, grammarTopics: [], listening: true };
  const errors = await openGame(page, { served: true, quiz, settings: { muted: true } });
  await fly(page);
  await roundIsOn(page);
  await expect(page.locator('.question__prompt')).toHaveText(/^Der Zug Nummer \d+/);
  await expect(page.locator('.question__how')).toHaveText('Прочитай предложение и выбери точный перевод.');
  await expect(page.getByRole('button', { name: 'Слушать' })).toBeHidden();
  expect(errors).toEqual([]);
});

test('страница в Claude: задания сочиняет он сам, и только когда попросили', async ({ page }) => {
  const calls: string[] = [];
  await page.exposeFunction('sampled', (prompt: string) => {
    calls.push(prompt);
    // второй взгляд: решить те же задания без ключа, варианты в них стоят в другом порядке
    if (prompt.startsWith('Du prüfst'))
      return [...prompt.matchAll(/^([A-D])\) .* früh aufzustehen\.$/gm)]
        .map(([, letter], i) => `${i + 1}: ${letter}`)
        .join('\n');
    const tasks = Array.from({ length: 10 }, (_, i) => {
      const day = i + 1;
      return `${day}. Format: satzvarianten
Anweisung: Выбери грамматически правильный вариант.
Aufgabe: Situation ${day}: Sein Zug fährt um sechs. (vorhaben – früh aufstehen)
A) Er hat vor, am ${day}. Mai früh aufzustehen.
B) Er hat vor, am ${day}. Mai früh zu aufstehen.
C) Er hat vor, am ${day}. Mai früh aufstehen zu.
D) Er hat vor, am ${day}. Mai früh aufstehen.`;
    });
    const keys = tasks.map((_, i) => `${i + 1}: A = Er hat vor, am ${i + 1}. Mai früh aufzustehen.`);
    return `AUFGABEN\n${tasks.join('\n\n')}\n\nLÖSUNGEN\n${keys.join('\n')}`;
  });
  await page.addInitScript(() => {
    const w = window as unknown as { claude: unknown; sampled: (p: string) => Promise<string> };
    w.claude = {
      use: (name: string) =>
        Promise.resolve(
          name === 'sample' ? async (p: string) => ({ text: await w.sampled(p), truncated: false }) : null,
        ),
    };
  });
  const errors = await openGame(page, { quiz: { ...B1, grammarTopics: ['Infinitiv mit zu'] } });
  await expect(page.locator('.ticket')).toContainText('Infinitiv mit zu');
  await page.waitForTimeout(500);
  expect(calls).toHaveLength(0);
  await page.click('.ticket');
  await expect(page.locator('.topics__note')).toContainText('Задания сочинит Claude');
  await page.keyboard.press('Escape');
  await fly(page);
  await roundIsOn(page);
  expect(calls[0]).toContain('Infinitiv mit zu');
  // до игры доходят только задания, которые Claude решил заново: все одним запросом и без ключа
  expect(calls[1]).toMatch(/^Du prüfst/);
  expect(calls[1]!.match(/Sein Zug fährt um sechs/g)).toHaveLength(10);
  expect(calls[1]).not.toContain('LÖSUNGEN');
  await expect(page.locator('.question__prompt')).toContainText('Sein Zug fährt um sechs');
  expect(errors).toEqual([]);
});

const SIZES = [
  [360, 640],
  [390, 844],
  [844, 390],
  [1280, 800],
] as const;

for (const [w, h] of [...SIZES, [667, 375] as const])
  test(`меню с билетом и экран тем помещаются, доски — по мерке, ${w}×${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await fakeServer(page, { ready: true });
    const errors = await openGame(page, { served: true });
    await page.waitForTimeout(900);
    expect(await outside(page, '.menu')).toEqual([]);
    await page.click('.menu .btn--big');
    await page.waitForFunction(() => {
      const root = document.querySelector<HTMLElement>('.topics');
      return root && root.style.visibility !== 'hidden';
    });
    /** Что вылезло из карточки */
    const misfits = (): Promise<string[]> =>
      page.evaluate(() => {
        const out: string[] = [];
        const card = document.querySelector<HTMLElement>('.topics__card')!;
        const { left, right, top, bottom } = card.getBoundingClientRect();
        if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight)
          out.push('карточка за экраном');
        // листать можно комод и состав, остальное видно целиком
        for (const n of card.querySelectorAll<HTMLElement>(
          '.topics__head, .diorama, .topics__level, .topics__foot, .topics__foot .btn, .topics__note',
        )) {
          const r = n.getBoundingClientRect();
          if (r.width === 0) continue;
          if (r.left < left + 8 || r.right > right - 8 || r.top < top + 8 || r.bottom > bottom - 8)
            out.push(`${n.className}: вылез за карточку`);
        }
        // у досок есть тени, поэтому слова на кнопке меряются сами по себе
        for (const n of card.querySelectorAll<HTMLElement>('.topics__foot .btn > :not(.skin)')) {
          const r = n.getBoundingClientRect();
          const b = n.parentElement!.getBoundingClientRect();
          if (r.width === 0) continue;
          if (r.left < b.left + 5 || r.right > b.right - 5)
            out.push(`«${n.textContent}» не помещается на кнопку`);
        }
        return out;
      });
    const wrong = async (): Promise<string[]> => [
      ...(await misfits()),
      ...(await misdressed(page, '.topics__card')),
    ];
    await expect.poll(wrong, { timeout: 8000 }).toEqual([]);
    // подпись появилась при открытом экране — доски перепеклись
    await page.evaluate(() => {
      const note = document.querySelector<HTMLElement>('.topics__note')!;
      note.textContent = 'Подпись, которая пришла позже и заняла две строки: доскам пора сменить размер.';
      note.hidden = false;
    });
    await expect.poll(wrong, { timeout: 8000 }).toEqual([]);
    expect(errors).toEqual([]);
  });

for (const [w, h] of SIZES)
  test(`все форматы заданий помещаются на доски, ${w}×${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await fakeServer(page, { ready: true });
    const errors = await openGame(page, { served: true, quiz: B1 });
    await fly(page);
    await roundIsOn(page);
    const bad: string[] = [];
    for (const q of [...FORMATS, ...HARD, LISTENING, SHORT]) {
      await showQuestion(page, q);
      bad.push(...(await spills(page, 11)));
      // листать материал приходится только в самом трудном случае на самом тесном экране
      const long = await page.locator('.question__sheet.is-long').count();
      if (long && !(q.id === 'verbindung-c1' && w === 360)) bad.push(`${q.id}: не поместилось задание`);
      const bar = await page.evaluate(
        () => document.querySelector('.bar:not([hidden])')!.getBoundingClientRect().height,
      );
      if (bar < 33.5) bad.push(`${q.id}: брусок ${bar}`);
    }
    // последним показан вариант из трёх коротких слов: место на вторую строку есть, мельчить незачем
    const letters = await page.evaluate(() => {
      const size = (n: Element): number => parseFloat(getComputedStyle(n).fontSize);
      return Math.min(...[...document.querySelectorAll('.bar:not([hidden]) .bar__text')].map(size));
    });
    if (letters < 17) bad.push(`${SHORT.id}: буквы ${letters}`);
    expect(bad).toEqual([]);
    await showQuestion(
      page,
      FORMATS.find((q) => q.format === 'dialog')!,
    );
    await expect.poll(() => misdressed(page, '.question')).toEqual([]);
    await page.screenshot({ path: `tests/e2e/.shots/task-${w}x${h}.png` });
    expect(errors).toEqual([]);
  });
