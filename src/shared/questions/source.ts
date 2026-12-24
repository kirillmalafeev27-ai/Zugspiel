import { AiQuestionProvider } from './AiQuestionProvider';
import { LocalBankProvider } from './LocalBankProvider';
import bank from './bank.de.json';
import { claudeApi, claudeBridge } from './claudeApi';
import { httpApi } from './quizApi';
import type { Question, QuestionProvider } from './types';

/** Только встроенный банк: ни сервера, ни сети */
export const bankQuestions = (): QuestionProvider => new LocalBankProvider(bank as Question[]);

/**
 * Вопросы игры: задания от ИИ по темам, которые выбрал ученик, а пока их нет — встроенный банк. На
 * странице-артефакте задания сочиняет сам Claude, на обычном сайте — сервер игры (server/).
 */
export function quizQuestions(): QuestionProvider {
  const bridge = claudeBridge();
  return new AiQuestionProvider({ api: bridge ? claudeApi(bridge) : httpApi(), fallback: bankQuestions() });
}
