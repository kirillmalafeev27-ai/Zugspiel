import type { Question, QuestionProvider } from './types';

/**
 * Держит следующий вопрос наготове: пауза между вопросами — ноль (план 12.4). Первый запрос уходит
 * по `prime()`, дальше каждый взятый вопрос заказывает следующий.
 */
export class QuestionFeed {
  private ahead: Promise<Question> | null = null;
  private loaded: Question | null = null;
  /** растёт с каждой отменой: по нему заказ узнаёт, что он уже не нужен */
  private epoch = 0;
  /** Вопрос пришёл заранее — можно подготовить к нему озвучку */
  onLoad: (q: Question) => void = () => undefined;

  constructor(private readonly source: QuestionProvider) {}

  /** Следующий вопрос, если он уже здесь */
  get ready(): Question | null {
    return this.loaded;
  }

  /** Заказать вопрос, если он ещё не заказан. Ответ — когда он пришёл или стало ясно, что не придёт */
  prime(): Promise<void> {
    return this.ordered().then(
      () => undefined,
      () => undefined,
    );
  }

  take(): Promise<Question> {
    const now = this.ordered();
    this.order(now);
    return now;
  }

  /** Темы сменились: заказанный вопрос больше не нужен */
  drop(): void {
    this.epoch++;
    this.ahead = this.loaded = null;
  }

  report(r: { id: string; correct: boolean; timeMs: number }): void {
    this.source.report(r);
  }

  private ordered(): Promise<Question> {
    return this.ahead ?? this.order(Promise.resolve());
  }

  /** Неудачу заметит тот, кто придёт за вопросом; до тех пор она никого не тревожит */
  private order(after: Promise<unknown>): Promise<Question> {
    this.loaded = null;
    const { epoch } = this;
    // пока ждали прошлый вопрос, заказ могли отменить: лишний раз источник не трогаем
    const load = (): Promise<Question> =>
      epoch === this.epoch ? this.load() : Promise.reject(new Error('Вопрос отменён'));
    const question = after.then(load, load);
    this.ahead = question;
    question.then(
      (q) => {
        if (this.ahead !== question) return;
        this.loaded = q;
        this.onLoad(q);
      },
      () => undefined,
    );
    return question;
  }

  /** Источник может быть сетевым: одна неудача — ещё не конец раунда */
  private async load(tries = 3): Promise<Question> {
    for (let i = 1; ; i++) {
      try {
        return await this.source.next();
      } catch (e) {
        if (i >= tries) throw e;
        await new Promise((r) => setTimeout(r, 250 * i));
      }
    }
  }
}
