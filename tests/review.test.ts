import { describe, expect, it } from 'vitest';
import { aiConfigFromEnv } from '../server/ai.ts';
import { QuizService } from '../server/api.ts';
import { GRAMMAR_RULES } from '../server/generation/grammarRules.ts';
import { buildExercisePrompt } from '../server/generation/exercisePrompt.ts';
import { type GeneratedQuestion, validateQuestion } from '../server/generation/exerciseValidation.ts';
import { repairAnswer, repairExercise } from '../server/generation/repair.ts';
import { practiceFor, reviewOf } from '../server/generation/review.ts';
import { type ParsedExercise, parseTextExercises } from '../server/generation/textFormat.ts';

/** Примеры — из ответов настоящей модели (декабрь 2026), на которых и нашлись эти ошибки. */
const raw = (format: string, display: string, options: string[], correct = 0): ParsedExercise => ({
  format,
  text: 'Выбери правильный вариант.',
  display,
  options,
  correct,
  correctAnswer: options[correct]!,
});

describe('починка задания', () => {
  it('«найди ошибку» в уже исправленном предложении получает предложение с ошибкой', () => {
    const task = raw('fehlerkorrektur', 'Am Samstag hat meine Tante ihre Freunde besucht.', [
      'Am Samstag hat meine Tante ihre Freunde gebesucht.',
      'Am Samstag ist meine Tante ihre Freunde besucht.',
      'Am Samstag hat meine Tante ihre Freunde besucht.',
      'Am Samstag ist meine Tante ihre Freunde gebesucht.',
    ]);
    const fixed = repairExercise({ ...task, correct: 2, correctAnswer: task.options[2]! });
    expect(fixed.display).toBe('Am Samstag hat meine Tante ihre Freunde gebesucht.');
    expect(fixed.correct).toBe(2);
    // ошибка на месте — трогать нечего
    expect(repairExercise({ ...task, correct: 1, correctAnswer: task.options[1]! }).display).toBe(
      task.display,
    );
  });

  it('слова из верного варианта не повторяются за пропуском', () => {
    const options = [
      'ist gerade am Gleis angekommen',
      'hat gerade am Gleis angekommen',
      'ist gerade am Gleis angekommt',
      'hat gerade am Gleis angekommt',
    ];
    const bahn = '— Ist die Bahn schon da? — Ja, sie ___ gerade am Gleis angekommen.';
    expect(repairExercise(raw('bedeutung', bahn, options)).display).toBe(
      '— Ist die Bahn schon da? — Ja, sie ___.',
    );
    const lisa = '— Wo war Lisa? — Sie ___ früh, denn sie war sehr müde.';
    expect(repairExercise(raw('bedeutung', lisa, ['ist früh eingeschlafen', 'a', 'b', 'c'])).display).toBe(
      '— Wo war Lisa? — Sie ___, denn sie war sehr müde.',
    );
    // «in der Mitte der Stadt» — не повтор, и два пропуска не трогаются
    for (const display of ['Das Museum liegt ___ der Stadt.', 'Er (1) ___ der Stadt (2) ___ der Mitte.'])
      expect(repairExercise(raw('luecke', display, ['in der Mitte', 'a', 'b', 'c'])).display).toBe(display);
  });

  it('русское указание переходит в инструкцию, пометка и смесь языков отбрасываются', () => {
    const pair = '"Mila hat starke Kopfschmerzen." + "Sie bleibt heute zu Hause."';
    const options = ['a', 'b', 'c', 'd'];
    const of = (lead: string) => repairExercise(raw('verbindung', `${lead}: ${pair}`, options));
    expect(of('Соедини с deshalb')).toMatchObject({ text: 'Соедини с deshalb.', display: pair });
    expect(of('Задача: Соедини с deshalb')).toMatchObject({ text: 'Соедини с deshalb.', display: pair });
    expect(of('Verbinde mit относительным предложением')).toMatchObject({
      text: 'Выбери правильный вариант.',
      display: pair,
    });
    // название раздела повторилось в самом материале
    for (const label of ['', 'Auf Aufgabe: ', 'Aufgabe: '])
      expect(of(`${label}Verbinde mit einem Relativsatz`).display).toBe(
        `Verbinde mit einem Relativsatz: ${pair}`,
      );
  });

  it('диалог с целыми репликами получает место для ответа, с обрывками — нет', () => {
    const ask = '— Ich finde den Weg zum Bahnhof nicht. — Die Frau am Schalter hilft gern. Was sagen Sie?';
    const replies = [
      'Könnten Sie mir bitte den Weg zeigen?',
      'Konnten Sie mir bitte den Weg zeigen?',
      'Könnten Sie mir bitte den Weg gezeigt?',
      'Könnten Sie bitte mir den Weg zeigen?',
    ];
    const fixed = repairExercise(raw('dialog', ask, replies));
    expect(fixed.display).toBe(`${ask}\n— ___`);
    expect(validateQuestion(fixed, { grammarTopic: 'Konjunktiv II' }).ok).toBe(true);
    const cut = repairExercise(
      raw('dialog', ask, ['könnten Sie', 'konnten Sie', 'können Sie', 'hätten Sie']),
    );
    expect(validateQuestion(cut, { grammarTopic: 'Konjunktiv II' })).toMatchObject({ ok: false });
  });

  it('раздел ответов находится, даже если его название испорчено', () => {
    const answer = `AUFGABEN
1. Format: luecke
Anweisung: Выбери правильный вариант.
Aufgabe: Ich helfe ___ gern.
A) meinem alten Nachbarn
B) meinen alten Nachbar
C) mein alter Nachbar
D) meines alten Nachbarn

ЛÖSUNGEN

1: A = meinem alten Nachbarn`;
    expect(parseTextExercises(answer, 5)).toHaveLength(0);
    expect(parseTextExercises(repairAnswer(answer), 5)).toMatchObject([{ correct: 0 }]);
    const fine = answer.replace('ЛÖ', 'LÖ');
    expect(parseTextExercises(repairAnswer(fine), 5)).toEqual(parseTextExercises(fine, 5));
  });
});

