import { balance } from '../../config/balance';
import { ru } from '../../i18n/ru';
import type { QuizConfig } from '../../shared/questions/topics';
import { TopicTrain, loadsOf } from '../TopicTrain';
import type { UiArt } from '../UiArt';
import { button, el } from '../dom';
import { factLine, shuffledFacts } from '../fact';
import type { Screen } from './Screen';

/**
 * Первые задания ещё сочиняются. Доска встаёт на место вопроса: поле открыто, путь можно обдумать
 * заранее, а паровоз стоит. По диораме едут выбранные темы, под ней сменяются факты. Не хочется
 * ждать — есть встроенные вопросы.
 */
export function brewScreen(o: {
  art: UiArt;
  config: QuizConfig;
  place: { x: number; y: number; w: number; h: number };
  calm: boolean;
  bank: () => void;
  menu: () => void;
}): Screen {
  const { brew } = ru;
  const { place } = o;
  // диораме — треть доски: ниже ещё нужны слова и кнопки
  const px = Math.min(Math.max((place.h * 0.33 - 30) / 1.12, 56), 112);
  const train = new TopicTrain(o.art, px);
  train.calm = o.calm;
  train.root.setAttribute('aria-hidden', 'true');
  const next = shuffledFacts();
  const note = el('p', { class: 'brew__note', text: brew.note });
  const sign = el('div', { class: 'brew__sign', skin: 'sign', attrs: { role: 'status' } }, note);

  /** Следующий факт — из тех, что помещаются: на тесном экране хватит и пометки про время */
  const tell = (): void => {
    sign.querySelector('.brew__fact')?.remove();
    for (let i = 0; i < 6; i++) {
      const fact = factLine(next(), 'brew__fact');
      // программа чтения с экрана скажет главное один раз, а не все факты подряд
      fact.setAttribute('aria-hidden', 'true');
      sign.append(fact);
      if (sign.scrollHeight <= sign.clientHeight) return;
      fact.remove();
    }
  };
  let timer: ReturnType<typeof setInterval> | undefined;

  const board = el(
    'div',
    { class: 'brew__board', skin: 'board' },
    el('p', { class: 'brew__title', skin: 'plaque', text: brew.title }),
    train.root,
    sign,
    el(
      'div',
      { class: 'brew__buttons' },
      button(
        { class: 'btn btn--birch btn--small', skin: 'button:birch', onClick: o.bank },
        el('span', { text: brew.bank }),
      ),
      button(
        { class: 'btn btn--birch btn--small', skin: 'button:birch', onClick: o.menu },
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
  return {
    root: el('div', { class: 'screen brew' }, board),
    back: o.menu,
    shown: () => {
      train.set(loadsOf(o.config), true);
      tell();
    },
    visible: () => {
      train.cruise();
      timer = setInterval(tell, balance.question.factMs);
    },
    closed: () => clearInterval(timer),
  };
}
