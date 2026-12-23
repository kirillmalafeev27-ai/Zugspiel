import type { Question, QuestionProvider } from './types';

/** Держит следующий вопрос наготове: пауза между вопросами — ноль (план 12.4) */
export class QuestionFeed {
  private ahead: Promise<Question>;

  constructor(private readonly source: QuestionProvider) {
    this.ahead = this.load();
  }

  take(): Promise<Question> {
    const now = this.ahead;
    this.ahead = now.then(
      () => this.load(),
      () => this.load(),
    );
    return now;
  }

  report(r: { id: string; correct: boolean; timeMs: number }): void {
    this.source.report(r);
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