const TASKS: GeneratedQuestion[] = [
  ['Ich danke ___ für die Hilfe.', 'dem Gast', 'den Gast', 'der Gast', 'des Gasts'],
  ['Er schrieb ___ eine Nachricht.', 'seinem Kollegen', 'seinen Kollegen', 'sein Kollege', 'seines Kollegen'],
  ['Der Koffer gehört ___.', 'dem Kind', 'das Kind', 'des Kindes', 'die Kinder'],
].map(([display, ...options]) => ({
  format: 'luecke',
  text: 'Выбери правильный вариант.',
  display: display!,
  options,
  correct: 0,
}));

describe('второй взгляд', () => {
  it('в запросе — задания без ключа, с правилом темы и в другом порядке вариантов', () => {
    const { prompt } = reviewOf(TASKS, 'Dativ', () => 0);
    expect(prompt).toContain(GRAMMAR_RULES.Dativ!.rule);
    expect(prompt).toContain(
      '2. Выбери правильный вариант.\nEr schrieb ___ eine Nachricht.\nA) seinen Kollegen',
    );
    expect(prompt).toContain('D) seinem Kollegen');
    expect(prompt).not.toMatch(/LÖSUNGEN|correct/);
  });

  it('остаётся задание, где верный вариант один и тот же, что в ключе', () => {
    // порядок не меняется: A — верный
    const { read } = reviewOf(TASKS, 'Dativ', () => 0.999);
    expect(read('1: A\n2: A B\n3: 0')).toEqual([
      null,
      'auch richtig: „seinen Kollegen“',
      'keine Option richtig',
    ]);
    expect(read('**1**: B\n2. A, B und C\n')).toEqual([
      'richtig ist „den Gast“',
      'auch richtig: „seinen Kollegen“, „sein Kollege“',
      'ohne Urteil',
    ]);
    // ответ не по форме — судить не по чему
    for (const answer of ['', 'Alle Aufgaben sind gut.', '1: A = dem Gast'])
      expect(read(answer), answer).toBeNull();
  });

  it('буквы переводятся обратно в порядок задания', () => {
    const order = reviewOf(TASKS, 'Dativ', () => 0);
    const at = order.prompt.match(/([A-D])\) dem Gast/)![1]!;
    expect(order.read(`1: ${at}\n2: 0\n3: 0`)![0]).toBeNull();
  });

  it('генератор заранее знает, на чём срываются задания; без этого запрос прежний', () => {
    const options = { level: 'C1', grammarTopic: 'Konjunktiv II', count: 10, output: 'text' } as const;
    const bare = buildExercisePrompt(options);
    const noted = buildExercisePrompt({ ...options, notes: practiceFor('Konjunktiv II') });
    expect(bare).not.toContain('AUS DER PRAXIS');
    expect(noted.replace(`${practiceFor('Konjunktiv II')}\n`, '')).toBe(bare);
    expect(practiceFor('Konjunktiv II')).toContain('- KONJUNKTIV II:');
    expect(practiceFor('Dativ')).not.toContain('- KONJUNKTIV II:');
  });
});

