import { normalizeText } from './exerciseValidation.ts';
import type { ParsedExercise } from './textFormat.ts';

/**
 * Починка до проверки (в «Библиотекаре» её нет). Настоящая модель раз за разом портит одно и то же:
 * строку материала или пометку раздела, а варианты и ключ при этом в порядке. Такое задание дешевле
 * поправить, чем выбросить: оно уже оплачено.
 */

/**
 * Раздел ответов начинается с первой строки ключа, как бы модель его ни назвала. Однажды она
 * написала «ЛÖSUNGEN» с русской «Л» — и весь блок пропал.
 */
export const repairAnswer = (text: string): string =>
  text.replace(/^[ \t]*1[ \t]*:[ \t]*[ABCD][ \t]*=/m, 'LÖSUNGEN\n$&');

/** Название раздела, повторённое в самом материале: «Aufgabe: Auf Aufgabe: Verbinde …». */
const OWN_LABEL = /^(?:(?:Auf )?Aufgabe|Material)\s*:\s*(?=\S)/i;
/** Материал начинается по-русски: «Соедини с deshalb: „…“ + „…“». */
const RUSSIAN_LEAD = /^([^:\n]*[а-яё][^:\n]*):\s*(?=\S)/i;
/** Переведённая пометка «Aufgabe:» — не указание. */
const LABEL = /^(?:Задача|Задание|Предложение)$/i;
/** Пропуск и слова за ним до знака препинания. */
const AFTER_GAP = /(_{2,})[ \t]+([^.,;:!?…\n]+)/;
/** Целая реплика, а не кусок предложения. */
const REPLY = /^[„"»–— ]*\p{Lu}.*[.!?][“"« ]*$/u;

const plain = (text: string): string =>
  normalizeText(text)
    .replace(/[.,;:!?…]/g, '')
    .trim();

export function repairExercise(raw: ParsedExercise): ParsedExercise {
  if (!raw.display) return raw;
  let { text } = raw;
  let display = raw.display.replace(OWN_LABEL, '');

  for (let lead = RUSSIAN_LEAD.exec(display); lead; lead = RUSSIAN_LEAD.exec(display)) {
    display = display.slice(lead[0].length);
    const hint = lead[1]!.trim();
    // Русское указание точнее общей инструкции и встаёт на её место. Смесь вроде «Verbinde mit
    // относительным предложением» только мешает: что делать, уже сказано.
    if (/^[а-яё]/i.test(hint) && !LABEL.test(hint)) text = `${hint}.`;
  }

  // «Was sagen Sie?» и четыре целые реплики: не хватает только места для ответа.
  if (raw.format === 'dialog' && !/_{2,}/.test(display) && raw.options.every((option) => REPLY.test(option)))
    display += '\n— ___';

  const answer = raw.options[raw.correct];
  // Буква и текст ключа спорят — решать проверке, а не починке.
  if (answer && plain(raw.correctAnswer) === plain(answer)) {
    // «Найди ошибку» в уже исправленном предложении: показываем одно из неисправленных, их три.
    if (raw.format === 'fehlerkorrektur' && plain(display) === plain(answer))
      display = raw.options.find((option) => plain(option) !== plain(answer)) ?? display;
    display = withoutEcho(display, answer);
  }
  return { ...raw, text, display };
}

/**
 * «Wir ___ mit dem Bus.» с вариантом «sind mit dem Bus gefahren»: слова за пропуском уже есть
 * в верном варианте, и с ним предложение повторило бы их дважды.
 */
function withoutEcho(display: string, answer: string): string {
  const gap = AFTER_GAP.exec(display);
  if (!gap || display.match(/_{2,}/g)?.length !== 1) return display;
  const [all, blank, rest] = gap;
  const tail = plain(rest!);
  if (!tail || !` ${plain(answer)} `.includes(` ${tail} `)) return display;
  return display.replace(all, blank!);
}
