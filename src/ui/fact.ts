import { tips, type Tip } from '../i18n/tips.ru';
import { el } from './dom';

/** Факт строкой: у немецких слов внутри свой `lang` */
export const factLine = (tip: Tip, className: string): HTMLElement =>
  el(
    'p',
    { class: className },
    ...tip.parts.map((p) => (typeof p === 'string' ? p : el('span', { text: p.de, attrs: { lang: 'de' } }))),
  );

/** Факты в случайном порядке, по кругу */
export function shuffledFacts(): () => Tip {
  let deck: Tip[] = [];
  return () => {
    if (!deck.length)
      deck = tips
        .map((tip) => ({ tip, at: Math.random() }))
        .sort((a, b) => a.at - b.at)
        .map((x) => x.tip);
    return deck.pop()!;
  };
}
