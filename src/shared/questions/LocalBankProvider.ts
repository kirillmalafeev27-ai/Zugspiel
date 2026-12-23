import { balance } from '../../config/balance';
import { randInt, shuffle, type Rng } from '../../core/rng';
import type { Question, QuestionProvider } from './types';

/**
 * Банк вопросов для автономной игры и разработки. Вопрос не повторяется раньше чем через
 * `noRepeatWithin` показов; тот, на который ответили неверно, возвращается через 4–6 вопросов.
 */
export class LocalBankProvider implements QuestionProvider {
  private readonly recent: string[] = [];
  private readonly retries: { id: string; in: number }[] = [];
  private deck: string[] = [];
  private readonly byId: Map<string, Question>;

  constructor(
    bank: readonly Question[],
    private readonly rng: Rng = Math.random,
  ) {
    this.byId = new Map(bank.map((q) => [q.id, q]));
    if (this.byId.size < bank.length) throw new Error('В банке вопросов повторяются id');
  }

  next(): Promise<Question> {
    const id = this.dueRetry() ?? this.draw();
    this.recent.push(id);
    if (this.recent.length > balance.question.noRepeatWithin) this.recent.shift();
    return Promise.resolve(mix(this.byId.get(id)!, this.rng));
  }

  report({ id, correct }: { id: string; correct: boolean; timeMs: number }): void {
    if (correct || !this.byId.has(id) || this.retries.some((r) => r.id === id)) return;
    const { retryAfterMin, retryAfterMax } = balance.question;
    this.retries.push({ id, in: randInt(this.rng, retryAfterMin, retryAfterMax) });
  }

  /** Вопрос, чья очередь вернуться. Счётчик тикает на каждом показе. */
  private dueRetry(): string | null {
    for (const r of this.retries) r.in--;
    const i = this.retries.findIndex((r) => r.in <= 0);
    return i < 0 ? null : this.retries.splice(i, 1)[0]!.id;
  }

  private draw(): string {
    const fresh = (id: string): boolean =>
      !this.recent.includes(id) && !this.retries.some((r) => r.id === id);
    for (let attempt = 0; attempt < 2; attempt++) {
      const i = this.deck.findIndex(fresh);
      if (i >= 0) return this.deck.splice(i, 1)[0]!;
      this.deck = shuffle(this.rng, [...this.byId.keys()]);
    }
    // банк меньше окна повторов — берём тот, что показывали давнее всех
    return this.recent[0] ?? this.deck.shift()!;
  }
}

/** Перемешать варианты, не потеряв верный */
export function mix(q: Question, rng: Rng): Question {
  const order = shuffle(
    rng,
    q.options.map((_, i) => i),
  );
  return { ...q, options: order.map((i) => q.options[i]!), correctIndex: order.indexOf(q.correctIndex) };
}
