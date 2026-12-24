import type { Pace } from '../shared/pace';
import { hasTopics, type TopicQuestions } from '../shared/questions/AiQuestionProvider';
import { QuestionFeed } from '../shared/questions/QuestionFeed';
import { sanitizeQuizConfig, type QuizConfig } from '../shared/questions/topics';
import { kindOf, type Question, type QuestionKind, type QuestionProvider } from '../shared/questions/types';
import { isRecord, readJson, type Storage } from '../shared/storage';
import { Paces } from './pacing';

const KEY = 'quiz';

/** Вопросы глазами игры: что выбрал ученик, что ждёт на очереди и какой темп под это нужен */
export class Quiz {
  readonly feed: QuestionFeed;
  /** null — у источника нет выбора тем: вопросы только из банка */
  readonly topics: TopicQuestions | null;
  readonly paces: Paces;
  private saved: { chosen: boolean; config: QuizConfig | null };
  /** на каких вопросах шёл прошлый раунд: на такие же и сделан последний заказ */
  private last: QuestionKind | null = null;

  constructor(
    source: QuestionProvider,
    private readonly own: Storage,
    series: Storage,
  ) {
    this.feed = new QuestionFeed(source);
    this.topics = hasTopics(source) ? source : null;
    this.paces = new Paces(series);
    const { chosen, config } = readJson<Record<string, unknown>>(own, KEY, {}, isRecord);
    this.saved = { chosen: chosen === true, config: sanitizeQuizConfig(config) };
    if (this.saved.config) this.topics?.configure(this.saved.config);
  }

  /** Ученик уже решил, какие вопросы ему нужны, — пусть и встроенные */
  get chosen(): boolean {
    return this.saved.chosen;
  }
  /** null — встроенный набор */
  get config(): QuizConfig | null {
    return this.topics ? this.saved.config : null;
  }

  choose(config: QuizConfig | null): void {
    const same = JSON.stringify(config) === JSON.stringify(this.saved.config);
    this.saved = { chosen: true, config };
    this.own.set(KEY, JSON.stringify(this.saved));
    // те же темы, и задания по ним ещё придут: готовые очереди не выбрасываем
    if (same && (config === null || this.topics?.expects === 'task')) return;
    this.topics?.configure(config);
    this.last = null;
    this.feed.drop();
    // задания готовятся, пока игрок ещё в меню
    if (config) void this.feed.prime();
  }

  /** Скоро раунд: заказать первый вопрос. Вернёт, какими вопросы будут, если генерация не подведёт */
  prepare(): QuestionKind {
    const { feed, topics } = this;
    topics?.setRound(null);
    const kind = topics?.expects ?? 'bank';
    // с прошлого раза мог остаться вопрос другого вида — или заказ на него
    const left = feed.ready ? kindOf(feed.ready) : this.last;
    if (left !== null && left !== kind) feed.drop();
    void feed.prime();
    return kind;
  }

  /** Раунд начинается: какой первый вопрос, таким он и будет до конца */
  open(): QuestionKind {
    const first = this.feed.ready;
    const kind = first ? kindOf(first) : 'bank';
    this.last = kind;
    this.topics?.setRound(kind);
    return kind;
  }

  /** Игрок не стал ждать заданий: раунд пойдёт на встроенных вопросах */
  skip(): void {
    this.topics?.setRound('bank');
  }

  pace(kind: QuestionKind): Pace {
    return this.paces.round(kind, this.config);
  }

  answered(q: Question, a: { correct: boolean; timeMs: number }): void {
    this.feed.report({ id: q.id, correct: a.correct, timeMs: a.timeMs });
    this.paces.add(kindOf(q), this.config, a.timeMs, a.correct);
  }
}
