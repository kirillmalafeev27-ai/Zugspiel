import { balance } from '../../config/balance';
import { randInt, shuffle, type Rng } from '../../core/rng';
import { mix } from './LocalBankProvider';
import { QuizOffline, type QuizApi } from './quizApi';
import { isVocabTopic, type QuizConfig } from './topics';
import { typeset } from './typeset';
import type { Question, QuestionKind, QuestionProvider } from './types';

/** Источник, которому игрок сам выбирает темы */
export interface TopicQuestions extends QuestionProvider {
  readonly api: QuizApi;
  readonly config: QuizConfig | null;
  /** какие вопросы придут следующими, если генерация не подведёт */
  readonly expects: QuestionKind;
  configure(config: QuizConfig | null): void;
  /**
   * На каких вопросах идёт раунд. `null` — он ещё не начат: первого задания можно ждать долго.
   * Раунд, начатый на банке, на нём и доигрывается: его темп рассчитан на короткие вопросы.
   */
  setRound(kind: QuestionKind | null): void;
}

export const hasTopics = (p: QuestionProvider): p is TopicQuestions =>
  typeof (p as Partial<TopicQuestions>).configure === 'function' &&
  typeof (p as Partial<TopicQuestions>).setRound === 'function' &&
  'api' in p;

/** Готовое задание и его текст в том виде, в каком он пришёл: по нему генератор узнаёт повтор */
interface Task {
  q: Question;
  source: string;
}

/** Одна тема — одна очередь заданий */
interface Stream {
  key: string;
  kind: 'grammar' | 'audio';
  topic: string | null;
  wortstellung: boolean;
  /** свой набор слов: он готов и без модели */
  vocab: boolean;
  pool: Task[];
  busy: boolean;
  failures: number;
  retryAt: number;
  /** показанные задания: их просим не повторять */
  used: string[];
  /** генерации по этой теме не будет до нового выбора */
  dead: boolean;
}

export interface AiOptions {
  api: QuizApi;
  /** откуда брать вопросы, пока генерации нет */
  fallback: QuestionProvider;
  rng?: Rng;
  /** меньше терпения — для тестов */
  patience?: { firstMs?: number; nextMs?: number };
}

/**
 * Вопросы от ИИ: задания приходят блоками по теме, лежат в её очереди, а темы чередуются. Очередь
 * пополняется заранее. Неверно решённое задание возвращается через 4–6 вопросов, варианты
 * перемешиваются при каждом показе. Пока генерации нет, выручает встроенный банк — игра не встаёт.
 */
export class AiQuestionProvider implements TopicQuestions {
  readonly api: QuizApi;
  private cfg: QuizConfig | null = null;
  private streams: Stream[] = [];
  private cursor = 0;
  /** сменились темы — опоздавшие ответы прошлого выбора не нужны */
  private epoch = 0;
  private shown = 0;
  private seq = 0;
  private round: QuestionKind | null = null;
  private retries: { q: Question; at: number }[] = [];
  /** показанные и ещё не отвеченные задания */
  private readonly asked = new Map<string, Question>();
  private waiters: (() => void)[] = [];
  private readonly rng: Rng;
  /** последняя неудача — для отладочной панели */
  lastError: string | null = null;

  constructor(private readonly o: AiOptions) {
    this.api = o.api;
    this.rng = o.rng ?? Math.random;
  }

  get config(): QuizConfig | null {
    return this.cfg;
  }

  get expects(): QuestionKind {
    return this.streams.some((s) => s.pool.length > 0 || !s.dead) ? 'task' : 'bank';
  }

  /** Размеры очередей — для отладочной панели и тестов */
  get queues(): { key: string; size: number; busy: boolean; dead: boolean }[] {
    return this.streams.map((s) => ({ key: s.key, size: s.pool.length, busy: s.busy, dead: s.dead }));
  }

  /** Новые темы: старые очереди и повторы больше не нужны */
  configure(config: QuizConfig | null): void {
    this.epoch++;
    this.cfg = config;
    this.streams = config ? streamsOf(config) : [];
    this.cursor = 0;
    this.retries = [];
    this.asked.clear();
    this.lastError = null;
    this.wake();
    if (this.api.eager) this.pump();
  }

  setRound(kind: QuestionKind | null): void {
    this.round = kind;
    // от этого зависит, сколько ждать: тот, кто уже ждёт, пересчитает
    this.wake();
  }

  async next(): Promise<Question> {
    this.shown++;
    const ready = this.pick();
    if (ready) return ready;
    this.pump();
    return (await this.wait()) ?? this.o.fallback.next();
  }

  report(r: { id: string; correct: boolean; timeMs: number }): void {
    const q = this.asked.get(r.id);
    if (!q) return this.o.fallback.report(r);
    this.asked.delete(r.id);
    if (r.correct) return;
    const { retryAfterMin, retryAfterMax } = balance.question;
    this.retries.push({ q, at: this.shown + randInt(this.rng, retryAfterMin, retryAfterMax) });
  }

  // ─────────────────────────── очереди ───────────────────────────

  /** Готовое задание: сначала — ошибка, чья очередь вернуться, потом темы по кругу */
  private pick(): Question | null {
    if (this.round === 'bank') return null;
    const due = this.retries.findIndex((r) => r.at <= this.shown);
    if (due >= 0) return this.serve(this.retries.splice(due, 1)[0]!.q);
    const n = this.streams.length;
    for (let i = 0; i < n; i++) {
      const s = this.streams[(this.cursor + i) % n]!;
      const task = s.pool.shift();
      if (!task) continue;
      this.cursor = (this.cursor + i + 1) % n;
      s.used = [...s.used, task.source].slice(-balance.ai.excludeLast);
      this.pump();
      return this.serve(task.q);
    }
    return null;
  }

