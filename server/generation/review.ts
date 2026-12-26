import type { GeneratedQuestion } from './exerciseValidation.ts';
import { getTopicRules } from './grammarRules.ts';

/**
 * Второй взгляд (в «Библиотекаре» его нет). Составляя задание, модель знает ответ и потому не видит,
 * что подходит ещё один вариант или что ключ указывает не туда. Поэтому готовые задания она решает
 * заново: без ключа, с вариантами в другом порядке, и называет ВСЕ верные. До игры доходит задание,
 * где верный нашёлся ровно один и тот же, что в ключе. Замеры — в docs/GENERATION.md.
 */

/** На чём задания проваливают второй взгляд чаще всего: об этом генератор узнаёт заранее. */
const PRACTICE = `AUS DER PRAXIS — daran scheitern die meisten Aufgaben bei der Gegenprobe:
- DATIV PLURAL: "den Kollegen", "seinen Kunden", "den Reisenden" ist Akkusativ Singular UND Dativ Plural, also neben "dem Kollegen" keine falsche Option. Nimm Nomen mit anderer Pluralform ("dem Gast / den Gast") oder den unbestimmten Artikel ("einem Kollegen / einen Kollegen").
- ZEITFORM: Eine andere Zeitform oder der Indikativ ist oft ebenfalls richtig. Biete sie nur an, wenn Kontext oder Anweisung sie ausschließt.
- MITTELFELD: "gern den Bericht" und "den Bericht gern" sind beide richtig. Stelle sie nie gegeneinander.
- KONTRAKTION: "im" und "in dem", "zum" und "zu dem" sind dasselbe.
- FEHLERKORREKTUR: Unter "Aufgabe" steht der Satz MIT dem Fehler, nicht der korrigierte. Der Fehler ist ein echter Fehler, keine bloß unübliche Form.
- LÜCKE: Was in der Option steht, steht nicht noch einmal im Satz. Falsch: "Wir ___ mit dem Bus." mit der Option "sind mit dem Bus gefahren".
- SPRACHE: Das Material unter "Aufgabe" ist vollständig deutsch, russisch ist nur die Anweisung.`;

/** Темы, где правило серии само подталкивает к двум верным формам. */
const TOPIC_PRACTICE: Readonly<Record<string, string>> = {
  'Konjunktiv II': `- KONJUNKTIV II: Bei Vollverben sind "käme" und "kommen würde", "wüsste" und "wissen würde" beide korrekt. Stelle sie NIE gegeneinander und nimm keine davon als Fehlersatz. Auch "könnte", "dürfte", "sollte" und "müsste" passen fast immer alle: Nimm in allen vier Optionen dasselbe Modalverb. Gute Gegner: "haben würde" statt "hätte", "sein würde" statt "wäre", "konnte" statt "könnte", "hätte" gegen "wäre" vor dem Partizip, Partizip statt Infinitiv nach "würde", falsche Verbstellung — und Gegenwart gegen Vergangenheit, wenn der Kontext die Zeit eindeutig festlegt.`,
  Artikel: `- ARTIKEL: Meist passt auch der andere Artikel ("ein Geschäft" / "das Geschäft", "Milch" / "die Milch"). Stelle sie nur gegeneinander, wenn der Satz davor die Sache gerade eingeführt hat ("Da steht ein Haus. ___ ist alt."). Sonst prüfe das Genus: vier Formen mit demselben Artikeltyp und im selben Numerus.`,
};

export const practiceFor = (topic: string): string =>
  [PRACTICE, TOPIC_PRACTICE[topic]].filter(Boolean).join('\n');

const INSTRUCTIONS = `Du prüfst Aufgaben für Deutsch als Fremdsprache, bevor Lernende sie sehen. Die Lösung steht nicht dabei: Du findest sie selbst.

Setze bei JEDER Aufgabe alle vier Optionen einzeln ein. Eine Option ist richtig, wenn der fertige Satz fehlerfreies Deutsch ist, die Anweisung erfüllt und zur Situation passt — auch dann, wenn eine andere Option dir besser gefällt.

Oft übersehen:
- "den Kollegen", "seinen Kunden", "den Reisenden" ist Akkusativ Singular, aber AUCH Dativ Plural; "der Reisenden" ist auch Dativ Singular feminin.
- Im Mittelfeld sind oft mehrere Reihenfolgen richtig ("gern den Bericht lesen" / "den Bericht gern lesen"); auch die Inversion ist richtig.
- "würde" + Infinitiv ist neben dem Konjunktiv II richtig ("käme" / "kommen würde").
- "im" und "in dem", "zum" und "zu dem", "ins" und "in das" sind beide richtig.
- Präsens und Futur, Perfekt und Präteritum passen oft beide.

Eine Aufgabe ist kaputt, wenn keine Option richtig ist, wenn bei "одна ошибка" der Satz gar keinen Fehler enthält oder wenn beim Einsetzen Wörter doppelt stehen.`;

/** Без правила темы проверка строже урока: «Er ist ein Lehrer» и «Wenn ich Zeit haben würde» она признаёт верными. */
const lesson = (topic: string): string =>
  `THEMA: ${topic}. Im Unterricht gilt:\n${getTopicRules(topic)?.rule ?? ''}\nWas nach diesen Regeln falsch oder unüblich ist, gilt auch hier als falsch.`;

const ANSWER_FORMAT = `Antworte NUR mit einer Zeile je Aufgabe — Nummer und ALLE richtigen Buchstaben, 0 für eine kaputte Aufgabe:
1: B
2: A C
3: 0`;

const LETTERS = 'ABCD';

/** Вердикт по заданию: null — всё в порядке, строка — что не так. */
export type Verdict = string | null;

export interface Review {
  prompt: string;
  /** Вердикты по порядку заданий; null вместо списка — ответ прочесть не удалось. */
  read(answer: string): Verdict[] | null;
}

export function reviewOf(tasks: readonly GeneratedQuestion[], topic: string, random: () => number): Review {
  // Модель любит ставить верный вариант первым — и в проверке выбирала бы первый.
  const orders = tasks.map((task) => shuffled(task.options.length, random));
  const list = tasks.map((task, i) => {
    const options = orders[i]!.map((from, at) => `${LETTERS[at]}) ${task.options[from]}`);
    return [`${i + 1}. ${task.text}`, task.display, ...options].join('\n');
  });

  return {
    prompt: [INSTRUCTIONS, lesson(topic), ANSWER_FORMAT, `AUFGABEN\n${list.join('\n\n')}`].join('\n\n'),
    read(answer) {
      const found = new Map<number, string>();
      for (const [, number, rest] of answer.matchAll(/^[ \t*]*(\d{1,2})[ \t*]*[:.)–-](.*)$/gm)) {
        const mark = rest!.replace(/\bund\b|[^\p{L}\d]/gu, '');
        if (/^(?:0|[ABCD]{1,4})$/.test(mark)) found.set(Number(number), mark);
      }
      if (!found.size) return null;
      return tasks.map((task, i) => {
        const mark = found.get(i + 1);
        if (!mark) return 'ohne Urteil';
        if (mark === '0') return 'keine Option richtig';
        const right = [...new Set(mark)].map((letter) => orders[i]![LETTERS.indexOf(letter)]!);
        const others = right.filter((option) => option !== task.correct).map((o) => `„${task.options[o]}“`);
        if (!right.includes(task.correct)) return `richtig ist ${others.join(', ')}`;
        return others.length ? `auch richtig: ${others.join(', ')}` : null;
      });
    },
  };
}

function shuffled(length: number, random: () => number): number[] {
  const order = Array.from({ length }, (_, i) => i);
  for (let i = length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}
