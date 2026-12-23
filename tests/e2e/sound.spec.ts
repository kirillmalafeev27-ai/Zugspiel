import { expect, test, type Page } from '@playwright/test';
import { aim, answer, openGame, snapshot, startRound } from './helpers';

declare global {
  interface Window {
    /** созданные игрой AudioContext */
    contexts: AudioContext[];
    /** что сыграл микшер, без шума комнаты */
    played: string[];
  }
}

const countContexts = (page: Page): Promise<unknown> =>
  page.addInitScript(() => {
    const Real = window.AudioContext;
    window.contexts = [];
    window.AudioContext = class extends Real {
      constructor(o?: AudioContextOptions) {
        super(o);
        window.contexts.push(this);
      }
    };
  });

/** Запоминать имена звуков; как они звучат, проверяет tests/sound.test.ts */
const listen = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const { mixer } = window.__train.sound;
    const play = mixer.play.bind(mixer);
    window.played = [];
    mixer.play = (name, o) => {
      if (o?.bus !== 'ambient') window.played.push(name);
      return play(name, o);
    };
  });
const heard = (page: Page): Promise<string[]> => page.evaluate(() => window.played);

test('до первого жеста тихо, потом у каждого события свой звук', async ({ page }) => {
  await countContexts(page);
  const errors = await openGame(page, { level: 2, seed: 4 });
  expect(await page.evaluate(() => window.contexts.length)).toBe(0);
  await startRound(page);
  expect(await page.evaluate(() => window.contexts.map((c) => c.state))).toEqual(['running']);

  await listen(page);
  await aim(page);
  expect(await heard(page)).toContain('pick');
  await answer(page, true);
  await expect.poll(() => heard(page)).toContain('lay');
  expect(await heard(page)).toContain('right');
  await answer(page, false);
  expect(await heard(page)).toContain('wrong');

  // паровозу нужен хотя бы один рельс, чтобы было чем стучать
  const hasTrack = (): Promise<boolean> =>
    page.evaluate(() => {
      const { state, level } = window.__train.round!;
      return !!state.pieces[level.start];
    });
  while (!(await hasTrack())) {
    await aim(page);
    await answer(page, true);
  }

  // отсчёт, свисток, перестук, звонок переезда и крушение; звонок звучит, только пока огонь красный
  await page.evaluate(() => {
    const { round, sound } = window.__train;
    round!.patch((s) => ({ ...s, time: s.train.departAt - 3.4 }));
    Object.assign(window.__dev.balance, { maxFrameMs: 500 });
    const { mixer } = sound;
    const play = mixer.play.bind(mixer);
    mixer.play = (name, o) => {
      if (name === 'crossing' && round!.state.signal !== 'red') window.played.push('звонок не вовремя');
      return play(name, o);
    };
  });
  await expect(page.locator('.results')).toBeVisible({ timeout: 45_000 });
  const all = await heard(page);
  for (const name of ['tick', 'whistle', 'chug:0', 'joint', 'crossing', 'crack', 'boom', 'steam'])
    expect(all, name).toContain(name);
  expect(all).not.toContain('звонок не вовремя');
  expect(errors).toEqual([]);
});

for (const [name, block] of [
  [
    'звука в браузере нет совсем',
    () => {
      Object.assign(window, { AudioContext: undefined, webkitAudioContext: undefined });
    },
  ],
  [
    'браузер не даёт включить звук',
    () => {
      const Real = window.AudioContext;
      window.AudioContext = class extends Real {
        override get state(): AudioContextState {
          return 'suspended';
        }
        override resume(): Promise<void> {
          return Promise.reject(new DOMException('blocked', 'NotAllowedError'));
        }
      };
    },
  ],
] as const)
  test(`${name}: игра идёт молча и без ошибок`, async ({ page }) => {
    await page.addInitScript(block);
    const errors = await openGame(page);
    await startRound(page);
    await aim(page);
    await answer(page, true);
    await expect.poll(async () => (await snapshot(page)).laid).toBe(1);
    expect(await page.evaluate(() => window.__train.sound.mixer.live)).toBe(false);
    expect(errors).toEqual([]);
  });
