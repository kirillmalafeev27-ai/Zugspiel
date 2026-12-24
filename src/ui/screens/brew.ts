import { ru } from '../../i18n/ru';
import { button, el } from '../dom';
import { steamEngine } from '../Loading';
import type { Screen } from './Screen';

/**
 * Первые задания ещё сочиняются. Доска встаёт на место вопроса: поле открыто, путь можно обдумать
 * заранее, а паровоз стоит. Не хочется ждать — есть встроенные вопросы.
 */
export function brewScreen(
  summary: string,
  place: { x: number; y: number; w: number; h: number },
  on: { bank: () => void; menu: () => void },
): Screen {
  const { brew } = ru;
  const board = el(
    'div',
    { class: 'brew__board', skin: 'board' },
    el(
      'div',
      { class: 'brew__sign', skin: 'sign', attrs: { role: 'status' } },
      el('p', { class: 'brew__title', text: brew.title }),
      el('p', { class: 'brew__topics', text: summary }),
      el(
        'div',
        { class: 'brew__track' },
        el('span', { class: 'brew__rails' }),
        el('span', { class: 'brew__engine' }, ...steamEngine()),
      ),
      el('p', { class: 'brew__note', text: brew.note }),
    ),
    el(
      'div',
      { class: 'brew__buttons' },
      button(
        { class: 'btn btn--birch btn--small', skin: 'button:birch', onClick: on.bank },
        el('span', { text: brew.bank }),
      ),
      button(
        { class: 'btn btn--birch btn--small', skin: 'button:birch', onClick: on.menu },
        el('span', { text: brew.menu }),
      ),
    ),
  );
  Object.assign(board.style, {
    left: `${place.x}px`,
    top: `${place.y}px`,
    width: `${place.w}px`,
    height: `${place.h}px`,
  });
  return { root: el('div', { class: 'screen brew' }, board), back: on.menu };
}
