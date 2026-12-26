import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { type FetchLike, aiConfigFromEnv } from '../server/ai.ts';
import { QuizService, createQuizHandler } from '../server/api.ts';

/** Ответ модели в текстовом формате: n заданий, одно из них — запрещённое «служебное слово». */
function modelAnswer(n: number): string {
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
  tasks.push(`${n + 1}. Format: luecke
Anweisung: Выбери правильный вариант.
Aufgabe: Er versucht, den Bahnhof ___ finden.
A) zu
B) –
C) zum
D) um zu`);
  keys.push(`${n + 1}: A = zu`);
  return `AUFGABEN\n${tasks.join('\n\n')}\n\nLÖSUNGEN\n${keys.join('\n')}`;
}

interface Call {
  url: string;
  body: Record<string, unknown>;
}

function fakeAi(
  reply: (body: Record<string, unknown>) => { status: number; content?: string; raw?: string },
) {
  const calls: Call[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    calls.push({ url, body });
    const r = reply(body);
    const text = r.raw ?? JSON.stringify({ choices: [{ message: { content: r.content ?? '' } }] });
    return new Response(text, { status: r.status });
  };
  return { calls, fetchImpl };
}

const quiet = { log: () => {}, warn: () => {} };
// Второй взгляд добавляет запросы; здесь речь о самом первом. Его тесты — в review.test.ts.
const ENV = { AITUNNEL_API_KEY: 'test-key', AITUNNEL_MODELS: 'm1,m2', AI_REVIEW: 'off' };

