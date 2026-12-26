import { describe, expect, it, vi } from 'vitest';
import { Paces } from '../src/app/pacing';
import { Quiz } from '../src/app/Quiz';
import { balance } from '../src/config/balance';
import { levelById } from '../src/config/levels';
import { generateLevel } from '../src/core/levelGen';
import { mulberry32 } from '../src/core/rng';
import { Round } from '../src/game/Round';
import { ru } from '../src/i18n/ru';
import { AiQuestionProvider } from '../src/shared/questions/AiQuestionProvider';
import { claudeApi } from '../src/shared/questions/claudeApi';
import { QuizOffline, httpApi, type QuizApi, type QuizRequest } from '../src/shared/questions/quizApi';
import { Speaker } from '../src/shared/questions/speech';
import type { QuizConfig } from '../src/shared/questions/topics';
import { kindOf, type Question, type QuestionProvider } from '../src/shared/questions/types';
import { memoryStorage } from '../src/shared/storage';
import { bricksOf, fillGaps, isLongOptions } from '../src/shared/taskText';

const VOCAB = 'Wortschatz für Sascha und Präpositionen';
const B1: QuizConfig = {
  level: 'B1',
  lexicalTopic: null,
  grammarTopics: ['Dativ'],
  wortstellung: false,
  listening: false,
};
const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));

const bank = (): QuestionProvider => {
  let n = 0;
  return {
    next: () =>
      Promise.resolve<Question>({
        id: `bank-${++n}`,
        prompt: '___ Tisch',
        promptLang: 'de',
        options: ['der', 'die', 'das'],
        optionsLang: 'de',
        correctIndex: 0,
      }),
    report: () => undefined,
  };
};

/** Источник заданий, который отвечает, когда скажут */
function source(o: { eager?: boolean; hold?: boolean } = {}) {
  const asked: QuizRequest[] = [];
  let open: () => void = () => undefined;
  const gate = o.hold ? new Promise<void>((r) => (open = r)) : Promise.resolve();
  let n = 0;
  const api: QuizApi = {
    eager: o.eager ?? true,
    parallel: Infinity,
    patienceMs: 5000,
    status: () => Promise.resolve({ by: 'server', ready: true }),
    async generate(request) {
      asked.push(request);
      await gate;
      return Array.from({ length: request.count }, () => ({
        format: 'luecke',
        text: 'Выбери правильный вариант.',
        display: `${request.grammarTopic} ${++n} ___ .`,
        options: ['ja', 'nein', 'doch', 'gern'],
        correct: 0,
      }));
    },
  };
  return { api, asked, open: () => open() };
}
const quizOf = (api: QuizApi, own = memoryStorage()): Quiz =>
  new Quiz(new AiQuestionProvider({ api, fallback: bank(), rng: mulberry32(3) }), own, memoryStorage());

