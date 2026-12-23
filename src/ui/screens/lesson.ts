import { ru } from '../../i18n/ru';
import type { UiArt } from '../UiArt';
import { button, el } from '../dom';
import type { Screen } from './Screen';

/** Машинист выглядывает из-за края и объясняет; игра в это время стоит (план 11.5.7) */
export function lessonScreen(
  art: UiArt,
  text: string,
  target: { x: number; y: number; w: number; h: number } | null,
  /** рассказчик встаёт на место вопроса: поле остаётся открытым */
  place: { x: number; y: number; w: number; h: number },
  on: { ok: () => void },
): Screen {
  const ok = button(
    { class: 'btn btn--small', skin: 'button:blue', onClick: on.ok },
    el('span', { text: ru.lesson.ok }),
  );
  const ring = target ? el('div', { class: 'lesson__ring' }) : null;
  if (ring && target) {
    const pad = 5;
    Object.assign(ring.style, {
      left: `${target.x - pad}px`,
      top: `${target.y - pad}px`,
      width: `${target.w + pad * 2}px`,
      height: `${target.h + pad * 2}px`,
    });
  }
  const who = el('div', { class: 'lesson__who' }, art.has('driver') ? art.placed('driver', 50, 158) : null);
  const row = el(
    'div',
    { class: 'lesson__row' },
    who,
    el(
      'div',
      { class: 'lesson__bubble', skin: 'bubble' },
      el('p', { class: 'lesson__text', text, attrs: { 'aria-live': 'polite' } }),
      ok,
    ),
  );
  Object.assign(row.style, {
    left: `${place.x}px`,
    top: `${place.y}px`,
    width: `${place.w}px`,
    height: `${place.h}px`,
  });
  const root = el(
    'div',
    { class: 'screen lesson', attrs: { role: 'dialog', 'aria-label': ru.lesson.who } },
    ring,
    row,
  );
  return { root, focus: ok, back: on.ok };
}
