import { ru } from '../../i18n/ru';
import { button, el, icon } from '../dom';
import type { Screen } from './Screen';

export function pauseScreen(on: {
  resume: () => void;
  restart: () => void;
  settings: () => void;
  menu: () => void;
}): Screen {
  const resume = button(
    { class: 'btn', skin: 'button:blue', onClick: on.resume },
    icon('play'),
    el('span', { text: ru.pause.resume }),
  );
  const row = (text: string, f: () => void): HTMLElement =>
    button({ class: 'btn btn--birch', skin: 'button:birch', onClick: f }, el('span', { text }));
  const root = el(
    'div',
    { class: 'screen pause', attrs: { role: 'dialog', 'aria-label': ru.pause.title } },
    el(
      'div',
      { class: 'card pop', skin: 'card' },
      el('h2', { class: 'card__title', text: ru.pause.title }),
      resume,
      row(ru.pause.restart, on.restart),
      row(ru.pause.settings, on.settings),
      row(ru.pause.menu, on.menu),
    ),
  );
  return { root, focus: resume, back: on.resume, dim: true, blur: true };
}

export function errorScreen(text: string, action: { text: string; run: () => void }): Screen {
  const go = button(
    { class: 'btn', skin: 'button:blue', onClick: action.run },
    el('span', { text: action.text }),
  );
  const root = el(
    'div',
    { class: 'screen error', attrs: { role: 'alertdialog', 'aria-label': ru.error.title } },
    el(
      'div',
      { class: 'card pop', skin: 'card' },
      el('h2', { class: 'card__title', text: ru.error.title }),
      el('p', { text }),
      go,
    ),
  );
  return { root, focus: go, dim: true };
}