describe('генерация заданий', () => {
  it('отдаёт проверенный блок и отсеивает задание на служебное слово', async () => {
    const ai = fakeAi(() => ({ status: 200, content: modelAnswer(6) }));
    const service = new QuizService({ env: ENV, fetch: ai.fetchImpl, log: quiet });
    const { questions } = await service.generateQuestions({
      level: 'B1',
      grammarTopic: 'Infinitiv mit zu',
      lexicalTopic: 'Reisen und Urlaub',
      count: 4,
    });
    expect(questions).toHaveLength(4);
    expect(questions[0]).toMatchObject({ format: 'satzvarianten', correct: 0 });
    expect(questions.some((q) => q.options.includes('zum'))).toBe(false);
    // Просим на шесть больше, чем нужно, — с запасом на брак.
    const prompt = String((ai.calls[0]!.body.messages as { content: string }[]).at(-1)?.content);
    expect(prompt).toMatch(/Erstelle genau 10 Multiple-Choice-Aufgaben/);
    expect(prompt).toMatch(/WORTSCHATZTHEMA: Reisen und Urlaub/);
    expect(ai.calls[0]!.url).toBe('https://api.aitunnel.ru/v1/chat/completions');
  });

  it('тема «Kasus unterscheiden» идёт по синониму; задание из голых артиклей отсеивается', async () => {
    const ai = fakeAi(() => ({
      status: 200,
      content: `AUFGABEN
1. Format: luecke
Anweisung: Выбери правильный вариант.
Aufgabe: Nach dem Unterricht dankt Lena ___ für die Hilfe.
A) ihrem neuen Lehrer
B) ihren neuen Lehrer
C) ihr neuer Lehrer
D) ihres neuen Lehrers

2. Format: luecke
Anweisung: Выбери правильный вариант.
Aufgabe: Ich helfe ___ Freund.
A) dem
B) den
C) der
D) des

LÖSUNGEN
1: A = ihrem neuen Lehrer
2: A = dem`,
    }));
    const service = new QuizService({ env: ENV, fetch: ai.fetchImpl, log: quiet });
    const { questions } = await service.generateQuestions({
      level: 'A2',
      grammarTopic: 'Akkusativ oder Dativ',
      count: 1,
    });
    expect(questions).toHaveLength(1);
    expect(questions[0]).toMatchObject({ format: 'luecke' });
    expect(questions[0]!.options[questions[0]!.correct]).toBe('ihrem neuen Lehrer');
    const prompt = String((ai.calls[0]!.body.messages as { content: string }[]).at(-1)?.content);
    expect(prompt).toMatch(/GRAMMATIKTHEMA: Kasus unterscheiden/);
  });

  it('лишние задания ждут в пуле и выдаются без нового запроса', async () => {
    const ai = fakeAi(() => ({ status: 200, content: modelAnswer(8) }));
    const service = new QuizService({ env: ENV, fetch: ai.fetchImpl, log: quiet });
    const body = { level: 'B1', grammarTopic: 'Infinitiv mit zu', count: 4 };
    const first = await service.generateQuestions(body);
    const second = await service.generateQuestions({ ...body, grammarTopic: 'Infinitiv mit zu' });
    expect(ai.calls).toHaveLength(1);
    expect(second.questions).toHaveLength(4);
    expect(second.questions[0]!.display).not.toBe(first.questions[0]!.display);
  });

  it('модели перебираются; на «max_completion_tokens» та же модель повторяется', async () => {
    const ai = fakeAi((body) => {
      if (body.model === 'm1') return { status: 500, raw: 'boom' };
      if ('max_tokens' in body)
        return { status: 400, raw: '{"error":"Use max_completion_tokens instead of max_tokens"}' };
      return { status: 200, content: modelAnswer(3) };
    });
    const service = new QuizService({ env: ENV, fetch: ai.fetchImpl, log: quiet });
    const { questions } = await service.generateQuestions({
      level: 'A2',
      grammarTopic: 'Dativ',
      count: 2,
    });
    expect(questions).toHaveLength(2);
    expect(ai.calls.map((c) => [c.body.model, 'max_tokens' in c.body])).toEqual([
      ['m1', true],
      ['m2', true],
      ['m2', false],
    ]);
  });

  it('модели берутся из AI_MODELS (так они заданы в Northflank), затем из AITUNNEL_MODELS', () => {
    expect(aiConfigFromEnv({ AI_MODELS: 'gpt-6-luna, gpt-5.2' }).models).toEqual(['gpt-6-luna', 'gpt-5.2']);
    expect(aiConfigFromEnv({ AI_MODELS: 'a', AITUNNEL_MODELS: 'b' }).models).toEqual(['a']);
    expect(aiConfigFromEnv({ AITUNNEL_MODELS: 'm1' }).models).toEqual(['m1']);
    expect(aiConfigFromEnv({}).models[0]).toBe('gpt-6-luna');
  });

  it('нечитаемый ответ модели попадает в журнал вместе с началом текста', async () => {
    const ai = fakeAi(() => ({ status: 200, content: '**Aufgabe 1:** Hier ist etwas anderes.' }));
    const warns: string[] = [];
    const log = { log: () => {}, warn: (...args: unknown[]) => warns.push(args.join(' ')) };
    const service = new QuizService({ env: ENV, fetch: ai.fetchImpl, log });
    await expect(
      service.generateQuestions({ level: 'B1', grammarTopic: 'Perfekt', count: 4 }),
    ).rejects.toMatchObject({
      statusCode: 502,
      // Начало ответа видно и в ответе API — без поиска в журнале.
      detail: expect.stringContaining('Antwort ließ sich nicht parsen: **Aufgabe 1:** Hier'),
    });
    expect(warns.join('\n')).toContain('Antwort nicht lesbar: **Aufgabe 1:** Hier ist etwas');
  });

  it('просит короткое рассуждение; модель без reasoning_effort повторяется без него', async () => {
    const ai = fakeAi((body) => {
      if ('reasoning_effort' in body)
        return {
          status: 400,
          raw: '{"error":"Unrecognized request argument supplied: reasoning_effort"}',
        };
      return { status: 200, content: modelAnswer(3) };
    });
    const service = new QuizService({ env: ENV, fetch: ai.fetchImpl, log: quiet });
    await service.generateQuestions({ level: 'B1', grammarTopic: 'Infinitiv mit zu', count: 2 });
    expect(ai.calls.map((c) => [c.body.model, c.body.reasoning_effort])).toEqual([
      ['m1', 'low'],
      ['m1', undefined],
    ]);
    const off = aiConfigFromEnv({ ...ENV, AI_REASONING_EFFORT: 'off' });
    expect(off.reasoningEffort).toBeNull();
  });

  it('таймаут и пустой ответ уже оплачены: следующая модель не вызывается', async () => {
    const calls: string[] = [];
    const slow: FetchLike = async (_url, init) => {
      calls.push(String(JSON.parse(String(init?.body)).model));
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    };
    const timedOut = new QuizService({ env: ENV, fetch: slow, log: quiet });
    await expect(
      timedOut.generateQuestions({ level: 'B1', grammarTopic: 'Perfekt', count: 4 }),
    ).rejects.toMatchObject({ statusCode: 504 });
    expect(calls).toEqual(['m1']);

    const empty = fakeAi(() => ({
      status: 200,
      raw: JSON.stringify({ choices: [{ message: { content: '' }, finish_reason: 'length' }] }),
    }));
    const service = new QuizService({ env: ENV, fetch: empty.fetchImpl, log: quiet });
    await expect(
      service.generateQuestions({ level: 'B1', grammarTopic: 'Perfekt', count: 4 }),
    ).rejects.toThrow(/m1: empty response \(finish_reason: length\)/);
    expect(empty.calls).toHaveLength(1);
  });

  it('повторный запрос, пока модель отвечает, не платит второй раз; ушедшей игре задания сохраняются', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let calls = 0;
    const fetchImpl: FetchLike = async () => {
      calls++;
      await gate;
      return new Response(JSON.stringify({ choices: [{ message: { content: modelAnswer(8) } }] }));
    };
    const service = new QuizService({ env: ENV, fetch: fetchImpl, log: quiet });
    const body = { level: 'B1', grammarTopic: 'Infinitiv mit zu', count: 4 };
    // Первая игра ушла, не дождавшись; вторая спросила то же самое, пока модель думала.
    const gone = service.generateQuestions(body, () => false);
    const second = service.generateQuestions(body);
    release();
    expect((await gone).questions).toEqual([]);
    expect((await second).questions).toHaveLength(4);
    // Остаток блока ушедшей игры достаётся следующему запросу без нового вызова.
    expect((await service.generateQuestions(body)).questions).toHaveLength(4);
    expect(calls).toBe(1);
  });

  it('без ключа — 503, тема не из каталога — 400, все модели упали — 502', async () => {
    const none = new QuizService({ env: {}, log: quiet });
    await expect(none.generateQuestions({ level: 'A1', grammarTopic: 'Dativ' })).rejects.toMatchObject({
      statusCode: 503,
    });
    const ai = fakeAi(() => ({ status: 500, raw: 'down' }));
    const service = new QuizService({ env: ENV, fetch: ai.fetchImpl, log: quiet });
    await expect(
      service.generateQuestions({ level: 'A1', grammarTopic: 'Schreib ein Gedicht' }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.generateQuestions({ level: 'A1' })).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(service.generateQuestions({ level: 'A1', grammarTopic: 'Dativ' })).rejects.toMatchObject({
      statusCode: 502,
    });
  });

  it('аудирование: JSON модели превращается в задания с русскими вариантами', async () => {
    const items = [
      {
        audioText: 'Ich hole das Rezept in der Apotheke ab.',
        options: [
          'Я забираю рецепт в аптеке.',
          'Я отдаю рецепт в аптеке.',
          'Я забираю чек в аптеке.',
          'Я забираю рецепт у врача.',
        ],
        correct: 0,
      },
    ];
    const ai = fakeAi(() => ({ status: 200, content: JSON.stringify(items) }));
    const service = new QuizService({ env: ENV, fetch: ai.fetchImpl, log: quiet });
    const { questions } = await service.generateAudioQuestions({
      level: 'A2',
      lexicalTopic: 'Einkaufen',
      count: 1,
    });
    expect(questions[0]).toMatchObject({
      mode: 'audio',
      audioText: items[0]!.audioText,
      correct: 0,
    });
    const prompt = String((ai.calls[0]!.body.messages as { content: string }[]).at(-1)?.content);
    expect(prompt).toMatch(/Lexical topic: Einkaufen/);
  });
});

