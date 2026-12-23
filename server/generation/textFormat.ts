import { type RawExercise, answerLetterToIndex } from './exerciseValidation.ts';

/** Задание, разобранное из текстового ответа модели (ещё не проверенное). */
export interface ParsedExercise extends RawExercise {
  format: string | null;
  text: string;
  display: string | undefined;
  options: string[];
  correct: number;
  correctAnswer: string;
}

/** Метка строки с немецким материалом задания. */
const DISPLAY_LABEL = /^(Aufgabe|Satz|Wörter|Woerter|Dialog)\s*:\s*/i;
/** Служебные строки задания: в материал не входят. */
const META_LABEL = /^(Format|Anweisung)\s*:/i;
/** «Antwort: — Ja, …»: у реплики диалога метка лишняя, на экране остаётся сама реплика. */
const REPLICA_LABEL = /^(Frage|Antwort)\s*:\s*(?=[—–-]\s)/i;
/**
 * Решение: на нём материал заканчивается, на экран оно не попадёт. «Antwort: — Ja, …» — это
 * реплика-ответ диалога, а «Antwort: C» — уже решение.
 */
const SOLUTION_LABEL =
  /^(?:(?:Lösung|Loesung|Richtige Antwort|Erklärung|Erklaerung)\s*:|Antwort\s*:\s*[ABCD](?:\s*[).:=(–—-]|\s*$))/i;

/**
 * Убрать оформление, которое модель добавляет вопреки «ohne Markdown»: жирный шрифт, заголовки,
 * маркеры списков перед вариантами и номерами, «Aufgabe 3:» вместо «3.». Пропуски «___» не
 * трогаются.
 */
export function normalizeModelText(rawText: unknown): string {
  return String(rawText || '')
    .replace(/\r/g, '')
    .replace(/^[ \t]*```[^\n]*$/gm, '')
    .replace(/\*\*|`/g, '')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*[-*•][ \t]+(?=\(?[ABCD][).:]|\d{1,2}[.)]\s)/gim, '')
    .replace(/^[ \t]*Aufgabe[ \t]+(\d{1,2})[ \t]*(?:[:.)][ \t]*|$)/gim, '$1. ')
    .trim();
}

/**
 * Начало раздела ответов: «LÖSUNGEN», «Lösungen:», «=== SCHLÜSSEL ===», «Lösungen: 1-A, 2-C».
 * Строка вроде «Antworten Sie …» в тексте задания началом раздела не считается.
 */
const SOLUTION_MARKER =
  /\n[ \t]*(?:={2,}[ \t]*)?(?:LÖSUNGEN|LOESUNGEN|LÖSUNGSSCHLÜSSEL|LOESUNGSSCHLUESSEL|ANTWORTEN|ANTWORTSCHLÜSSEL|SCHLÜSSEL|SCHLUESSEL|KEYS)\b[ \t]*(?:\([^)\n]*\))?[ \t]*[:=]?[ \t]*(?:={2,})?(?=[ \t]*(?:\n|$|\d))/i;

