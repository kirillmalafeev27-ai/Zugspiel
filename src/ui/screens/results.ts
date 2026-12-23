import type { Outcome, Stars } from '../../app/progress';
import type { CrashCause } from '../../core/events';
import type { Stats } from '../../core/state';
import { ru } from '../../i18n/ru';
import { median } from '../../shared/pace';
import type { UiArt } from '../UiArt';
import { button, el, icon } from '../dom';
import type { Screen } from './Screen';

export interface ResultData {
  level: number;
  endless: boolean;
  won: boolean;
  stars: Stars;
  /** групп в вагонах, по порядку вагонов */
  groups: number;
  cause: CrashCause | null;
  stats: Stats;
  timeMs: number;
  outcome: Outcome;
  shot: HTMLImageElement | HTMLCanvasElement | null;
  /** куда ведёт «Дальше»; null — кнопки нет */
  next: number | null;
}

const PER_GROUP = 3;

const clock = (ms: number): string => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * Итоги (план 11.5.5): снимок, пассажиры, звёзды со статистикой — таблички появляются по очереди.
 * Кнопки работают сразу: ждать красоту игрок не обязан.
 */
export function resultsScreen(
  art: UiArt,
  d: ResultData,
  sizes: { star: number; car: number },
  sound: { bell: (i: number) => void; star: (i: number, node: HTMLElement) => void; card: () => void },
  on: { again: () => void; next: () => void; menu: () => void },
  /** открыт заново после поворота экрана: всё уже на месте */
  settled = false,
): Screen {
  const r = ru.result;
  const passengers = d.groups * PER_GROUP;

  const photo = el(
    'section',
    { class: 'result result--photo', attrs: { 'aria-label': r.photo } },
    el('h2', { class: 'result__title', text: d.won ? r.won : r.lost }),
    el('div', { class: 'photo', skin: 'photo' }, el('div', { class: 'photo__shot' }, d.shot)),
    d.cause ? el('p', { class: 'result__cause', text: r.cause[d.cause] }) : null,
  );

  const cars = ([0, 1] as const).map((c) => {
    const box = el('span', { class: 'cars__car' });
    const fill = (n: number): void => {
      const key = `car:${c}:${n}`;
      if (art.has(key)) box.replaceChildren(art.placed(key, 39, 40));
      box.dataset.n = String(n);
    };
    fill(0);
    return { box, fill };
  });
  const count = el('p', { class: 'cars__text', text: r.boarded(0) });
  const ride = el(
    'section',
    { class: 'result result--cars', skin: 'card', attrs: { 'aria-label': r.passengers } },
    el('div', { class: 'cars' }, ...cars.map((c) => c.box)),
    count,
  );

  const stars = [0, 1, 2].map(() => {
    const star = el('span', { class: 'stars__star' });
    const mid = { x: sizes.star * 0.55, y: sizes.star * 0.53 };
    star.append(art.placed('star:off', mid.x, mid.y));
    const lit = art.placed('star:on', mid.x, mid.y);
    lit.classList.add('stars__on');
    star.append(lit);
    return star;
  });
  const row = (name: string, value: string, extra = ''): HTMLElement =>
    el('div', { class: `stats__row ${extra}` }, el('dt', { text: name }), el('dd', { text: value }));
  const mid = median(d.stats.answerMs);
  const best = d.endless
    ? d.outcome.bestStreak > 0
      ? row(r.record, r.streak(d.outcome.bestStreak), 'stats__row--wide is-record')
      : null
    : d.outcome.bestMs !== null
      ? row(d.outcome.record ? r.recordNew : r.record, clock(d.outcome.bestMs), 'is-record')
      : null;
  const table = el(
    'dl',
    { class: 'stats' },
    row(r.correct, String(d.stats.correct)),
    row(r.wrong, String(d.stats.wrong)),
    row(r.laid, String(d.stats.laid)),
    row(r.crated, String(d.stats.crated)),
    row(r.replaced, String(d.stats.replaced)),
    row(r.time, clock(d.timeMs)),
    mid === null ? null : row(r.median, r.sec((mid / 1000).toFixed(1).replace('.', ','))),
    best,
  );
  const score = el(
    'section',
    { class: 'result result--stats', skin: 'card' },
    el('div', { class: 'stars', attrs: { role: 'img', 'aria-label': ru.levelStars(d.stars) } }, ...stars),
    table,
  );

  const again = button(
    {
      class: `btn${d.next === null ? '' : ' btn--birch'}`,
      skin: d.next === null ? 'button:blue' : 'button:birch',
      onClick: on.again,
    },
    icon('again'),
    el('span', { text: r.again }),
  );
  const next =
    d.next === null
      ? null
      : button(
          { class: 'btn', skin: 'button:blue', onClick: on.next },
          el('span', { text: r.next }),
          icon('play'),
        );
  const home = button(
    { class: 'round-button', skin: 'round:birch', onClick: on.menu, label: ru.menu },
    icon('home'),
  );
  const news =
    d.outcome.unlocked === null
      ? null
      : el('p', { class: 'results__news result', text: r.unlocked(d.outcome.unlocked) });

  const root = el(
    'div',
    { class: 'screen results', attrs: { role: 'dialog', 'aria-label': d.won ? r.won : r.lost } },
    el('div', { class: 'results__cards' }, photo, el('div', { class: 'results__side' }, ride, score, news)),
    el('div', { class: 'results__buttons pop' }, home, again, next),
  );

  const timers: ReturnType<typeof setTimeout>[] = [];
  const at = (ms: number, f: () => void): void => void timers.push(setTimeout(f, ms));

  return {
    root,
    focus: next ?? again,
    back: on.menu,
    dim: true,
    blur: true,
    visible() {
      if (settled) {
        for (const card of [photo, ride, score, news]) card?.classList.add('is-in');
        cars.forEach((c, i) => c.fill(Math.min(PER_GROUP, Math.max(0, passengers - i * PER_GROUP))));
        count.textContent = r.boarded(passengers);
        stars.slice(0, d.stars).forEach((s) => s.classList.add('is-on'));
        return;
      }
      photo.classList.add('is-in');
      sound.card();
      at(420, () => {
        ride.classList.add('is-in');
        sound.card();
      });
      // пассажиры выглядывают по одному, звоночки — всё выше
      let t = 760;
      for (let i = 0; i < passengers; i++, t += 130) {
        at(t, () => {
          const car = cars[Math.floor(i / PER_GROUP)]!;
          car.fill((i % PER_GROUP) + 1);
          car.box.classList.remove('is-pop');
          void car.box.offsetWidth;
          car.box.classList.add('is-pop');
          count.textContent = r.boarded(i + 1);
          sound.bell(i);
        });
      }
      at(t + 60, () => {
        score.classList.add('is-in');
        sound.card();
      });
      t += 360;
      for (let i = 0; i < d.stars; i++, t += 300) {
        at(t, () => {
          stars[i]!.classList.add('is-on');
          sound.star(i, stars[i]!);
        });
      }
      if (news) at(t, () => news.classList.add('is-in'));
    },
    closed: () => timers.forEach(clearTimeout),
  };
}
