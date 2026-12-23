import { ru } from '../../i18n/ru';
import type { Settings } from '../../app/settings';
import type { UiArt } from '../UiArt';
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

  const choice = <T extends string | boolean>(
    name: string,
    key: keyof Settings,
    options: readonly (readonly [T, string, string?])[],
    note?: string,
  ): HTMLElement => {
    const box = el('div', { class: 'choice', attrs: { role: 'radiogroup', 'aria-label': name } });
    const paint = (): void => {
      [...box.children].forEach((b, i) =>
        b.setAttribute('aria-checked', String(get()[key] === options[i]![0])),
      );
    };
    for (const [value, text, lang] of options) {
      const b = button(
        {
          skin: 'button:birch',
          skinAlt: 'button:blue',
          attrs: { role: 'radio', ...(lang ? { lang } : {}) },
          onClick: () => {
            set({ [key]: value });
            paint();
          },
        },
        el('span', { text }),
      );
      box.append(b);
    }
    paint();
    return row(name, box, note);
  };

  const row = (name: string, control: HTMLElement, note?: string): HTMLElement =>
    el(
      'div',
      { class: 'row' },
      el(
        'span',
        { class: 'row__name', text: name },
        note ? el('span', { class: 'row__note', text: note }) : null,
      ),
      control,
    );

  const done = button({ class: 'btn', skin: 'button:blue', onClick: on.done }, el('span', { text: s.done }));
  const yesNo = [
    [true, s.on],
    [false, s.off],
  ] as const;
  const root = el(
    'div',
    { class: 'screen settings', attrs: { role: 'dialog', 'aria-label': s.title } },
    el(
      'div',
      { class: 'card pop', skin: 'card' },
      el('h2', { class: 'card__title', text: s.title }),
      slider(s.effects, 'effects'),
      slider(s.ambient, 'ambient'),
      choice(s.mute, 'muted', yesNo),
      choice(s.calm, 'calm', yesNo),
      choice(s.hints, 'hints', yesNo),
      choice(
        s.quality,
        'quality',
        [
          ['high', s.qualityHigh],
          ['low', s.qualityLow],
        ],
        notes.autoLow ? s.qualityAuto : undefined,
      ),
      choice(s.words, 'words', [
        ['de', s.wordsDe, 'de'],
        ['ru', s.wordsRu],
      ]),
      done,
    ),
  );
  return { root, focus: done, back: on.done, dim: true, blur: true };
}