  private serve(q: Question): Question {
    this.asked.set(q.id, q);
    return mix(q, this.rng);
  }

  private get patience(): number {
    const { firstMs = this.api.patienceMs, nextMs = balance.ai.nextWaitMs } = this.o.patience ?? {};
    return this.round === null ? firstMs : nextMs;
  }

  private async wait(): Promise<Question | null> {
    const { epoch } = this;
    const since = performance.now();
    for (;;) {
      if (epoch !== this.epoch) return null;
      const q = this.pick();
      if (q) return q;
      const left = since + this.patience - performance.now();
      if (this.round === 'bank' || left <= 0 || !this.streams.some((s) => s.busy)) return null;
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, left);
        this.waiters.push(() => {
          clearTimeout(t);
          resolve();
        });
      });
    }
  }
  private wake(): void {
    this.waiters.splice(0).forEach((f) => f());
  }

  /** Заказать задания темам, у которых они кончаются; первыми — пустым */
  private pump(): void {
    const { cfg, api } = this;
    if (!cfg) return;
    const now = performance.now();
    const hungry = this.streams
      .filter((s) => !s.dead && !s.busy && s.pool.length <= balance.ai.refillAt && now >= s.retryAt)
      .sort((a, b) => a.pool.length - b.pool.length);
    for (const s of hungry) {
      if (this.streams.filter((x) => x.busy).length >= api.parallel) return;
      void this.fill(s, cfg);
    }
  }

  private async fill(s: Stream, cfg: QuizConfig): Promise<void> {
    const { epoch } = this;
    const { batch, retryFirstMs, retryMaxMs, maxFailures } = balance.ai;
    s.busy = true;
    try {
      const raw = await this.api.generate({
        kind: s.kind,
        level: cfg.level,
        lexicalTopic: cfg.lexicalTopic,
        grammarTopic: s.topic,
        isWortstellung: s.wortstellung,
        count: batch,
        // и показанные, и те, что ещё ждут в очереди
        exclude: [...s.used, ...s.pool.map((t) => t.source)],
      });
      if (epoch !== this.epoch) return;
      const got = raw.map((r) => this.read(r, s)).filter((t) => t !== null);
      if (!got.length) throw new Error('Пришёл пустой блок заданий');
      s.pool.push(...shuffle(this.rng, got));
      s.failures = 0;
    } catch (e) {
      if (epoch !== this.epoch) return;
      this.lastError = e instanceof Error ? e.message : String(e);
      if (e instanceof QuizOffline) {
        // модели нет, но свои наборы слов сервер отдаёт и без неё
        for (const x of this.streams) if (e.all || !x.vocab) x.dead = true;
      } else if (++s.failures >= maxFailures) s.dead = true;
      else s.retryAt = performance.now() + Math.min(retryMaxMs, retryFirstMs * 3 ** (s.failures - 1));
    }
    s.busy = false;
    this.wake();
  }

  /** Задание из ответа → вопрос серии. Ответу не доверяем: форма проверяется */
  private read(raw: unknown, s: Stream): Task | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const r = raw as Record<string, unknown>;
    const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
    const options = (Array.isArray(r.options) ? r.options : []).map(str);
    const correctIndex = typeof r.correct === 'number' ? r.correct : -1;
    if (options.length < 2 || options.length > 4 || options.includes('')) return null;
    if (new Set(options).size !== options.length) return null;
    if (!Number.isInteger(correctIndex) || options[correctIndex] === undefined) return null;
    const text = str(r.text);
    const display = str(r.display);
    const id = `ai-${this.epoch}-${++this.seq}`;
    if (s.kind === 'audio') {
      const audioText = str(r.audioText);
      if (!audioText || !text) return null;
      const q: Question = {
        id,
        prompt: typeset(display || text, 'ru'),
        promptLang: 'ru',
        instruction: typeset(text, 'ru'),
        options: options.map((o) => typeset(o, 'ru')),
        optionsLang: 'ru',
        correctIndex,
        format: 'audio',
        audioText,
      };
      return { q, source: audioText };
    }
    if (!display || !text) return null;
    // материал по-немецки; у заданий на перевод из своих наборов — русская фраза
    const promptLang = r.displayLang === 'ru' ? 'ru' : 'de';
    const q: Question = {
      id,
      prompt: typeset(display, promptLang),
      promptLang,
      instruction: typeset(text, 'ru'),
      options: options.map((o) => typeset(o, 'de')),
      optionsLang: 'de',
      correctIndex,
      ...(str(r.format) ? { format: str(r.format) } : {}),
      ...(s.topic ? { topic: s.topic } : {}),
    };
    return { q, source: display };
  }
}

function streamsOf(cfg: QuizConfig): Stream[] {
  const make = (kind: Stream['kind'], topic: string | null, wortstellung = false): Stream => ({
    key: kind === 'audio' ? 'audio' : `${topic}${wortstellung ? ':wortstellung' : ''}`,
    kind,
    topic,
    wortstellung,
    vocab: topic !== null && isVocabTopic(topic),
    pool: [],
    busy: false,
    failures: 0,
    retryAt: 0,
    used: [],
    dead: false,
  });
  const streams = cfg.grammarTopics.map((t) => make('grammar', t));
  // порядок слов — на материале первой грамматической темы: у наборов слов его нет
  const grammar = cfg.grammarTopics.find((t) => !isVocabTopic(t));
  if (cfg.wortstellung && grammar) streams.push(make('grammar', grammar, true));
  if (cfg.listening) streams.push(make('audio', null));
  return streams;
}