/** Строка ключа: «1: A = текст», «1. B) текст», «1 – C», «1: (D)». */
const KEY_LINE = /(?:^|\n)\s*(\d{1,2})\s*[.):=\-–—]\s*\(?([ABCD])\b\)?(?:\s*[=:\-–—]?\s*(.+?))?\s*(?=\n|$)/gi;
/** Ключ одной строкой: «1-A, 2-C, 3-B». */
const KEY_COMPACT = /(\d{1,2})\s*[.):=\-–—]\s*\(?([ABCD])\b/gi;
/** Решение внутри задания: «Lösung: C», «Richtige Antwort: B) текст». «Antwort: — Ja» — реплика. */
const INLINE_KEY =
  /^(?:Lösung|Loesung|Richtige Antwort|Antwort)\s*:\s*\(?([ABCD])\b\)?(?:\s*[=:\-–—]?\s*(.+))?$/i;

interface Key {
  index: number;
  answerText: string;
}

function makeKey(letter: string | undefined, answer: string | undefined): Key | null {
  const index = answerLetterToIndex(letter);
  if (index < 0) return null;
  // «1: A = A) текст» — буква варианта в тексте ответа лишняя; «1-A, 2-B» — за буквой уже
  // следующий ключ, а не текст ответа.
  const answerText = (answer || '').replace(/^\(?[ABCD]\)\s*/i, '').trim();
  return { index, answerText: /^[,;]/.test(answerText) ? '' : answerText };
}

/**
 * Разбор текстового формата из exercisePrompt.ts (OUTPUT_TEXT), перенесено из Morskoy.
 *
 * Задания и ключ ответов стоят отдельно, и это намеренно: модель должна сначала решить каждое
 * задание, а потом выписать ответ — букву И текст. Если они не совпадают, ответ угадан, и задание
 * отбрасывается при проверке.
 *
 * Материал задания — строка «Aufgabe:» и все строки за ней до вариантов: реплики мини-диалога
 * модель часто пишет каждую с новой строки. В Morskoy бралась одна строка, и вторая реплика —
 * та, где пропуск, — терялась.
 */
export function parseTextExercises(rawText: unknown, expectedCount: number): ParsedExercise[] {
  const text = normalizeModelText(rawText);

  // Без раздела ответов задания всё равно разбираются: ответ может стоять в самом задании.
  const solutionMarker = text.match(SOLUTION_MARKER);
  const markerAt = solutionMarker?.index ?? text.length;
  const tasksText = text
    .slice(0, markerAt)
    .replace(/^\s*(?:={2,}\s*)?AUFGABEN\b[ \t]*:?(?:\s*={2,})?\s*/i, '')
    .trim();
  const keysText = solutionMarker ? text.slice(markerAt + solutionMarker[0].length).trim() : '';

  const keyMap = new Map<number, Key>();
  for (const match of keysText.matchAll(KEY_LINE)) {
    const key = makeKey(match[2], match[3]);
    if (Number(match[1]) > 0 && key) keyMap.set(Number(match[1]), key);
  }
  for (const match of keysText.matchAll(KEY_COMPACT)) {
    const key = makeKey(match[2], '');
    if (Number(match[1]) > 0 && key && !keyMap.has(Number(match[1]))) keyMap.set(Number(match[1]), key);
  }

  const blocks = tasksText
    .split(/\n(?=\s*\d{1,2}[.)]\s+)/)
    .map((block) => block.trim())
    .filter(Boolean);

  const parsed: ParsedExercise[] = [];
  for (const block of blocks) {
    const numberMatch = block.match(/^\s*(\d{1,2})[.)]\s*(.*)$/m);
    if (!numberMatch) continue;

    const lines = block
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const optionLines: { label: string; value: string }[] = [];
    const bodyLines: string[] = [];
    // Материал — строки до вариантов, начиная со строки с меткой (если она есть).
    const material: string[] = [];
    let labelled = false;
    let solved = false;
    for (const line of lines) {
      const optionMatch = line.match(/^\(?([ABCD])[).:]\s*(.+)$/i);
      if (optionMatch) {
        optionLines.push({ label: optionMatch[1]!.toUpperCase(), value: optionMatch[2]!.trim() });
        continue;
      }
      if (/^\d{1,2}[.)]\s*$/.test(line)) continue;
      const body = line.replace(/^\d{1,2}[.)]\s*/, '').trim();
      bodyLines.push(body);
      if (optionLines.length || solved || META_LABEL.test(body)) continue;
      if (SOLUTION_LABEL.test(body)) {
        solved = true;
        continue;
      }
      if (DISPLAY_LABEL.test(body)) {
        if (!labelled) material.length = 0;
        labelled = true;
      }
      material.push(body.replace(DISPLAY_LABEL, '').replace(REPLICA_LABEL, ''));
    }

    if (optionLines.length !== 4) continue;

    let key = keyMap.get(Number(numberMatch[1])) ?? null;
    if (!key) {
      const inline = bodyLines.map((line) => line.match(INLINE_KEY)).find(Boolean);
      if (inline) key = makeKey(inline[1], inline[2]);
    }
    if (!key) continue;
    const options = ['A', 'B', 'C', 'D'].map(
      (label) => optionLines.find((option) => option.label === label)?.value || '',
    );
    if (options.some((option) => !option)) continue;

    const pick = (pattern: RegExp) => bodyLines.find((line) => pattern.test(line));
    const formatLine = pick(/^Format\s*:/i);
    const instructionLine = pick(/^Anweisung\s*:/i);

    // Строки материала сохраняют переносы: реплики диалога панель покажет каждую с новой строки.
    const display =
      material
        .map((part) => part.trim())
        .filter(Boolean)
        .join('\n') || undefined;

    parsed.push({
      format: formatLine
        ? formatLine
            .replace(/^Format\s*:\s*/i, '')
            .trim()
            .toLowerCase()
        : null,
      text: instructionLine
        ? instructionLine.replace(/^Anweisung\s*:\s*/i, '').trim()
        : 'Выбери правильный вариант.',
      display,
      options,
      correct: key.index,
      correctAnswer: key.answerText || options[key.index] || '',
    });

    if (parsed.length >= expectedCount) break;
  }

  return parsed;
}
