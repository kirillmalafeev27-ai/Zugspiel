import { expect, test } from '@playwright/test';
import bank from '../../src/shared/questions/bank.de.json' with { type: 'json' };
import type { Question } from '../../src/shared/questions/types';
import { openGame, showQuestion, spills, startRound } from './helpers';

const LONG = 'Donaudampfschifffahrtsgesellschaftskapitän';
const make = (id: string, prompt: string, options: string[]): Question => ({
  id,
  prompt,
  promptLang: 'de',
  options,
  optionsLang: 'de',
  correctIndex: 0,
});
/** вопросы, на которых вёрстка обычно ломается */
const hard = [
  make('two', 'die Lokomotive', ['паровоз', 'вокзал']),
  make('three', '___ Tisch', ['der', 'die', 'das']),
  make('four', 'du ___ (fahren)', ['fährst', 'fahrst', 'fährt', 'fahren']),
  make('long-prompt', `der ___ (${LONG})`, ['der', 'die', 'das']),
  make('long-options', 'капитан', [
    `der ${LONG}`,
    'die Geschwindigkeitsbegrenzung',
    'das Bundesverfassungsgericht',
    'die Straßenbahnhaltestelle',
  ]),
  make('long-both', `Wie heißt der ${LONG}, der gestern mit dem Zug nach Hause ___ (fahren) ist?`, [
    'gefahren',
    'die Geschwindigkeitsbegrenzung',
  ]),
];

for (const [w, h] of [
  [360, 640],
  [390, 844],
  [844, 390],
  [1280, 720],
] as const)
  test(`любой вопрос помещается на доски, ${w}×${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await openGame(page);
    await startRound(page);
    const bad: string[] = [];
    for (const q of [...hard, ...(bank as Question[])]) {
      await showQuestion(page, q);
      bad.push(...(await spills(page)));
    }
    expect(bad).toEqual([]);

    // язык размечен, длинное слово переносится, капса нет
    await showQuestion(page, hard[4]!);
    const bar = page.locator('.bar__text').first();
    await expect(bar).toHaveAttribute('lang', 'de');
    expect(await bar.evaluate((n) => getComputedStyle(n).textTransform)).toBe('none');
    await expect(page.getByRole('button', { name: `Вариант 1: der ${LONG}` })).toBeVisible();
    await page.screenshot({ path: `tests/e2e/.shots/long-${w}x${h}.png` });
    expect(errors).toEqual([]);
  });
