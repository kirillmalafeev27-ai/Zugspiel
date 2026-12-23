/** Источник вопросов — общий для серии: игра не знает, откуда они берутся (план 12) */
export type Lang = 'de' | 'ru';

export interface Question {
  id: string;
  /** текст задания */
  prompt: string;
  promptLang: Lang;
  /** 2–4 варианта */
  options: string[];
  optionsLang: Lang;
  correctIndex: number;
}

export interface QuestionProvider {
  next(): Promise<Question>;
  report(r: { id: string; correct: boolean; timeMs: number }): void;
}
