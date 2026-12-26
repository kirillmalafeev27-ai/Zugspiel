import type { IncomingMessage, ServerResponse } from 'node:http';
import { type AiConfig, type Env, type FetchLike, HttpError, aiConfigFromEnv, requestAiText } from './ai.ts';
import { type AudioQuestion, buildAudioPrompt, parseAudioAnswer } from './generation/audioTasks.ts';
import { buildExercisePrompt, normalizeLevel } from './generation/exercisePrompt.ts';
import { type GeneratedQuestion, validateBatch } from './generation/exerciseValidation.ts';
import { resolveTopic } from './generation/grammarRules.ts';
import { repairAnswer, repairExercise } from './generation/repair.ts';
import { practiceFor, reviewOf } from './generation/review.ts';
import { parseTextExercises } from './generation/textFormat.ts';
import { TtsService, ttsConfigFromEnv } from './tts.ts';
import { type VocabQuestion, findVocabSet, pickVocabQuestions } from './vocab/vocabSets.ts';

/**
 * API вопросов (перенесено из Morskoy, quiz-generation.js): генерация заданий по грамматике,
 * задания на аудирование, озвучка, статус. Один обработчик в стиле connect работает и в
 * dev-сервере Vite (плагин в vite.config.ts), и в боевом сервере (server/index.ts).
 */

export interface Logger {
  log(...args: unknown[]): void;
  warn(...args: unknown[]): void;
}

export interface QuizApiOptions {
  env: Env;
  fetch?: FetchLike;
  log?: Logger;
  /** Случайность выбора и перемешивания (для тестов). */
  random?: () => number;
  /**
   * Кто отвечает на промпт. По умолчанию — AI Tunnel по ключу из окружения. На странице-артефакте
   * движок работает прямо в браузере, и отвечает Claude (src/shared/questions/claudeApi.ts).
   */
  ask?: (prompt: string, maxTokens: number) => Promise<string>;
  /** Сколько заданий решать заново одним запросом; части идут одновременно, так быстрее. */
  reviewAtOnce?: number;
}

/** Сколько лишних заданий держать про запас на один ключ (тема × уровень × лексика). */
const POOL_LIMIT = 60;
const MAX_EXCLUDE = 30;
const MAX_TEXT = 300;
const MAX_LEXICAL = 80;
/** Сколько заданий просить сверх нужного. */
const SPARE = 6;
/** Второй взгляд — подстраховка: если он затянулся, задания уходят в игру без него. */
const REVIEW_WAIT_MS = 60_000;

export interface GenerateRequest {
  level?: unknown;
  lexicalTopic?: unknown;
  grammarTopic?: unknown;
  isWortstellung?: unknown;
  count?: unknown;
  exclude?: unknown;
}

function clampCount(count: unknown): number {
  return Math.max(1, Math.min(20, Number(count) || 10));
}

/** Строки из клиента — только строки, без переводов строк и разумной длины. */
function cleanList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((x): x is string => typeof x === 'string')
    .map((x) => x.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT))
    .filter(Boolean)
    .slice(-MAX_EXCLUDE);
}

function cleanLexical(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') throw new HttpError(400, 'lexicalTopic must be a string');
  const text = value.replace(/\s+/g, ' ').trim();
  if (text.length > MAX_LEXICAL) throw new HttpError(400, 'lexicalTopic is too long');
  return text || null;
}

/** Начало ответа модели для журнала: одной строкой, без лишнего. */
function snippet(text: string, max = 600): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

