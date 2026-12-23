/** Источник вопросов — общий для серии: игра не знает, откуда они берутся (план 12) */
export type Lang = 'de' | 'ru';

export interface Question {
  id: string;
  /** текст задания; у заданий генератора — немецкий материал */
  prompt: string;
  promptLang: Lang;
  /**
   * Короткая инструкция по-русски над материалом: «Соедини два предложения в одно». Есть только у
   * заданий генератора — вопрос банка говорит сам за себя.
   */
  instruction?: string;
  /** 2–4 варианта. У заданий генератора всегда четыре, часто — целыми предложениями */
  options: string[];
  optionsLang: Lang;
  correctIndex: number;
  /** формат из каталога генератора: satzvarianten, umformung, dialog… */
  format?: string;
  /** тема, по которой задание создано */
  topic?: string;
  /** аудирование: немецкая фраза звучит, на экране её нет */
  audioText?: string;
}

/**
 * Два вида вопросов: короткий из банка — слово или артикль — и задание генератора с целыми
 * предложениями. Читаются они за разное время, поэтому у каждого свой темп и своя раскладка.
 */
export type QuestionKind = 'bank' | 'task';
export const kindOf = (q: Question): QuestionKind => (q.instruction ? 'task' : 'bank');

export interface QuestionProvider {
  next(): Promise<Question>;
  report(r: { id: string; correct: boolean; timeMs: number }): void;
}
