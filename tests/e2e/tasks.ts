/** Задания генератора для сквозных тестов: по образцу на каждый формат и трудные случаи для вёрстки */
import { EXERCISE_FORMATS } from '../../server/generation/exerciseFormats';
import type { Question } from '../../src/shared/questions/types';
import { typeset } from '../../src/shared/questions/typeset';

const task = (id: string, q: Partial<Question> & { prompt: string; options: string[] }): Question => ({
  id,
  promptLang: 'de',
  optionsLang: 'de',
  correctIndex: 0,
  instruction: 'Выбери правильный вариант.',
  format: id,
  ...q,
  prompt: typeset(q.prompt, q.promptLang ?? 'de'),
});

/** Девять форматов — примеры из самих промптов: ровно такие задания и просят у модели */
export const FORMATS: Question[] = Object.entries(EXERCISE_FORMATS).map(([id, { example: e }]) =>
  task(id, { prompt: e.display, instruction: e.text, options: e.options, correctIndex: e.correct }),
);

export const LISTENING: Question = task('audio', {
  prompt: 'Немецкая фраза звучит вслух. Выбери точный перевод.',
  promptLang: 'ru',
  instruction: 'Прослушай немецкое предложение и выбери точный русский перевод.',
  audioText: 'Der letzte Zug nach München fährt heute leider zwanzig Minuten später ab.',
  options: [
    'Последний поезд в Мюнхен сегодня, к сожалению, отправляется на двадцать минут позже.',
    'Последний поезд из Мюнхена сегодня, к сожалению, приезжает на двадцать минут позже.',
    'Последний поезд в Мюнхен сегодня, к счастью, отправляется на двадцать минут раньше.',
    'Первый поезд в Мюнхен завтра, к сожалению, отправляется на двадцать минут позже.',
  ],
  optionsLang: 'ru',
});

/** Три коротких слова: в одну строку они мелкие, а в две — крупные */
export const SHORT: Question = task('schilder', {
  format: 'luecke',
  prompt: 'Der Bus ist schon abgefahren; deshalb müssen wir ___ bis zum Bahnhof folgen.',
  options: ['den roten Schildern', 'der roten Schilder', 'die roten Schilder', 'des roten Schildes'],
});

export const HARD: Question[] = [
  task('verbindung-c1', {
    format: 'verbindung',
    instruction: 'Соедини два предложения в одно.',
    prompt:
      'Verbinde mit einer Doppelkonjunktion: "Der Lokführer hatte die ganze Nacht nicht geschlafen." + "Er brachte den Zug trotzdem pünktlich zum Bahnhof."',
    options: [
      'Obwohl der Lokführer die ganze Nacht nicht geschlafen hatte, brachte er den Zug pünktlich zum Bahnhof.',
      'Obwohl der Lokführer hatte die ganze Nacht nicht geschlafen, brachte er den Zug pünktlich zum Bahnhof.',
      'Obwohl der Lokführer die ganze Nacht nicht geschlafen hatte, er brachte den Zug pünktlich zum Bahnhof.',
      'Trotzdem der Lokführer die ganze Nacht nicht geschlafen hatte, brachte er den Zug pünktlich zum Bahnhof.',
    ],
  }),
  task('dialog-drei', {
    format: 'dialog',
    instruction: 'Прочитай ситуацию и выбери подходящий вариант.',
    prompt:
      '— Entschuldigung, ist der Platz am Fenster noch frei?\n— Tut mir leid, hier sitzt schon meine Tochter.\n— Schade, dann ___ wir uns eben in den nächsten Wagen setzen.',
    options: ['müssen', 'dürfen', 'wollen', 'können'],
  }),
  task('komposita', {
    format: 'luecke',
    prompt: 'Der ___ hat gestern Abend die Geschwindigkeitsbegrenzung überschritten.',
    options: [
      'Donaudampfschifffahrtsgesellschaftskapitän',
      'Straßenbahnhaltestellenverkäufer',
      'Eisenbahnverkehrsunternehmer',
      'Bundesverfassungsgerichtspräsident',
    ],
  }),
  task('uebersetzung', {
    instruction: 'Как сказать это по-немецки?',
    prompt: 'Я горжусь своим рисунком.',
    promptLang: 'ru',
    options: [
      'Ich bin stolz auf mein Bild.',
      'Ich bin stolz über mein Bild.',
      'Ich bin stolz mit meinem Bild.',
      'Ich bin stolz an meinem Bild.',
    ],
  }),
  task('kurz', { format: 'luecke', prompt: 'Ich ___ müde.', options: ['bin', 'bist', 'ist', 'sind'] }),
  task('zwei', { format: 'luecke', prompt: 'Der Zug ___ um acht.', options: ['kommt', 'kommen'] }),
  LISTENING,
];
