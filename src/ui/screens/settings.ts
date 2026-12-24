import { ru } from '../../i18n/ru';
import type { Settings } from '../../app/settings';
import type { UiArt } from '../UiArt';
import { choice, row, type ChoiceOption } from '../controls';
import { button, el } from '../dom';
import type { Screen } from './Screen';

/** Настройки (план 11.5.6). Всё применяется сразу. */
export function settingsScreen(
  art: UiArt,
  get: () => Settings,
  set: (patch: Partial<Settings>) => void,
  notes: { autoLow: boolean },
  on: { done: () => void },
): Screen {
  const s = ru.settings;

  const slider = (name: string, key: 'effects' | 'ambient'): HTMLElement => {
    const knob = el('span', { class: 'slider__knob' }, art.has('knob') ? art.placed('knob', 0, 0) : null);
    const input = el('input', {
      attrs: {
        type: 'range',
        min: '0',
        max: '100',
        step: '5',
        value: String(Math.round(get()[key] * 100)),
        'aria-label': name,
      },
    });
    const move = (): void => {
      // ручка ходит внутри прорези, не вылезая за края
      knob.style.left = `calc(14px + (100% - 28px) * ${Number(input.value) / 100})`;
    };
    input.addEventListener('input', () => {
      move();
      set({ [key]: Number(input.value) / 100 });
    });
    move();
    return row(
      name,
      el('div', { class: 'slider' }, el('div', { class: 'slider__groove', skin: 'groove' }), knob, input),
    );
  };

  const pick = <K extends keyof Settings>(
    name: string,
    key: K,
    options: readonly ChoiceOption<Settings[K]>[],
    note?: string,
  ): HTMLElement =>
    row(
      name,
      choice(
        name,
        options,
        () => get()[key],
        (value) => set({ [key]: value }),
      ),
      note,
    );

  const done = button({ class: 'btn', skin: 'button:blue', onClick: on.done }, el('span', { text: s.done }));
  const yesNo = [
    { value: true, text: s.on },
    { value: false, text: s.off },
  ];
  const root = el(
    'div',
    { class: 'screen settings', attrs: { role: 'dialog', 'aria-label': s.title } },
    el(
      'div',
      { class: 'card pop', skin: 'card' },
      el('h2', { class: 'card__title', text: s.title }),
      slider(s.effects, 'effects'),
      slider(s.ambient, 'ambient'),
      pick(s.mute, 'muted', yesNo),
      pick(s.calm, 'calm', yesNo),
      pick(s.hints, 'hints', yesNo),
      pick(
        s.quality,
        'quality',
        [
          { value: 'high', text: s.qualityHigh },
          { value: 'low', text: s.qualityLow },
        ],
        notes.autoLow ? s.qualityAuto : undefined,
      ),
      pick(s.words, 'words', [
        { value: 'de', text: s.wordsDe, lang: 'de' },
        { value: 'ru', text: s.wordsRu },
      ]),
      done,
    ),
  );
  return { root, focus: done, back: on.done, dim: true, blur: true };
}
