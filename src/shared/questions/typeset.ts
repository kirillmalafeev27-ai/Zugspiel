import type { Lang } from './types';

const QUOTES: Record<Lang, string> = { de: '„$1“', ru: '«$1»' };

/**
 * Текст задания — по правилам набора: прямые кавычки, которые ставит модель, становятся немецкими
 * „…“ или русскими «…», а пробел между пропуском и знаком («nach Hamburg ___ .») исчезает.
 */
export const typeset = (text: string, lang: Lang): string =>
  text.replace(/[„“"]([^„“”"]+)["“”]/g, QUOTES[lang]).replace(/(_{2,})\s+(?=[.,!?;:…])/g, '$1');