describe('второй взгляд на сервере', () => {
  const answer = (n: number): string => {
    const ids = Array.from({ length: n }, (_, i) => i + 1);
    const tasks = ids.map(
      (i) => `${i}. Format: luecke
Anweisung: Выбери правильный вариант.
Aufgabe: Am ${i}. Mai dankt Lena ___ für die Hilfe.
A) dem netten Gast
B) den netten Gast
C) der nette Gast
D) des netten Gasts`,
    );
    return `AUFGABEN\n${tasks.join('\n\n')}\n\nLÖSUNGEN\n${ids.map((i) => `${i}: A = dem netten Gast`).join('\n')}`;
  };
  /** Решает по-настоящему: ищет букву верного варианта; `judge` решает, что с этим сделать */
  const model = (n: number, judge: (letter: string, display: string) => string) => {
    const reviews: string[] = [];
    const warns: string[] = [];
    let generated = 0;
    const ask = async (prompt: string): Promise<string> => {
      if (!prompt.startsWith('Du prüfst')) return (generated++, answer(n));
      reviews.push(prompt);
      const blocks = prompt.split('AUFGABEN\n')[1]!.split('\n\n');
      return blocks
        .map((b, i) => `${i + 1}: ${judge(b.match(/([A-D])\) dem netten Gast/)![1]!, b.split('\n')[1]!)}`)
        .join('\n');
    };
    const log = { log: () => {}, warn: (...x: unknown[]) => warns.push(x.join(' ')) };
    return { ask, log, reviews, warns, generated: () => generated };
  };
  const body = { level: 'A2', grammarTopic: 'Dativ', count: 10 };

  it('двойные и сломанные задания до игры не доходят, причина — в журнале', async () => {
    const m = model(12, (right, display) =>
      display.startsWith('Am 2.') ? 'A B C D' : display.startsWith('Am 3.') ? '0' : right,
    );
    const { questions } = await new QuizService({ env: {}, ...m }).generateQuestions(body);
    expect(questions).toHaveLength(10);
    expect(questions.map((q) => q.display).join()).not.toMatch(/Am [23]\. Mai/);
    // двенадцать заданий — три части по пять, решаются одновременно
    expect(m.reviews).toHaveLength(3);
    expect(m.warns.join('\n')).toContain(
      'Am 3. Mai dankt Lena ___ für die Hilfe. → „dem netten Gast“; keine Option',
    );
  });

  it('сорвался второй взгляд — задания уходят в игру без него', async () => {
    const m = model(12, () => '');
    const broken = async (prompt: string): Promise<string> => {
      if (prompt.startsWith('Du prüfst')) throw new Error('down');
      return m.ask(prompt);
    };
    for (const ask of [m.ask, broken]) {
      const { questions } = await new QuizService({ env: {}, log: m.log, ask }).generateQuestions(body);
      expect(questions).toHaveLength(10);
    }
    expect(m.warns.join('\n')).toContain('Aufgaben ohne Gegenprobe');
  });

  it('забраковано всё — это неудача, а не пустой блок', async () => {
    const m = model(4, () => '0');
    await expect(new QuizService({ env: {}, ...m }).generateQuestions(body)).rejects.toMatchObject({
      statusCode: 502,
    });
  });

  it('AI_REVIEW=off выключает его; на странице Claude он идёт одним запросом', async () => {
    const off = model(12, () => '0');
    await new QuizService({ env: { AI_REVIEW: 'off' }, ...off }).generateQuestions(body);
    expect(off.reviews).toHaveLength(0);
    expect(aiConfigFromEnv({}).review).toBe(true);

    const page = model(16, (right) => right);
    await new QuizService({ env: {}, ...page, reviewAtOnce: Infinity }).generateQuestions(body);
    expect(page.reviews).toHaveLength(1);
    expect(page.generated()).toBe(1);
  });
});
