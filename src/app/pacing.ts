import { balance } from '../config/balance';
import { PaceTracker, type Pace, type PaceRules } from '../shared/pace';
import { CEFR_LEVELS, isVocabTopic, type CefrLevel, type QuizConfig } from '../shared/questions/topics';
import type { QuestionKind } from '../shared/questions/types';
import type { Storage } from '../shared/storage';

/** Чей это темп: короткие вопросы, свои наборы слов или задания уровня A1–C1 */
export type PaceBook = 'bank' | 'vocab' | CefrLevel;

const T = balance.paceTask;
const rulesOf = (book: PaceBook): PaceRules =>
  book === 'bank'
    ? balance.pace
    : { ...T, tMedDefaultSec: book === 'vocab' ? T.tMedVocabSec : T.tMedByLevel[book] };
const keyOf = (book: PaceBook): string =>
  book === 'bank' ? PaceTracker.KEY : `${PaceTracker.KEY}:gen:${book}`;

/**
 * Темп по видам вопросов. С общим учётом первый раунд после смены вида был бы то пустым, то
 * непосильным: над словом игрок думает пять секунд, над предложением — двенадцать.
 */
export class Paces {
  private readonly books = new Map<PaceBook, PaceTracker>();

  constructor(private readonly storage: Storage) {}

  tracker(book: PaceBook): PaceTracker {
    let t = this.books.get(book);
    if (!t) this.books.set(book, (t = new PaceTracker(this.storage, rulesOf(book), keyOf(book))));
    return t;
  }

  /** В какой учёт идёт ответ на вопрос этого вида */
  bookOf(kind: QuestionKind, quiz: QuizConfig | null): PaceBook {
    if (kind === 'bank' || !quiz) return 'bank';
    // только наборы слов: их короткие задания от уровня не зависят
    if (!quiz.listening && quiz.grammarTopics.every(isVocabTopic)) return 'vocab';
    return quiz.level;
  }

  add(kind: QuestionKind, quiz: QuizConfig | null, timeMs: number, correct: boolean): void {
    this.tracker(this.bookOf(kind, quiz)).add(timeMs, correct);
  }

  /** Темп нового раунда. У заданий — с запасом на разброс времени */
  round(kind: QuestionKind, quiz: QuizConfig | null): Pace {
    const book = this.bookOf(kind, quiz);
    const { tMedSec, accuracy } = this.nearest(book).pace;
    return { tMedSec: book === 'bank' ? tMedSec : tMedSec * T.allowance, accuracy };
  }

  /**
   * Уровень, на котором ученик ещё не отвечал, берёт темп с ближайшего знакомого: это тот же
   * ученик и те же форматы, а значение по умолчанию — только догадка.
   */
  private nearest(book: PaceBook): PaceTracker {
    const own = this.tracker(book);
    if (own.known || book === 'bank' || book === 'vocab') return own;
    const at = CEFR_LEVELS.indexOf(book);
    const known = CEFR_LEVELS.map((level, i) => ({ t: this.tracker(level), far: Math.abs(i - at) }))
      .filter(({ t }) => t.known)
      .sort((a, b) => a.far - b.far);
    return known[0]?.t ?? own;
  }
}