function within<T>(ms: number, job: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${Math.round(ms / 1000)} s`)), ms);
  });
  return Promise.race([job, late]).finally(() => clearTimeout(timer));
}

export class QuizService {
  readonly ai: AiConfig;
  readonly tts: TtsService;
  private readonly fetchImpl: FetchLike;
  private readonly logger: Logger;
  private readonly random: () => number;
  private readonly ask: (prompt: string, maxTokens: number) => Promise<string>;
  private readonly reviewAtOnce: number;
  private readonly questionPool = new Map<string, GeneratedQuestion[]>();
  private readonly audioPool = new Map<string, AudioQuestion[]>();
  /** Идущие генерации по ключу пула: один платный вызов на ключ одновременно. */
  private readonly inflight = new Map<string, Promise<void>>();

  constructor(opts: QuizApiOptions) {
    this.ai = aiConfigFromEnv(opts.env);
    this.fetchImpl = opts.fetch ?? fetch;
    this.tts = new TtsService(ttsConfigFromEnv(opts.env), this.fetchImpl);
    this.logger = opts.log ?? console;
    this.random = opts.random ?? Math.random;
    this.reviewAtOnce = opts.reviewAtOnce ?? 5;
    this.ask = opts.ask ?? ((prompt, maxTokens) => requestAiText(this.ai, prompt, maxTokens, this.fetchImpl));
  }

  status() {
    return {
      ok: true,
      generationConfigured: Boolean(this.ai.key),
      ttsConfigured: this.tts.configured,
      models: this.ai.models,
    };
  }

  /** Блок заданий по грамматической теме или по своему набору слов. */
  async generateQuestions(
    body: GenerateRequest,
    alive: () => boolean = () => true,
  ): Promise<{ questions: (GeneratedQuestion | VocabQuestion)[] }> {
    const { level, grammarTopic } = body;
    if (!level || !grammarTopic) throw new HttpError(400, 'level and grammarTopic are required');
    // Свой набор слов: задания написаны заранее, модель не нужна (и ключ генерации тоже).
    const vocab = findVocabSet(grammarTopic);
    if (vocab) {
      return {
        questions: pickVocabQuestions(vocab, clampCount(body.count), cleanList(body.exclude), this.random),
      };
    }
    // В отличие от Morskoy, тема обязана быть из каталога: иначе API становится бесплатным
    // доступом к модели с любым текстом в промпте.
    const topic = resolveTopic(grammarTopic);
    if (!topic) throw new HttpError(400, 'unknown grammarTopic');
    const lexicalTopic = cleanLexical(body.lexicalTopic);
    const isWortstellung = Boolean(body.isWortstellung);
    const questionsCount = clampCount(body.count);
    const levelKey = normalizeLevel(level);

    const cacheKey = `${levelKey}:${topic}:${lexicalTopic || ''}:${isWortstellung ? 'w' : 'g'}`;
    const exclude = cleanList(body.exclude);
    const label = `${topic} ${levelKey}${isWortstellung ? ' Wortstellung' : ''}`;

    const questions = await this.takeOrGenerate(
      this.questionPool,
      cacheKey,
      questionsCount,
      alive,
      async () => {
        // Просим больше, чем нужно: проверка и второй взгляд регулярно отсеивают отдельные задания.
        const requestCount = Math.min(20, questionsCount + SPARE);
        const prompt = buildExercisePrompt({
          level: levelKey,
          lexicalTopic,
          grammarTopic: topic,
          isWortstellung,
          count: requestCount,
          exclude,
          notes: practiceFor(topic),
          output: 'text',
        });
        const text = await this.askModel(label, prompt, 8192);
        const parsed = parseTextExercises(repairAnswer(text), requestCount).map(repairExercise);
        const batch = validateBatch(parsed, {
          grammarTopic: topic,
          isWortstellung,
          count: questionsCount,
          exclude,
        });

        this.logger.log(
          `[${label}] ${parsed.length} Aufgaben erkannt, ${batch.questions.length} übernommen`,
          batch.questions.length ? batch.formatCounts : '',
        );
        if (batch.rejected.length) this.logger.warn(`[${label}] aussortiert: ${batch.rejected.join('; ')}`);
        // Ничего не разобрано — значит, модель отошла от формата: начало ответа показывает, как.
        if (!parsed.length) this.logger.warn(`[${label}] Antwort nicht lesbar: ${snippet(text)}`);

        if (!batch.questions.length) {
          throw new HttpError(
            502,
            'No valid questions in LLM response',
            // Начало нечитаемого ответа — прямо в ответе API: по нему видно, как модель
            // отошла от формата, без поиска в журнале сервиса.
            batch.rejected.slice(0, 5).join('; ') || `Antwort ließ sich nicht parsen: ${snippet(text, 1500)}`,
          );
        }
        const clear = await this.review(label, topic, batch.questions);
        if (!clear.length) throw new HttpError(502, 'No unambiguous questions in LLM response');
        return clear;
      },
    );
    return { questions };
  }

  /**
   * Взять задания из пула, а если их мало — сгенерировать. Вызов модели платный, поэтому:
   * - пока по ключу идёт генерация, повторный запрос (игра не дождалась и спросила снова) ждёт
   *   её, а не платит за вторую;
   * - всё сгенерированное сначала ложится в пул: если игра ушла, не дождавшись, задания
   *   достанутся следующему запросу бесплатно.
   */
  private async takeOrGenerate<T>(
    pools: Map<string, T[]>,
    key: string,
    count: number,
    alive: () => boolean,
    generate: () => Promise<T[]>,
  ): Promise<T[]> {
    const ready = pools.get(key);
    if (ready && ready.length >= count) return ready.splice(0, count);

    let job = this.inflight.get(key);
    if (!job) {
      job = generate()
        .then((items) => {
          const pool = pools.get(key) ?? [];
          pool.push(...items);
          pools.set(key, pool.slice(-POOL_LIMIT));
        })
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, job);
    }
    await job;

    // Игра закрыла соединение — задания остаются в пуле до следующего запроса.
    if (!alive()) return [];
    const pool = pools.get(key) ?? [];
    if (!pool.length) throw new HttpError(502, 'No valid questions in LLM response');
    return pool.splice(0, count);
  }

  /**
   * Запрос к модели с записью в журнал: сколько ждали и чем кончилось. Каждый вызов стоит денег,
   * поэтому по журналу сервиса должно быть видно, что стало с каждым ответом.
   */
  private async askModel(label: string, prompt: string, maxTokens: number): Promise<string> {
    const started = Date.now();
    const seconds = () => ((Date.now() - started) / 1000).toFixed(1);
    try {
      const text = await this.ask(prompt, maxTokens);
      this.logger.log(`[${label}] KI-Antwort nach ${seconds()} s, ${text.length} Zeichen`);
      return text;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`[${label}] KI-Fehler nach ${seconds()} s: ${message}`);
      throw error;
    }
  }

  /**
   * Второй взгляд: модель решает задания заново, не видя ключа, и отсеиваются те, где верный вариант
   * не один или не тот. Если проверка сорвалась, задания уходят как есть: игра важнее.
   */
  private async review(
    label: string,
    topic: string,
    tasks: GeneratedQuestion[],
  ): Promise<GeneratedQuestion[]> {
    if (!this.ai.review) return tasks;
    const parts: GeneratedQuestion[][] = [];
    for (let i = 0; i < tasks.length; i += this.reviewAtOnce)
      parts.push(tasks.slice(i, i + this.reviewAtOnce));

    const checked = await Promise.all(
      parts.map(async (part) => {
        const { prompt, read } = reviewOf(part, topic, this.random);
        const answer = await within(REVIEW_WAIT_MS, this.askModel(`${label} Gegenprobe`, prompt, 4096)).catch(
          () => null,
        );
        const verdicts = answer === null ? null : read(answer);
        if (!verdicts) {
          this.logger.warn(`[${label}] ${part.length} Aufgaben ohne Gegenprobe`);
          return part;
        }
        return part.filter((task, i) => {
          const flaw = verdicts[i];
          if (flaw)
            this.logger.warn(
              `[${label}] verworfen: ${snippet(task.display, 160)} → „${task.options[task.correct]}“; ${flaw}`,
            );
          return !flaw;
        });
      }),
    );
    const clear = checked.flat();
    this.logger.log(`[${label}] Gegenprobe: ${clear.length} von ${tasks.length} Aufgaben eindeutig`);
    return clear;
  }

  /** Блок заданий на аудирование. */
  async generateAudioQuestions(
    body: GenerateRequest,
    alive: () => boolean = () => true,
  ): Promise<{ questions: AudioQuestion[] }> {
    if (!body.level) throw new HttpError(400, 'level is required');
    const level = normalizeLevel(body.level);
    const lexicalTopic = cleanLexical(body.lexicalTopic);
    const questionsCount = clampCount(body.count);
    const cacheKey = `audio:${level}:${lexicalTopic || ''}`;
    const exclude = cleanList(body.exclude);
    const label = `Hörverstehen ${level}`;

    const questions = await this.takeOrGenerate(this.audioPool, cacheKey, questionsCount, alive, async () => {
      const wanted = Math.max(questionsCount, 10);
      const prompt = buildAudioPrompt({ level, lexicalTopic, questionsCount: wanted, exclude });
      const text = await this.askModel(label, prompt, 4096);
      const valid = parseAudioAnswer(text, wanted, level, lexicalTopic);
      this.logger.log(`[${label}] ${valid.length} Aufgaben übernommen`);
      if (!valid.length) {
        this.logger.warn(`[${label}] Antwort nicht lesbar: ${snippet(text)}`);
        throw new HttpError(502, 'No valid audio questions in LLM response');
      }
      return valid;
    });
    return { questions };
  }
}

// ───────────────────────────── HTTP ─────────────────────────────

export type Next = (error?: unknown) => void;
export type Handler = (req: IncomingMessage, res: ServerResponse, next?: Next) => void;

const BODY_LIMIT = 1_000_000;

async function readJson(req: IncomingMessage): Promise<GenerateRequest> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw new HttpError(413, 'request body is too large');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' ? (value as GenerateRequest) : {};
  } catch {
    throw new HttpError(400, 'invalid JSON');
  }
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', Buffer.byteLength(data));
  res.end(data);
}

function sendError(res: ServerResponse, error: unknown, fallback: string): void {
  const status = error instanceof HttpError ? error.statusCode : 502;
  const message = error instanceof Error && error.message ? error.message : fallback;
  const detail = error instanceof HttpError ? error.detail : undefined;
  sendJson(res, status, detail ? { error: message, detail } : { error: message });
}

/** Ждёт ли ещё игра ответа: соединение закрылось раньше, чем мы ответили, — не ждёт. */
function clientAlive(res: ServerResponse): () => boolean {
  let gone = false;
  res.on('close', () => {
    if (!res.writableFinished) gone = true;
  });
  return () => !gone;
}

/** Обработчик маршрутов API. Всё, что не API, уходит дальше в next(). */
export function createQuizHandler(service: QuizService): Handler {
  const routes: Record<
    string,
    { method: 'GET' | 'POST'; run: (req: IncomingMessage, res: ServerResponse) => Promise<void> }
  > = {
    '/healthz': {
      method: 'GET',
      run: async (_req, res) => sendJson(res, 200, { ok: true }),
    },
    '/api/quiz/status': {
      method: 'GET',
      run: async (_req, res) => sendJson(res, 200, service.status()),
    },
    '/api/generate-questions': {
      method: 'POST',
      run: async (req, res) => {
        try {
          sendJson(res, 200, await service.generateQuestions(await readJson(req), clientAlive(res)));
        } catch (error) {
          sendError(res, error, 'Failed to generate questions');
        }
      },
    },
    '/api/generate-audio-questions': {
      method: 'POST',
      run: async (req, res) => {
        try {
          sendJson(res, 200, await service.generateAudioQuestions(await readJson(req), clientAlive(res)));
        } catch (error) {
          sendError(res, error, 'Failed to generate audio questions');
        }
      },
    },
    '/api/tts': {
      method: 'POST',
      run: async (req, res) => {
        try {
          const body = (await readJson(req)) as { text?: unknown };
          const audio = await service.tts.speak(body.text);
          res.statusCode = 200;
          res.setHeader('Content-Type', audio.contentType);
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          res.setHeader('X-TTS-Cache', audio.cached ? 'HIT' : 'MISS');
          res.setHeader('Content-Length', audio.buffer.length);
          res.end(audio.buffer);
        } catch (error) {
          sendError(res, error, 'ElevenLabs TTS request failed');
        }
      },
    },
  };

  return (req, res, next) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    const route = routes[path];
    if (!route) {
      if (path.startsWith('/api/')) return sendJson(res, 404, { error: 'not found' });
      if (next) return next();
      return sendJson(res, 404, { error: 'not found' });
    }
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    if (method !== route.method) {
      res.setHeader('Allow', route.method);
      return sendJson(res, 405, { error: 'method not allowed' });
    }
    route.run(req, res).catch((error: unknown) => {
      if (!res.headersSent) sendError(res, error, 'internal error');
      else res.end();
    });
  };
}