describe('HTTP-обработчик', () => {
  let close: (() => Promise<void>) | null = null;
  afterEach(async () => {
    await close?.();
    close = null;
  });

  async function serve(env: Record<string, string>, fetchImpl?: FetchLike) {
    const handler = createQuizHandler(new QuizService({ env, fetch: fetchImpl, log: quiet }));
    const server = createServer((req, res) => handler(req, res, () => res.end('next')));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    close = () => new Promise((r) => server.close(() => r()));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  it('статус, здоровье, ошибки и передача дальше', async () => {
    const base = await serve({});
    expect(await (await fetch(`${base}/healthz`)).json()).toEqual({ ok: true });
    const status = await (await fetch(`${base}/api/quiz/status`)).json();
    expect(status).toMatchObject({ ok: true, generationConfigured: false, ttsConfigured: false });
    const post = (path: string, body: string) =>
      fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
    expect((await post('/api/generate-questions', '{"level":"A1","grammarTopic":"Dativ"}')).status).toBe(503);
    expect((await post('/api/generate-questions', '{oops')).status).toBe(400);
    expect((await post('/api/tts', '{"text":"Hallo"}')).status).toBe(503);
    expect((await fetch(`${base}/api/generate-questions`)).status).toBe(405);
    expect((await fetch(`${base}/api/nope`)).status).toBe(404);
    expect(await (await fetch(`${base}/index.html`)).text()).toBe('next');
  });

  it('свой набор слов отдаётся без ключа генерации и без обращения к модели', async () => {
    const ai = fakeAi(() => ({ status: 500 }));
    const base = await serve({}, ai.fetchImpl);
    const res = await fetch(`${base}/api/generate-questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        level: 'A2',
        grammarTopic: 'Wortschatz für Sascha und Präpositionen',
        count: 10,
        exclude: ['Я горжусь своим рисунком.'],
      }),
    });
    expect(res.status).toBe(200);
    const { questions } = (await res.json()) as { questions: Record<string, unknown>[] };
    expect(questions).toHaveLength(10);
    expect(questions.map((q) => q.display)).not.toContain('Я горжусь своим рисунком.');
    for (const q of questions) {
      expect(['wortwahl', 'uebersetzung', 'praeposition', 'kasus']).toContain(q.format);
      expect(q.options).toHaveLength(4);
    }
    expect(ai.calls).toEqual([]);
  });

  it('генерация через HTTP отдаёт задания в формате Morskoy', async () => {
    const ai = fakeAi(() => ({ status: 200, content: modelAnswer(3) }));
    const base = await serve(ENV, ai.fetchImpl);
    const res = await fetch(`${base}/api/generate-questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ level: 'B1', grammarTopic: 'Infinitiv mit zu', count: 2 }),
    });
    expect(res.status).toBe(200);
    const { questions } = (await res.json()) as { questions: Record<string, unknown>[] };
    expect(questions).toHaveLength(2);
    expect(Object.keys(questions[0]!).sort()).toEqual(['correct', 'display', 'format', 'options', 'text']);
  });
});
