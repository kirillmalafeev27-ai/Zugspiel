import { describe, expect, it, vi } from 'vitest';
import { balance } from '../src/config/balance';
import { mulberry32 } from '../src/core/rng';
import { AiQuestionProvider, hasTopics } from '../src/shared/questions/AiQuestionProvider';
import { LocalBankProvider } from '../src/shared/questions/LocalBankProvider';
import { httpApi, type QuizApi } from '../src/shared/questions/quizApi';
import { sanitizeQuizConfig, type QuizConfig } from '../src/shared/questions/topics';
import { kindOf, type Question, type QuestionProvider } from '../src/shared/questions/types';

const word = (n: number): Question => ({
  id: `bank-${n}`,
  prompt: `___ Tisch ${n}`,
  promptLang: 'de',
  options: ['der', 'die', 'das'],
  optionsLang: 'de',
  correctIndex: 0,
});

/** Запасной банк: нумерованные вопросы, отчёты копятся */
function bank(): QuestionProvider & { reports: string[] } {
  let n = 0;
  const reports: string[] = [];
  return {
    reports,
    next: () => Promise.resolve(word(++n)),
    report: (r) => reports.push(`${r.id} ${r.correct ? '+' : '−'}`),
  };
}

type Body = Record<string, unknown> & { grammarTopic?: string; exclude: string[] };

/** Сервер игры понарошку: на каждый запрос — блок заданий по теме из него */
function server(o: { status?: number; delayMs?: number; size?: number } = {}) {
  const asked: { path: string; body: Body }[] = [];
  let n = 0;
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    const path = String(url).replace('http://game/', '');
    const body = JSON.parse(String(init?.body ?? '{}')) as Body;
    asked.push({ path, body });
    if (o.delayMs) await new Promise((r) => setTimeout(r, o.delayMs));
    if (path === 'api/quiz/status')
      return Response.json({ ok: true, generationConfigured: o.status !== 503 });
    if (o.status) return Response.json({ error: 'нет' }, { status: o.status });
    const questions = Array.from({ length: o.size ?? 10 }, () => {
      n++;
      return path === 'api/generate-audio-questions'
        ? {
            text: 'Прослушай предложение и выбери точный перевод.',
            display: 'Немецкая фраза звучит вслух.',
            audioText: `Satz ${n}.`,
            options: [`Фраза ${n}.`, 'Другое.', 'Третье.', 'Четвёртое.'],
            correct: 0,
          }
        : {
            format: 'satzvarianten',
            text: 'Выбери грамматически правильный вариант.',
            display: `${body.grammarTopic}${body.isWortstellung ? ' W' : ''} #${n}`,
            options: [`Richtig ${n}.`, `Falsch A ${n}.`, `Falsch B ${n}.`, `Falsch C ${n}.`],
            correct: 0,
          };
    });
    return Response.json({ questions });
  }) as typeof fetch;
  const tasks = (): Body[] => asked.filter((a) => a.path.startsWith('api/generate')).map((a) => a.body);
  return { asked, tasks, fetch: fetchImpl };
}

const over = (fetchImpl: typeof fetch): QuizApi => httpApi({ baseUrl: 'http://game/', fetch: fetchImpl });
const provider = (
  api: QuizApi,
  fallback: QuestionProvider = bank(),
  patience = { firstMs: 2000, nextMs: 30 },
): AiQuestionProvider => new AiQuestionProvider({ api, fallback, rng: mulberry32(7), patience });

const SASCHA = 'Wortschatz für Sascha und Präpositionen';
const B1: QuizConfig = {
  level: 'B1',
  lexicalTopic: 'Eisenbahn und Bahnhof',
  grammarTopics: ['Dativ', 'Perfekt'],
  wortstellung: false,
  listening: false,
};

const many = async (p: AiQuestionProvider, n: number): Promise<Question[]> => {
  const out: Question[] = [];
  for (let i = 0; i < n; i++) out.push(await p.next());
  return out;
};