describe('выбор вопросов', () => {
  it('без источника тем — только встроенный набор', () => {
    const quiz = new Quiz(bank(), memoryStorage(), memoryStorage());
    expect(quiz.topics).toBeNull();
    quiz.choose(B1);
    expect(quiz.config).toBeNull();
    expect(quiz.prepare()).toBe('bank');
  });

  it('выбор переживает перезагрузку, встроенный набор — тоже выбор', () => {
    const own = memoryStorage();
    const quiz = quizOf(source().api, own);
    expect(quiz.chosen).toBe(false);
    quiz.choose(B1);
    expect(quizOf(source().api, own)).toMatchObject({ chosen: true, config: B1 });
    quiz.choose(null);
    expect(quizOf(source().api, own)).toMatchObject({ chosen: true, config: null });
  });

  it('битая запись не мешает: выбирать заново', () => {
    const own = memoryStorage();
    own.set('quiz', '{"chosen":true,"config":{"level":"Z9"}}');
    expect(quizOf(source().api, own).config).toBeNull();
    own.set('quiz', 'мусор');
    expect(quizOf(source().api, own).chosen).toBe(false);
  });

  it('те же темы — готовые задания остаются, другие — заказываются заново', async () => {
    const s = source();
    const quiz = quizOf(s.api);
    quiz.choose(B1);
    await quiz.feed.prime();
    const first = quiz.feed.ready;
    expect(first?.prompt).toMatch(/^Dativ/);
    expect(s.asked).toHaveLength(1);
    quiz.choose({ ...B1 });
    expect(quiz.feed.ready).toBe(first);
    quiz.choose({ ...B1, grammarTopics: ['Passiv'] });
    expect(quiz.feed.ready).toBeNull();
    await quiz.feed.prime();
    expect(quiz.feed.ready?.prompt).toMatch(/^Passiv/);
  });

  it('раунд ждёт заданий; не хочется ждать — идёт на встроенных до самого конца', async () => {
    const s = source({ hold: true });
    const quiz = quizOf(s.api);
    quiz.choose(B1);
    expect(quiz.prepare()).toBe('task');
    await tick(20);
    expect(quiz.feed.ready).toBeNull();
    quiz.skip();
    await quiz.feed.prime();
    expect(quiz.open()).toBe('bank');
    s.open();
    await tick(20);
    for (let i = 0; i < 5; i++) expect(kindOf(await quiz.feed.take())).toBe('bank');
    // следующий раунд — снова на заданиях: они как раз подоспели
    expect(quiz.prepare()).toBe('task');
    await quiz.feed.prime();
    expect(quiz.open()).toBe('task');
  });

  it('источник за счёт игрока молчит, пока темы не выбраны его рукой', async () => {
    const own = memoryStorage();
    own.set('quiz', JSON.stringify({ chosen: true, config: B1 }));
    const s = source({ eager: false });
    const quiz = quizOf(s.api, own);
    await tick(10);
    expect(s.asked).toHaveLength(0);
    quiz.prepare();
    await tick(10);
    expect(s.asked).toHaveLength(1);
  });

  it('пробел между пропуском и точкой убирается', async () => {
    const quiz = quizOf(source().api);
    quiz.choose(B1);
    expect((await quiz.feed.take()).prompt).toMatch(/^Dativ \d+ ___\.$/);
  });

  it('на билете — уровень, две темы и сколько ещё', () => {
    const line = (grammarTopics: string[], listening = false): string => {
      const { text, rest } = ru.quiz.summary({ ...B1, grammarTopics, listening });
      return `${text}|${rest}`;
    };
    expect(line(['Dativ'])).toBe('B1 · Dativ|');
    expect(line(['Dativ', 'Perfekt', 'Passiv'], true)).toBe('B1 · Dativ, Perfekt|и ещё 2');
    expect(line([VOCAB, 'Perfekt', 'Passiv'])).toBe(`B1 · ${VOCAB}|и ещё 2`);
    expect(line([], true)).toBe('B1 · аудирование|');
  });
});

describe('темп по видам вопросов', () => {
  it('у встроенных, наборов слов и каждого уровня — свой учёт', () => {
    const storage = memoryStorage();
    const paces = new Paces(storage);
    expect(paces.bookOf('bank', B1)).toBe('bank');
    expect(paces.bookOf('task', B1)).toBe('B1');
    expect(paces.bookOf('task', { ...B1, grammarTopics: [VOCAB] })).toBe('vocab');
    expect(paces.bookOf('task', { ...B1, grammarTopics: [VOCAB], listening: true })).toBe('B1');
    for (let i = 0; i < 6; i++) paces.add('task', B1, 16_000, true);
    expect(storage.get('series:pace:gen:B1')).toBeTruthy();
    expect(storage.get('series:pace')).toBeNull();
    expect(paces.round('bank', null).tMedSec).toBe(balance.pace.tMedDefaultSec);
  });

  it('заданиям — запас на разброс, незнакомому уровню — темп соседнего', () => {
    const paces = new Paces(memoryStorage());
    const { tMedByLevel, allowance } = balance.paceTask;
    expect(paces.round('task', B1).tMedSec).toBeCloseTo(tMedByLevel.B1 * allowance);
    for (let i = 0; i < 6; i++) paces.add('task', { ...B1, level: 'A1' }, 20_000, true);
    expect(paces.round('task', { ...B1, level: 'A2' }).tMedSec).toBeCloseTo(20 * allowance);
    for (let i = 0; i < 6; i++) paces.add('task', { ...B1, level: 'B2' }, 9000, true);
    expect(paces.round('task', { ...B1, level: 'C1' }).tMedSec).toBeCloseTo(9 * allowance);
  });
});

