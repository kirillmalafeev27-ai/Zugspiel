/**
 * Клиент ИИ (перенесено из Morskoy, quiz-generation.js): OpenAI-совместимый /chat/completions
 * через AI Tunnel. Модели перебираются по порядку, пока одна не ответит.
 */

export type Env = Record<string, string | undefined>;

export const DEFAULT_MODELS = 'gpt-6-luna,gpt-5.2,gpt-5,gpt-5-mini,gpt-4o,gpt-4o-mini';

export interface AiConfig {
  key: string;
  baseUrl: string;
  models: string[];
  /** Сколько ждать ответа одной модели, мс. */
  timeoutMs: number;
  /**
   * Глубина рассуждения для рассуждающих моделей (reasoning_effort); null — не передавать.
   * Без него gpt-5/gpt-6 рассуждают до предела токенов: ответ идёт дольше таймаута и стоит
   * как 8192 токена, а до игры не доходит.
   */
  reasoningEffort: string | null;
  /** Решать ли готовые задания заново, чтобы отсеять неверные и двойные ответы (review.ts). */
  review: boolean;
}

export function aiConfigFromEnv(env: Env): AiConfig {
  const key = env.AITUNNEL_API_KEY || env.OPENAI_API_KEY || '';
  let baseUrl: string;
  if (env.AI_BASE_URL) baseUrl = env.AI_BASE_URL.replace(/\/$/, '');
  else if (env.OPENAI_BASE_URL) baseUrl = env.OPENAI_BASE_URL.replace(/\/$/, '');
  else baseUrl = env.AITUNNEL_API_KEY ? 'https://api.aitunnel.ru/v1' : 'https://api.openai.com/v1';
  // AI_MODELS — общее имя, как в see-escape и «Сокровищнице» (оно и задано в Northflank);
  // AITUNNEL_MODELS — прежнее имя из Morskoy.
  const models = (
    env.AI_MODELS ||
    env.AITUNNEL_MODELS ||
    env.OPENAI_MODELS ||
    env.AI_MODEL ||
    env.AITUNNEL_MODEL ||
    env.OPENAI_MODEL ||
    DEFAULT_MODELS
  )
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean);
  const timeoutMs = Number(env.AI_TIMEOUT_MS) > 0 ? Number(env.AI_TIMEOUT_MS) : 120_000;
  const effort = (env.AI_REASONING_EFFORT ?? 'low').trim().toLowerCase();
  const reasoningEffort = effort && effort !== 'off' ? effort : null;
  const review = (env.AI_REVIEW ?? '').trim().toLowerCase() !== 'off';
  return { key, baseUrl, models, timeoutMs, reasoningEffort, review };
}

/** Ошибка с HTTP-кодом для ответа клиенту. */
export class HttpError extends Error {
  readonly statusCode: number;
  /** Подробности для клиента (например, почему отсеяны задания). */
  detail?: string;

  constructor(statusCode: number, message: string, detail?: string) {
    super(message);
    this.statusCode = statusCode;
    this.detail = detail;
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Запросить текст у модели. Без ключа — 503.
 *
 * Следующая модель из списка пробуется, только если эта отказала сразу (HTTP-ошибка: модели нет,
 * сервис недоступен) — такой отказ не тарифицируется. Если же модель приняла запрос, AI Tunnel
 * берёт деньги за всё, что она сгенерировала, даже когда мы не дождались ответа. Поэтому на
 * таймауте, обрыве и пустом ответе перебор останавливается: следующая модель стоила бы ещё
 * столько же (в Morskoy так за один запрос уходило пять платных вызовов подряд).
 */
export async function requestAiText(
  config: AiConfig,
  prompt: string,
  maxTokens: number,
  fetchImpl: FetchLike = fetch,
  systemPrompt = '',
): Promise<string> {
  if (!config.key) throw new HttpError(503, 'AITUNNEL_API_KEY is not configured');

  const errors: string[] = [];
  for (const model of config.models) {
    // Рассуждающие модели (gpt-5, o-серия) у OpenAI не принимают max_tokens и просят
    // max_completion_tokens; старые (gpt-4o) не знают reasoning_effort. На такой отказ (400, не
    // тарифицируется) та же модель повторяется без лишнего поля, а не уступает следующей.
    let tokenField: 'max_tokens' | 'max_completion_tokens' = 'max_tokens';
    let effort = config.reasoningEffort;
    for (;;) {
      let response: Response;
      let bodyText: string;
      try {
        response = await fetchImpl(`${config.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.key}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            [tokenField]: maxTokens,
            ...(effort ? { reasoning_effort: effort } : {}),
            messages: [
              ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
              { role: 'user', content: prompt },
            ],
          }),
          signal: AbortSignal.timeout(config.timeoutMs),
        });
        bodyText = await response.text();
      } catch (error) {
        const timedOut = error instanceof Error && error.name === 'TimeoutError';
        const reason = timedOut
          ? `no answer within ${Math.round(config.timeoutMs / 1000)} s`
          : error instanceof Error
            ? error.message
            : String(error);
        throw new HttpError(504, `AI Tunnel: ${model}: ${reason}`, errors.join(' | ') || undefined);
      }

      if (!response.ok) {
        if (response.status === 400) {
          if (tokenField === 'max_tokens' && /max_completion_tokens/.test(bodyText)) {
            tokenField = 'max_completion_tokens';
            continue;
          }
          if (effort && /reasoning/i.test(bodyText)) {
            effort = null;
            continue;
          }
        }
        errors.push(`${model}: HTTP ${response.status} ${bodyText.slice(0, 220)}`);
        break;
      }

      let data: { choices?: { message?: { content?: string }; finish_reason?: string }[] };
      try {
        data = JSON.parse(bodyText) as typeof data;
      } catch {
        throw new HttpError(502, `AI Tunnel: ${model}: answer is not JSON`, bodyText.slice(0, 220));
      }
      const choice = data.choices?.[0];
      const content = choice?.message?.content;
      if (content && content.trim()) return content.trim();
      throw new HttpError(
        502,
        `AI Tunnel: ${model}: empty response (finish_reason: ${choice?.finish_reason ?? '?'})`,
      );
    }
  }

  throw new HttpError(502, `AI Tunnel: all models failed: ${errors.join(' | ')}`);
}
