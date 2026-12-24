import { mountTrain } from './embed';
import { bankQuestions, quizQuestions } from './shared/questions/source';

const box = document.getElementById('game')!;
const q = new URLSearchParams(window.location.search);

if (import.meta.env.DEV && q.get('scene') === 'board') {
  // поле для теста читаемости (план 8.4) — только в dev-сборке
  void import('./app/board').then((m) => m.showBoard(box, q));
} else {
  const num = (key: string): number | undefined => (q.has(key) ? Number(q.get(key)) : undefined);
  box.replaceChildren();
  mountTrain(box, {
    // ?q=bank — только встроенные вопросы, без выбора тем
    questions: q.get('q') === 'bank' ? bankQuestions() : quizQuestions(),
    ...(q.has('level') ? { level: num('level')! } : {}),
    ...(import.meta.env.DEV ? { test: { seed: num('seed'), samples: num('samples') } } : {}),
  });
}