describe('часы раунда', () => {
  const make = (): Round =>
    new Round(levelById(1), generateLevel(levelById(1), 5), { tMedSec: 5, accuracy: 0.8 });

  it('вопрос ещё в пути — время стоит, а выбирать клетки можно', () => {
    const r = make();
    r.start(0);
    r.advance(100);
    const { time } = r.state;
    expect(time).toBeGreaterThan(0);
    r.held = true;
    for (let t = 200; t < 5000; t += 100) r.advance(t);
    expect(r.state.time).toBe(time);
    r.act({ type: 'SET_INTENT', kind: 'crate' });
    expect(r.state.intent?.kind).toBe('crate');
    r.held = false;
    // пока ждали, часы не «накопили» время
    r.advance(5000);
    expect(r.state.time - time).toBeLessThan(0.05);
  });

  it('мерку времени можно сменить только до старта', () => {
    const r = make();
    const { unitSec } = r.state;
    r.repace({ tMedSec: 12, accuracy: 0.8 });
    expect(r.state.unitSec).toBeGreaterThan(unitSec * 2);
    const now = r.state.unitSec;
    r.start(0);
    r.repace({ tMedSec: 5, accuracy: 0.8 });
    expect(r.state.unitSec).toBe(now);
  });
});

describe('есть ли кому сочинять', () => {
  const answers = (...list: (() => Response | Promise<Response>)[]) => {
    let i = 0;
    const fetchImpl = vi.fn(async () => list[Math.min(i++, list.length - 1)]!());
    return { fetchImpl, api: httpApi({ baseUrl: 'http://game/', fetch: fetchImpl as typeof fetch }) };
  };
  const ok = (configured: boolean) => () => Response.json({ ok: true, generationConfigured: configured });

  it('ответ сервера запоминается', async () => {
    const { api, fetchImpl } = answers(ok(true));
    expect(await api.status()).toEqual({ by: 'server', ready: true });
    await api.status();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(await answers(ok(false)).api.status()).toEqual({ by: 'server', ready: false });
  });

  it('подвела связь — в следующий раз спросим снова', async () => {
    const lost = (): never => {
      throw new TypeError('Failed to fetch');
    };
    const { api } = answers(lost, () => new Response('', { status: 502 }), ok(true));
    expect(await api.status()).toEqual({ by: null, ready: false });
    expect(await api.status()).toEqual({ by: null, ready: false });
    expect(await api.status()).toEqual({ by: 'server', ready: true });
  });

  it('простой хостинг без API: 404 или страница игры вместо ответа — больше не спрашиваем', async () => {
    for (const no of [() => new Response('', { status: 404 }), () => new Response('<!doctype html>')]) {
      const { api, fetchImpl } = answers(no);
      await api.status();
      expect(await api.status()).toEqual({ by: null, ready: false });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });
});

describe('Claude на странице-артефакте', () => {
  const answer = (n: number): string => {
    const tasks: string[] = [];
    const keys: string[] = [];
    for (let i = 1; i <= n; i++) {
      tasks.push(`${i}. Format: satzvarianten
Anweisung: Выбери грамматически правильный вариант.
Aufgabe: Situation ${i}: Sein Zug fährt um sechs. (vorhaben – früh aufstehen)
A) Er hat vor, am ${i}. Mai früh aufzustehen.
B) Er hat vor, am ${i}. Mai früh zu aufstehen.
C) Er hat vor, am ${i}. Mai früh aufstehen zu.
D) Er hat vor, am ${i}. Mai früh aufstehen.`);
      keys.push(`${i}: A = Er hat vor, am ${i}. Mai früh aufzustehen.`);
    }
    return `AUFGABEN\n${tasks.join('\n\n')}\n\nLÖSUNGEN\n${keys.join('\n')}`;
  };
  type Sample = (prompt: string, o: unknown) => Promise<{ text: string; truncated: boolean }>;
  const bridge = (sample: Sample | null, tts: unknown = null) =>
    ({ use: (name: string) => Promise.resolve(name === 'sample' ? sample : tts) }) as never;
  const request: QuizRequest = {
    kind: 'grammar',
    level: 'B1',
    lexicalTopic: null,
    grammarTopic: 'Infinitiv mit zu',
    isWortstellung: false,
    count: 5,
    exclude: [],
  };

  it('промпты и проверка — те же, что на сервере', async () => {
    const prompts: string[] = [];
    const api = claudeApi(
      bridge((prompt) => {
        prompts.push(prompt);
        return Promise.resolve({ text: answer(5), truncated: false });
      }),
    );
    expect(await api.status()).toEqual({ by: 'claude', ready: true });
    const got = (await api.generate(request)) as { options: string[]; correct: number }[];
    expect(got.length).toBeGreaterThan(0);
    for (const q of got) expect(q.options[q.correct]).toMatch(/aufzustehen/);
    expect(prompts[0]).toContain('Infinitiv mit zu');
    expect(prompts[0]).toContain('B1');
  });

  it('ответ не разобрать — следующая попытка спрашивает заново, а не берёт сохранённый', async () => {
    const sample = vi.fn(() => Promise.resolve({ text: 'Gern! Hier sind die Aufgaben:', truncated: true }));
    const api = claudeApi(bridge(sample));
    for (let i = 0; i < 2; i++) await expect(api.generate(request)).rejects.not.toBeInstanceOf(QuizOffline);
    expect(sample).toHaveBeenCalledTimes(2);
    for (const call of sample.mock.calls as unknown[][]) expect(call[1]).toEqual({ cache: false });
  });

  it('не разрешили или лимит исчерпан — источник закрыт, и видно почему', async () => {
    for (const [error, why] of [
      [{ code: 'not_granted' }, 'denied'],
      [{ code: 'rate_limited', reason: 'usage_limit' }, 'limit'],
    ] as const) {
      const api = claudeApi(bridge(() => Promise.reject(Object.assign(new Error(), error))));
      await expect(api.generate(request)).rejects.toBeInstanceOf(QuizOffline);
      expect(await api.status()).toEqual({ by: 'claude', ready: false, why });
    }
  });

  it('случайный сбой — не отказ: источник жив', async () => {
    const api = claudeApi(
      bridge(() => Promise.reject(Object.assign(new Error(), { code: 'upstream_error' }))),
    );
    await expect(api.generate(request)).rejects.not.toBeInstanceOf(QuizOffline);
    expect(await api.status()).toEqual({ by: 'claude', ready: true });
  });

  it('страница спрашивать не даёт — тем не предлагаем', async () => {
    expect(await claudeApi(bridge(null)).status()).toEqual({ by: null, ready: false });
  });

  it('озвучку запретили — другим голосом не говорим', async () => {
    const speak = vi.fn(() => Promise.reject(Object.assign(new Error(), { code: 'not_granted' })));
    const { voice } = claudeApi(bridge(null, { speak, stop: () => Promise.resolve() }));
    const mixer = { decode: () => Promise.reject(new Error()), say: () => () => undefined };
    const speaker = new Speaker({ voice }, mixer, () => 1);
    expect(await speaker.speak('Guten Tag')).toBe('silent');
    expect(speaker.mute).toBe(true);
    await speaker.speak('Noch einmal');
    expect(speak).toHaveBeenCalledTimes(1);
  });
});

describe('текст задания', () => {
  it('верный ответ встаёт в пропуск, а два пропуска делят его тире', () => {
    const show = (text: string, answer: string): string | undefined =>
      fillGaps(text, answer)
        ?.map((p) => (p.filled ? `[${p.text}]` : p.text))
        .join('');
    expect(show('Er ___ nach Hause.', 'geht')).toBe('Er [geht] nach Hause.');
    expect(show('___ ist das?', 'Wer')).toBe('[Wer] ist das?');
    expect(show('Gestern (1) ___ sie nach Hamburg (2) ___.', 'ist – gefahren')).toBe(
      'Gestern (1) [ist] sie nach Hamburg (2) [gefahren].',
    );
    expect(show('Gestern (1) ___ sie (2) ___.', 'gefahren')).toBeUndefined();
    expect(show('Ohne Lücke.', 'geht')).toBeUndefined();
    // вариант — всё предложение целиком: с ним начало прозвучало бы дважды
    expect(show('Die Forscherin ___. (haben/zeigen)', 'Die Forscherin hat alles gezeigt.')).toBeUndefined();
    expect(show('— Was tun?\n— Ich ___ lieber.', 'warte')).toBe('— Was tun?\n— Ich [warte] lieber.');
  });

  it('части предложения становятся кубиками, вступление — строкой', () => {
    expect(bricksOf('ins Kino / heute Abend / ich / gehe')).toEqual({
      lead: '',
      list: ['ins Kino', 'heute Abend', 'ich', 'gehe'],
    });
    expect(bricksOf('Bausteine: der Zug / um acht / fährt')).toEqual({
      lead: 'Bausteine:',
      list: ['der Zug', 'um acht', 'fährt'],
    });
    expect(bricksOf('Der Zug fährt um acht.')).toBeNull();
  });

  it('столбиком — предложения и длинные составные слова, сеткой — всё короткое', () => {
    expect(isLongOptions(['Er geht nach Hause.', 'Er gehen'])).toBe(true);
    expect(isLongOptions(['ihrer neuen Kollegin', 'ihre neue Kollegin'])).toBe(false);
    expect(isLongOptions(['Straßenbahnhaltestelle', 'Bahnhof'])).toBe(true);
    expect(isLongOptions(['Straßen\u00adbahn', 'Bahnhof'])).toBe(false);
    expect(isLongOptions(['ist – gefahren', 'hat – gefahren'])).toBe(false);
  });
});