describe('вопросы от ИИ', () => {
  it('без выбранных тем — встроенный банк, и отчёты уходят ему', async () => {
    const spare = bank();
    const p = provider(over(server().fetch), spare);
    expect(hasTopics(p)).toBe(true);
    expect(hasTopics(new LocalBankProvider([word(1)]))).toBe(false);
    expect(p.expects).toBe('bank');
    const q = await p.next();
    expect(kindOf(q)).toBe('bank');
    p.report({ id: q.id, correct: false, timeMs: 1000 });
    expect(spare.reports).toEqual(['bank-1 −']);
  });

  it('темы чередуются, задание становится вопросом серии, варианты перемешаны', async () => {
    const s = server();
    const p = provider(over(s.fetch));
    p.configure(B1);
    expect(p.expects).toBe('task');
    const got = await many(p, 6);
    expect(got.map((q) => q.prompt.split(' ')[0])).toEqual([
      'Dativ',
      'Perfekt',
      'Dativ',
      'Perfekt',
      'Dativ',
      'Perfekt',
    ]);
    for (const q of got) {
      expect(q).toMatchObject({ promptLang: 'de', optionsLang: 'de', format: 'satzvarianten' });
      expect(q.instruction).toBe('Выбери грамматически правильный вариант.');
      expect(q.options[q.correctIndex]).toMatch(/^Richtig/);
      expect(kindOf(q)).toBe('task');
    }
    expect(got.some((q) => q.correctIndex !== 0)).toBe(true);
    expect(s.tasks().map((b) => b.grammarTopic)).toEqual(['Dativ', 'Perfekt']);
    expect(s.tasks()[0]).toMatchObject({
      level: 'B1',
      lexicalTopic: 'Eisenbahn und Bahnhof',
      count: balance.ai.batch,
      exclude: [],
    });
  });

  it('следующий блок заказан заранее, и показанные задания в нём просят не повторять', async () => {
    const s = server();
    const p = provider(over(s.fetch));
    p.configure({ ...B1, grammarTopics: ['Dativ'] });
    const { batch, refillAt } = balance.ai;
    const shown = (await many(p, batch - refillAt)).map((q) => q.prompt);
    await vi.waitFor(() => expect(p.queues[0]!.size).toBe(refillAt + batch));
    expect(s.tasks()).toHaveLength(2);
    const { exclude } = s.tasks()[1]!;
    expect(exclude.slice(0, shown.length)).toEqual(shown);
    expect(exclude).toHaveLength(batch);
    const next = (await many(p, refillAt)).map((q) => q.prompt);
    expect(exclude.slice(shown.length).sort()).toEqual(next.sort());
  });

  it('ошибка возвращается через 4–6 вопросов, верный ответ — нет', async () => {
    const p = provider(over(server().fetch));
    p.configure(B1);
    const wrong = await p.next();
    p.report({ id: wrong.id, correct: false, timeMs: 3000 });
    const right = await p.next();
    p.report({ id: right.id, correct: true, timeMs: 3000 });
    const ids = (await many(p, 12)).map((q) => q.id);
    const at = ids.indexOf(wrong.id) + 2;
    expect(at).toBeGreaterThanOrEqual(balance.question.retryAfterMin);
    expect(at).toBeLessThanOrEqual(balance.question.retryAfterMax);
    expect(ids).not.toContain(right.id);
    expect(ids.filter((id) => id === wrong.id)).toHaveLength(1);
    // вернувшееся задание — снова живой вопрос: вторая ошибка тоже считается
    p.report({ id: wrong.id, correct: false, timeMs: 3000 });
    expect((await many(p, 6)).map((q) => q.id)).toContain(wrong.id);
  });

  it('генерации на сервере нет — сразу банк, и больше не спрашиваем', async () => {
    const s = server({ status: 503 });
    const p = provider(over(s.fetch));
    p.configure(B1);
    expect((await many(p, 3)).every((q) => kindOf(q) === 'bank')).toBe(true);
    expect(s.tasks()).toHaveLength(2);
    expect(p.expects).toBe('bank');
    expect(await p.api.status()).toEqual({ by: 'server', ready: false });
  });

  it('без ключа свой набор слов идёт дальше, а грамматика замолкает', async () => {
    const s = server();
    const asked: string[] = [];
    const noKey = (async (url: string, init?: RequestInit) => {
      const { grammarTopic } = JSON.parse(String(init?.body ?? '{}')) as Body;
      asked.push(grammarTopic ?? '');
      if (grammarTopic !== SASCHA) return Response.json({ error: 'нет ключа' }, { status: 503 });
      return s.fetch(url, init);
    }) as typeof fetch;
    const p = provider(over(noKey));
    p.configure({ ...B1, grammarTopics: [SASCHA, 'Dativ'], wortstellung: true });
    expect((await many(p, 6)).every((q) => q.prompt.startsWith(SASCHA))).toBe(true);
    // и тема, и порядок слов спрошены по одному разу
    expect(asked.filter((t) => t === 'Dativ')).toHaveLength(2);
    expect(p.expects).toBe('task');
  });

  it('три неудачи подряд — и тема молчит: деньги не уходят впустую', async () => {
    const s = server({ status: 502 });
    const p = provider(over(s.fetch), bank(), { firstMs: 50, nextMs: 50 });
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    try {
      p.configure({ ...B1, grammarTopics: ['Perfekt'] });
      for (let i = 0; i < 6; i++) {
        expect(kindOf(await p.next())).toBe('bank');
        // пауза после неудачи прошла: следующий вопрос мог бы снова позвать модель
        now += balance.ai.retryMaxMs + 1;
      }
      expect(s.tasks()).toHaveLength(balance.ai.maxFailures);
      expect(p.queues[0]!.dead).toBe(true);
      expect(p.lastError).toContain('502');
    } finally {
      clock.mockRestore();
    }
  });

  it('сети нет совсем — статус «никого», вопросы из банка', async () => {
    const offline = (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch;
    const p = provider(over(offline));
    expect(await p.api.status()).toEqual({ by: null, ready: false });
    p.configure(B1);
    expect(kindOf(await p.next())).toBe('bank');
  });

  it('первого вопроса раунда ждём, но не дольше отпущенного', async () => {
    const slow = provider(over(server({ delayMs: 120 }).fetch), bank(), { firstMs: 1000, nextMs: 10 });
    slow.configure(B1);
    expect(kindOf(await slow.next())).toBe('task');
    const never = provider(over(server({ delayMs: 5000 }).fetch), bank(), { firstMs: 40, nextMs: 10 });
    never.configure(B1);
    expect(kindOf(await never.next())).toBe('bank');
    // посреди раунда терпения меньше
    const mid = provider(over(server({ delayMs: 120 }).fetch), bank(), { firstMs: 1000, nextMs: 10 });
    mid.configure(B1);
    mid.setRound('task');
    expect(kindOf(await mid.next())).toBe('bank');
  });

  it('раунд, начатый на банке, на нём и идёт, а следующий снова ждёт задания', async () => {
    const p = provider(over(server({ delayMs: 40 }).fetch));
    p.configure(B1);
    // игрок не стал ждать: ожидание обрывается сразу
    const waiting = p.next();
    p.setRound('bank');
    expect(kindOf(await waiting)).toBe('bank');
    await vi.waitFor(() => expect(p.queues.every((q) => q.size > 0)).toBe(true));
    expect((await many(p, 4)).every((q) => kindOf(q) === 'bank')).toBe(true);
    p.setRound(null);
    expect(kindOf(await p.next())).toBe('task');
  });

  it('новые темы сбрасывают очереди и повторы, опоздавший ответ в игру не попадает', async () => {
    const p = provider(over(server({ delayMs: 30 }).fetch));
    p.configure(B1);
    const wrong = await p.next();
    p.report({ id: wrong.id, correct: false, timeMs: 1000 });
    p.configure({ ...B1, grammarTopics: ['Passiv'] });
    for (const q of await many(p, 8)) {
      expect(q.prompt).toMatch(/^Passiv/);
      expect(q.id).not.toBe(wrong.id);
    }
  });

  it('порядок слов и аудирование — отдельные очереди', async () => {
    const s = server();
    const p = provider(over(s.fetch));
    p.configure({ ...B1, grammarTopics: [SASCHA, 'Dativ'], wortstellung: true, listening: true });
    const [vocab, dativ, order, audio] = await many(p, 4);
    expect(vocab!.prompt).toMatch(/^Wortschatz/);
    expect(dativ!.prompt).toMatch(/^Dativ #/);
    // порядок слов — на материале первой грамматической темы, а не набора слов
    expect(order!.prompt).toMatch(/^Dativ W #/);
    expect(audio).toMatchObject({ promptLang: 'ru', optionsLang: 'ru', format: 'audio' });
    expect(audio!.audioText).toMatch(/^Satz/);
    expect(audio!.options[audio!.correctIndex]).toMatch(/^Фраза/);
    expect(s.asked.some((a) => a.path === 'api/generate-audio-questions')).toBe(true);
  });

  it('перевод из своего набора слов: материал по-русски, варианты по-немецки', async () => {
    const one = (() =>
      Promise.resolve(
        Response.json({
          questions: [
            {
              format: 'uebersetzung',
              text: 'Как сказать это по-немецки?',
              display: 'Я горжусь своим рисунком.',
              displayLang: 'ru',
              options: ['Ich bin stolz auf mein Bild.', 'b', 'c', 'd'],
              correct: 0,
            },
          ],
        }),
      )) as typeof fetch;
    const p = provider(over(one));
    p.configure({ ...B1, grammarTopics: [SASCHA] });
    expect(await p.next()).toMatchObject({ promptLang: 'ru', optionsLang: 'de', format: 'uebersetzung' });
  });

  it('кавычки — по правилам языка, а генератору возвращается его собственный текст', async () => {
    const raw = 'Verbinde: "Der Zug hält." + „Anna steigt (1) ___ ."';
    const bodies: Body[] = [];
    let n = 0;
    const one = ((_: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Body);
      const options = ['Anna sagt: "Ja."', 'b', 'c', 'd'];
      const task = {
        text: 'Поставь глагол "steigen".',
        display: n++ ? `Satz ${n}` : raw,
        options,
        correct: 0,
      };
      return Promise.resolve(Response.json({ questions: [task] }));
    }) as typeof fetch;
    const p = provider(over(one));
    p.configure({ ...B1, grammarTopics: ['Dativ'] });
    const q = await p.next();
    expect(q.prompt).toBe('Verbinde: „Der Zug hält.“ + „Anna steigt (1) ___.“');
    expect(q.instruction).toBe('Поставь глагол «steigen».');
    expect(q.options[q.correctIndex]).toBe('Anna sagt: „Ja.“');
    await vi.waitFor(() => expect(bodies.length).toBeGreaterThan(1));
    expect(bodies.at(-1)!.exclude).toContain(raw);
  });

  it('битые задания отбрасываются, номер верного варианта не съезжает', async () => {
    const good = { text: 'Выбери', display: 'gut', options: ['a', 'b', 'c', 'd'], correct: 2 };
    const broken = (() =>
      Promise.resolve(
        Response.json({
          questions: [
            { ...good, display: 'повтор', options: ['a', 'a', 'c', 'd'], correct: 0 },
            { ...good, display: 'мимо', correct: 5 },
            { ...good, display: 'дробь', correct: 0.5 },
            { ...good, display: 'пустой вариант', options: ['', 'a', 'b', 'c'], correct: 1 },
            { ...good, display: '' },
            { ...good, text: '' },
            'мусор',
            null,
            good,
          ],
        }),
      )) as typeof fetch;
    const p = provider(over(broken));
    p.configure({ ...B1, grammarTopics: ['Dativ'] });
    const q = await p.next();
    expect(q.prompt).toBe('gut');
    expect(q.options[q.correctIndex]).toBe('c');
    expect(p.queues[0]!.size).toBe(0);
  });

  it('источник не из спешащих: до первого вопроса молчит и спрашивает не больше положенного разом', async () => {
    let running = 0;
    let most = 0;
    const asked: string[] = [];
    const api: QuizApi = {
      eager: false,
      parallel: 2,
      patienceMs: 1000,
      status: () => Promise.resolve({ by: 'claude', ready: true }),
      async generate({ grammarTopic }) {
        asked.push(grammarTopic!);
        most = Math.max(most, ++running);
        await new Promise((r) => setTimeout(r, 10));
        running--;
        return Array.from({ length: 10 }, (_, i) => ({
          text: 'Выбери',
          display: `${grammarTopic} ${i}`,
          options: ['a', 'b', 'c', 'd'],
          correct: 0,
        }));
      },
    };
    const p = provider(api);
    p.configure({ ...B1, grammarTopics: ['Dativ', 'Perfekt', 'Passiv', 'Genitiv'] });
    await new Promise((r) => setTimeout(r, 20));
    expect(asked).toEqual([]);
    await p.next();
    expect(asked.slice(0, 2)).toEqual(['Dativ', 'Perfekt']);
    // остальные темы подтягиваются, пока игрок отвечает
    for (let i = 0; i < 4; i++) {
      await p.next();
      await new Promise((r) => setTimeout(r, 15));
    }
    expect(asked).toEqual(['Dativ', 'Perfekt', 'Passiv', 'Genitiv']);
    expect(most).toBe(2);
  });
});

describe('сохранённый выбор тем', () => {
  it('чинится: неизвестное отбрасывается, порядок слов без грамматики выключается', () => {
    expect(sanitizeQuizConfig(null)).toBeNull();
    expect(sanitizeQuizConfig({ level: 'Z9', grammarTopics: ['Dativ'] })).toBeNull();
    expect(sanitizeQuizConfig({ level: 'B1', grammarTopics: [] })).toBeNull();
    expect(
      sanitizeQuizConfig({
        level: 'B1',
        lexicalTopic: 'Mars',
        grammarTopics: ['Dativ', 'Dativ', 'Quatsch', 'Perfekt', 'Passiv', 'Genitiv', 'Negation', 'Lassen'],
        wortstellung: true,
      }),
    ).toEqual({
      level: 'B1',
      lexicalTopic: null,
      grammarTopics: ['Dativ', 'Perfekt', 'Passiv', 'Genitiv', 'Negation'],
      wortstellung: true,
      listening: false,
    });
    expect(sanitizeQuizConfig({ level: 'A2', grammarTopics: [SASCHA], wortstellung: true })).toMatchObject({
      grammarTopics: [SASCHA],
      wortstellung: false,
    });
    expect(sanitizeQuizConfig({ level: 'A1', grammarTopics: [], listening: true })).toMatchObject({
      grammarTopics: [],
      listening: true,
    });
  });
});
