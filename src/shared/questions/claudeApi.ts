import { balance } from '../../config/balance';
import { QuizOffline, type AiStatus, type LiveVoice, type QuizApi } from './quizApi';

/**
 * Claude прямо на странице-артефакте (claude.ai): задания сочиняет он, а промпты, правила тем и
 * проверка ответа — те же, что на сервере. Отдельный хостинг и ключ не нужны. Запросы идут от имени
 * того, кто открыл страницу, и в счёт его лимитов: при первом claude.ai сам спрашивает разрешение.
 */
type Sample = (prompt: string, o: { cache: boolean }) => Promise<{ text: string; truncated: boolean }>;
interface Tts {
  speak(text: string, o: { language: string; rate?: number }): Promise<unknown>;
  stop(): Promise<void>;
}
interface Bridge {
  use(name: 'sample'): Promise<Sample | null>;
  use(name: 'tts'): Promise<Tts | null>;
}

/** Отказы, после которых спрашивать больше незачем */
const CLOSED = new Set([
  'not_granted',
  'sampling_disabled',
  'not_declared',
  'capability_disabled',
  'capability_removed',
  'session_expired',
]);
const codeOf = (e: unknown): string =>
  typeof e === 'object' && e !== null && 'code' in e ? String(e.code) : 'upstream_error';
/** Лимит самого игрока, а не «слишком часто»: раньше завтра он не вернётся */
const spent = (e: unknown): boolean =>
  typeof e === 'object' && e !== null && 'reason' in e && e.reason === 'usage_limit';

export const claudeBridge = (): Bridge | null => {
  const { claude } = window as { claude?: Partial<Bridge> };
  return typeof claude?.use === 'function' ? (claude as Bridge) : null;
};

/** Страница открыта в Claude, но даёт ли он себя спрашивать, выяснится чуть позже — в `status()` */
export function claudeApi(bridge: Bridge): QuizApi {
  const soon = <T>(name: string, asked: Promise<T | null>): Promise<T | null> =>
    Promise.race([
      asked.catch(() => null),
      new Promise<null>((r) => setTimeout(() => r(null), balance.ai.claudeProbeMs)),
    ]).then((x) => {
      if (!x) console.info(`Claude на этой странице не даёт «${name}»`);
      return x;
    });
  const sample = soon('sample', bridge.use('sample'));
  const tts = soon('tts', bridge.use('tts'));

  let why: AiStatus['why'];
  const ask = async (prompt: string): Promise<string> => {
    const claude = await sample;
    if (!claude) throw new QuizOffline('Claude на этой странице недоступен', false);
    try {
      // без `cache: false` тот же запрос пять минут возвращал бы прежний ответ, даже если в нём брак
      const { text } = await claude(prompt, { cache: false });
      why = undefined;
      return text;
    } catch (e) {
      const code = codeOf(e);
      if (spent(e)) why = 'limit';
      else if (CLOSED.has(code)) why = 'denied';
      else throw new Error(`Claude: ${code}`, { cause: e });
      throw new QuizOffline(`Claude: ${code}`, false);
    }
  };
  // правила и промпты весят десятки килобайт: грузим, только когда есть кого спросить
  const service = async () => {
    const { QuizService } = await import('../../../server/api.ts');
    const quiet = { log: () => undefined, warn: () => undefined };
    // второй взгляд — одним запросом: они идут в счёт лимитов игрока, и сразу их можно не больше двух
    return new QuizService({
      env: {},
      ask,
      log: import.meta.env.DEV ? console : quiet,
      reviewAtOnce: Infinity,
    });
  };
  let engine: ReturnType<typeof service> | null = null;

  const voice: LiveVoice = {
    async say(text) {
      const t = await tts;
      if (!t) return 'failed';
      try {
        await t.speak(text, { language: 'de-DE' });
        return 'spoken';
      } catch (e) {
        const how = { not_granted: 'refused', no_gesture: 'tap', stopped: 'spoken' } as const;
        return how[codeOf(e) as keyof typeof how] ?? 'failed';
      }
    },
    stop: () => void tts.then((t) => t?.stop()).catch(() => undefined),
  };

  return {
    // запрос к Claude — только в ответ на действие: игрок выбрал темы, нажал «Играть» или отвечает
    eager: false,
    parallel: balance.ai.claudeParallel,
    patienceMs: balance.ai.firstWaitClaudeMs,
    status: async () =>
      (await sample) ? { by: 'claude', ready: !why, ...(why ? { why } : {}) } : { by: null, ready: false },
    async generate({ kind, ...request }) {
      const quiz = await (engine ??= service());
      const { questions } =
        kind === 'audio' ? await quiz.generateAudioQuestions(request) : await quiz.generateQuestions(request);
      return questions;
    },
    voice,
  };
}
