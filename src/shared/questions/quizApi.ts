import { balance } from '../../config/balance';
import type { CefrLevel } from './topics';

/** Кто сочиняет задания и что он сейчас умеет */
export interface AiStatus {
  /** сервер игры, Claude на странице-артефакте или никто */
  by: 'server' | 'claude' | null;
  /** модель подключена: задания по грамматике будут */
  ready: boolean;
  /** почему замолчал Claude: ему не разрешили отвечать или лимит исчерпан */
  why?: 'denied' | 'limit';
}

export interface QuizRequest {
  kind: 'grammar' | 'audio';
  level: CefrLevel;
  lexicalTopic: string | null;
  grammarTopic: string | null;
  isWortstellung: boolean;
  count: number;
  /** показанные недавно: модель их не повторит */
  exclude: string[];
}

/**
 * Источник заданий. Их два: сервер игры (`httpApi`) и Claude прямо на странице (`claudeApi`).
 * Правила тем, промпты и проверка ответа у обоих одни — server/generation/.
 */
export interface QuizApi {
  /** Можно ли сейчас ждать заданий */
  status(): Promise<AiStatus>;
  /** Блок заданий как есть: ответу не доверяем, форму проверяет AiQuestionProvider */
  generate(request: QuizRequest): Promise<unknown[]>;
  /** готовить задания, как только темы выбраны; иначе — когда игрок начал раунд */
  readonly eager: boolean;
  /** одновременных запросов */
  readonly parallel: number;
  /** сколько ждать первый вопрос раунда */
  readonly patienceMs: number;
  /** Запись немецкой фразы; null — озвучки здесь нет */
  speech?(text: string): Promise<ArrayBuffer | null>;
  /** Источник говорит сам, без записи */
  voice?: LiveVoice;
}

export interface LiveVoice {
  /** 'tap' — браузер ждёт жеста; 'refused' — игрок запретил озвучку: другим голосом говорить тоже нельзя */
  say(text: string): Promise<'spoken' | 'failed' | 'tap' | 'refused'>;
  stop(): void;
}

/** Генерации здесь нет, повторять незачем. `all` — нет и своих наборов слов: источник молчит совсем */
export class QuizOffline extends Error {
  constructor(
    message: string,
    readonly all: boolean,
  ) {
    super(message);
  }
}

/** API нет вовсе: игра лежит на простом хостинге */
const NO_API = new Set([404, 405, 501]);

/** Сервер игры (server/): адреса — относительно страницы, игра и API живут вместе */
export function httpApi(o: { baseUrl?: string; fetch?: typeof fetch } = {}): QuizApi {
  const call = o.fetch ?? ((input, init) => window.fetch(input, init));
  const url = (path: string): string =>
    o.baseUrl !== undefined ? o.baseUrl + path : new URL(path, document.baseURI).href;
  const post = async (path: string, body: unknown, timeoutMs: number): Promise<Response> => {
    const res = await call(url(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.ok) return res;
    const { error = '' } = (await res.json().catch(() => ({}))) as { error?: string };
    const text = `HTTP ${res.status}${error ? `: ${error}` : ''}`;
    if (NO_API.has(res.status)) throw new QuizOffline(text, true);
    if (res.status === 503) throw new QuizOffline(text, false);
    throw new Error(text);
  };

  let state: Promise<AiStatus> | null = null;
  let voiced = true;
  return {
    eager: true,
    parallel: Infinity,
    patienceMs: balance.ai.firstWaitMs,
    status: () =>
      (state ??= call(url('api/quiz/status'), { signal: AbortSignal.timeout(balance.ai.requestTimeoutMs) })
        .then(async (res): Promise<AiStatus> => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const r = (await res.json()) as { generationConfigured?: unknown } | null;
          return { by: 'server', ready: r?.generationConfigured === true };
        })
        .catch((): AiStatus => ({ by: null, ready: false }))),
    async generate({ kind, ...request }) {
      const path = kind === 'audio' ? 'api/generate-audio-questions' : 'api/generate-questions';
      const res = await post(path, request, balance.ai.requestTimeoutMs);
      const { questions } = (await res.json()) as { questions?: unknown };
      return Array.isArray(questions) ? questions : [];
    },
    async speech(text) {
      if (!voiced) return null;
      try {
        const res = await post('api/tts', { text }, balance.voice.requestTimeoutMs);
        return await res.arrayBuffer();
      } catch (e) {
        // ключа озвучки нет — больше не спрашиваем
        if (e instanceof QuizOffline) voiced = false;
        return null;
      }
    },
  };
}
