import { ru } from '../../i18n/ru';
import type { UiArt } from '../UiArt';
import { button, el, icon } from '../dom';
import { loco } from '../Loading';
import type { Screen } from './Screen';

export function menuScreen(
  art: UiArt,
  on: { play: () => void; levels: () => void; settings: () => void },
  /** билет «Вопросы»: что выбрано и чем открыть выбор; null — выбирать не из чего */
  quiz: { text: string; rest: string; open: () => void } | null = null,
): Screen {
  const title = art.has('title') ? art.picture('title') : null;
  if (title) title.classList.add('menu__letters');
  const play = button(
    {
      class: 'btn btn--big',
      skin: 'button:blue',
      onClick: on.play,
      attrs: { 'data-twinkle': '2300', 'data-twinkle-size': '30' },
    },
    icon('play'),
    el('span', { text: ru.play }),
  );
  const root = el(
    'div',
    { class: 'screen menu' },
    el(
      'header',
      { class: 'menu__top' },
      el(
        'h1',
        {
          class: 'menu__title',
          attrs: { 'aria-label': ru.title, 'data-twinkle': '620', 'data-twinkle-size': '34' },
        },
        title ?? el('span', { class: 'loading__title', text: ru.title }),
      ),
      el('p', { class: 'menu__subtitle', skin: 'plaque', text: ru.subtitle, attrs: { lang: 'de' } }),
    ),
    el(
      'div',
      { class: 'menu__buttons pop' },
      play,
      el(
        'div',
        { class: 'menu__row' },
        button(
          { class: 'btn btn--birch', skin: 'button:birch', onClick: on.levels },
          el('span', { text: ru.levels }),
        ),
        button(
          { class: 'round-button', skin: 'round:birch', onClick: on.settings, label: ru.settings.title },
          icon('gear'),
        ),
      ),
      quiz
        ? button(
            {
              class: 'ticket',
              skin: 'ticket',
              onClick: quiz.open,
              label: `${ru.quiz.title}: ${quiz.text} ${quiz.rest}`.trim(),
            },
            el('span', { class: 'ticket__stub' }, loco('ticket__loco')),
            el(
              'span',
              { class: 'ticket__text' },
              el('span', { class: 'ticket__what', text: ru.quiz.title }),
              el(
                'span',
                { class: 'ticket__topics' },
                el('span', { text: quiz.text }),
                quiz.rest && el('span', { text: quiz.rest }),
              ),
            ),
          )
        : null,
    ),
  );
  return { root, focus: play };
}

export interface LevelCard {
  id: number;
  open: boolean;
  stars: number;
}

export function levelsScreen(
  art: UiArt,
  cards: readonly LevelCard[],
  cube: number,
  on: { pick: (id: number) => void; back: () => void },
): Screen {
  const last = [...cards].reverse().find((c) => c.open);
  let focus: HTMLElement | null = null;
  const grid = el(
    'div',
    { class: 'levels__grid' },
    ...cards.map((c, i) => {
      const key = `cube:${c.id}:${c.open ? c.stars : 'shut'}`;
      const name = ru.levelName(c.id);
      const b = button(
        {
          class: 'cube',
          onClick: () => on.pick(c.id),
          label: c.open ? `${name}, ${ru.levelStars(c.stars)}` : `${name}, ${ru.levelLocked}`,
          attrs: {
            'data-level': String(c.id),
            ...(c.stars ? { 'data-twinkle': '3200', 'data-twinkle-size': '20' } : {}),
          },
        },
        art.has(key)
          ? art.placed(key, cube / 2, cube * 0.98)
          : el('span', { class: 'cube__plain', text: ru.levelShort(c.id) }),
        !c.open && art.has('lock') ? art.placed('lock', cube / 2, cube * 1.2) : null,
      );
      b.disabled = !c.open;
      b.style.animationDelay = `${i * 45}ms`;
      if (c === last) focus = b;
      return b;
    }),
  );
  grid.style.setProperty('--cube', `${cube}px`);
  const root = el(
    'div',
    { class: 'screen levels' },
    el('h2', { class: 'screen__title pop', text: ru.levels }),
    grid,
    el(
      'div',
      { class: 'levels__foot pop' },
      button(
        { class: 'btn btn--birch', skin: 'button:birch', onClick: on.back },
        icon('back'),
        el('span', { text: ru.back }),
      ),
    ),
  );
  return { root, focus, back: on.back, dim: true, blur: true };
}

/** Табличка висит над полем; тап в любом месте пропускает облёт камеры */
export function introScreen(
  level: number,
  seconds: number,
  place: { x: number; y: number; w: number; h: number },
  on: { skip: () => void },
): Screen {
  const box = el('div', { class: 'intro__place' });
  Object.assign(box.style, {
    left: `${place.x}px`,
    top: `${place.y}px`,
    width: `${place.w}px`,
    height: `${place.h}px`,
  });
  const root = el('div', { class: 'screen intro', on: { pointerdown: on.skip } }, box);
  box.append(
    el(
      'div',
      { class: 'intro__sign pop', skin: 'sign' },
      el('p', { class: 'intro__level', text: ru.levelName(level) }),
      el('p', { class: 'intro__goal', text: ru.intro }),
      el('p', { class: 'intro__time', text: ru.introDepart(seconds) }),
    ),
  );
  return { root, back: on.skip };
}
