import { button, el } from './dom';

/** Строка карточки: слева название и, если нужно, пояснение, справа — чем управлять */
export function row(name: string, control: HTMLElement, note?: string | HTMLElement): HTMLElement {
  return el(
    'div',
    { class: 'row' },
    el(
      'span',
      { class: 'row__name', text: name },
      typeof note === 'string' ? el('span', { class: 'row__note', text: note }) : note,
    ),
    control,
  );
}

export interface ChoiceOption<T> {
  value: T;
  text: string;
  lang?: string;
  /** подробность для программ чтения с экрана */
  title?: string;
}

export interface Choice extends HTMLElement {
  /** перечитать значение: оно могло измениться не кнопкой */
  paint(): void;
}

/** Несколько кнопок-брусков, выбран один: он синий */
export function choice<T>(
  name: string,
  options: readonly ChoiceOption<T>[],
  get: () => T,
  pick: (value: T) => void,
): Choice {
  const box = el('div', { class: 'choice', attrs: { role: 'radiogroup', 'aria-label': name } });
  const buttons = options.map(({ value, text, lang, title }) =>
    button(
      {
        skin: 'button:birch',
        skinAlt: 'button:blue',
        attrs: { role: 'radio', ...(lang ? { lang } : {}) },
        ...(title ? { label: title } : {}),
        onClick: () => {
          pick(value);
          paint();
        },
      },
      el('span', { text }),
    ),
  );
  const paint = (): void =>
    buttons.forEach((b, i) => b.setAttribute('aria-checked', String(get() === options[i]!.value)));
  box.append(...buttons);
  paint();
  return Object.assign(box, { paint });
}
