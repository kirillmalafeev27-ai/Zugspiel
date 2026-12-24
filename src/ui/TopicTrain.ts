import { BRICKS_WAGON, HORN_WAGON, WAGON, liftOf } from '../art/recipes/topics';
import { ru } from '../i18n/ru';
import type { UiArt } from './UiArt';
import { button, el, icon } from './dom';

/** CSS-пикселей в единице модели и размеры вагона на экране */
export const TRAIN_PX = 80;
const LONG = WAGON.length * TRAIN_PX;
const TALL = 92;
/** рельсы — на этой высоте от низа вагона */
const GROUND = 8;
const RADIUS = WAGON.wheelR * TRAIN_PX;

export interface Load {
  /** что в вагоне: тема, порядок слов или аудирование */
  key: string;
  text: string;
  lang: 'de' | 'ru';
  kind: 'topic' | 'order' | 'audio';
}

interface Wagon {
  root: HTMLElement;
  wheels: HTMLElement[];
  paint: number;
}

/**
 * Состав на экране тем: выбрал тему — подъехал вагон с её названием, нажал на вагон — отцепил.
 * Движения играет Web Animations: колёса крутятся ровно настолько, сколько вагон проехал.
 */
export class TopicTrain {
  readonly root: HTMLElement;
  private readonly strip: HTMLElement;
  private readonly rake: HTMLElement;
  private readonly loco: HTMLElement;
  private readonly spare: HTMLElement;
  private readonly wagons = new Map<string, Wagon>();
  calm = false;
  /** вагон встал на место — лязгнула сцепка */
  onCouple: () => void = () => undefined;

  constructor(
    private readonly art: UiArt,
    private readonly drop: (key: string) => void,
  ) {
    const puffs = [0, 1, 2].map((i) => {
      const p = el('i', { class: 'loading__puff' });
      p.style.animationDelay = `${i * 0.7}s`;
      return p;
    });
    this.loco = el('span', { class: 'rake__loco' }, ...puffs, art.placed('topics:loco', 54, TALL - GROUND));
    this.spare = el('span', { class: 'rake__spare', text: ru.quiz.spare });
    this.rake = el('div', { class: 'rake' }, this.loco, this.spare);
    this.strip = el('div', { class: 'diorama__strip' }, this.rake);
    const far = [
      ['topics:tree1', 0.13, 0.62],
      ['topics:house', 0.33, 0.6],
      ['topics:tree0', 0.47, 0.74],
      ['topics:tree1', 0.72, 0.7],
      ['topics:tree0', 0.9, 0.58],
    ] as const;
    this.root = el(
      'div',
      { class: 'diorama' },
      el('div', { class: 'diorama__hills' }),
      ...far.map(([key, x, scale]) => {
        const spot = el('span', { class: 'diorama__far' }, art.placed(key, 0, 0, scale));
        spot.style.left = `${x * 100}%`;
        return spot;
      }),
      el('div', { class: 'diorama__rails' }),
      this.strip,
      el('div', { class: 'diorama__frame', skin: 'window' }),
    );
  }

  /** Привести состав в соответствие выбору. `quiet` — сразу на местах, без представления */
  set(loads: readonly Load[], quiet = false): void {
    const still = quiet || this.calm;
    const before = new Map([...this.wagons].map(([key, w]) => [key, w.root.offsetLeft]));
    const wanted = new Set(loads.map((l) => l.key));
    for (const [key, w] of this.wagons)
      if (!wanted.has(key)) {
        this.wagons.delete(key);
        this.uncouple(w, still);
      }
    const fresh: Wagon[] = [];
    loads.forEach((load, i) => {
      let w = this.wagons.get(load.key);
      if (!w) {
        w = this.build(load);
        this.wagons.set(load.key, w);
        fresh.push(w);
      }
      // порядок в составе — как в списке
      const at = this.rake.children[i + 1];
      if (at !== w.root) this.rake.insertBefore(w.root, at ?? null);
    });
    this.spare.hidden = loads.length > 0;
    this.rake.append(this.spare);
    if (still) return;
    for (const [key, w] of this.wagons) {
      const from = before.get(key);
      if (from !== undefined && from !== w.root.offsetLeft) this.roll(w, from - w.root.offsetLeft, 420);
    }
    const [last] = fresh.slice(-1);
    if (!last) return;
    const { strip } = this;
    const right = last.root.offsetLeft + LONG + 14;
    if (right > strip.scrollLeft + strip.clientWidth || last.root.offsetLeft < strip.scrollLeft)
      strip.scrollTo({ left: right - strip.clientWidth, behavior: 'smooth' });
    for (const w of fresh) this.roll(w, strip.clientWidth * 0.9 + 60, 820, true);
  }

  /** Поехали: состав трогается и уходит за раму */
  leave(): void {
    if (this.calm) return;
    const far = -(this.strip.clientWidth + this.rake.scrollWidth);
    this.rake.animate([{ transform: 'none' }, { transform: `translateX(${far}px)` }], {
      duration: 1900,
      easing: 'cubic-bezier(0.7, 0, 0.9, 0.6)',
      fill: 'forwards',
    });
    for (const w of this.wagons.values()) this.spin(w, -far, 1900, 'cubic-bezier(0.7, 0, 0.9, 0.6)');
    this.loco.classList.add('is-working');
  }

  private build({ key, text, lang, kind }: Load): Wagon {
    const { art } = this;
    const used = new Set([...this.wagons.values()].map((w) => w.paint));
    const paint =
      kind === 'order'
        ? BRICKS_WAGON
        : kind === 'audio'
          ? HORN_WAGON
          : [0, 1, 2, 3, 4].find((i) => !used.has(i))!;
    const y = TALL - GROUND;
    const { near } = WAGON;
    const wheels = WAGON.axles.map((x) => {
      const w = el('i', { class: 'wagon__wheel' }, art.placed('topics:wheel', 0, 0, 1, false));
      w.style.left = `${LONG / 2 + x * TRAIN_PX}px`;
      w.style.top = `${y - liftOf(near.wheel, WAGON.railZ + WAGON.wheelR) * TRAIN_PX}px`;
      return w;
    });
    const label = el('span', { class: 'wagon__label', text, attrs: { lang } });
    const { z, w, h } = WAGON.label;
    Object.assign(label.style, {
      left: `${LONG / 2 - (w * TRAIN_PX) / 2 + 3}px`,
      top: `${y - liftOf(near.label, z + h / 2) * TRAIN_PX + 3}px`,
      width: `${w * TRAIN_PX - 6}px`,
      height: `${h * TRAIN_PX - 5}px`,
    });
    const root = button(
      { class: 'wagon', onClick: () => this.drop(key), label: ru.quiz.uncouple(text) },
      art.placed(`topics:wagon${paint}`, LONG / 2, y),
      ...wheels,
      label,
      el('span', { class: 'wagon__drop' }, icon('cross')),
    );
    root.style.width = `${LONG}px`;
    return { root, wheels, paint };
  }

  /** Вагон прокатывается от сдвига `dx` на своё место */
  private roll(w: Wagon, dx: number, duration: number, arrive = false): void {
    const easing = arrive ? 'cubic-bezier(0.15, 0.7, 0.3, 1)' : 'cubic-bezier(0.3, 0, 0.3, 1)';
    const run = w.root.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], {
      duration,
      easing,
    });
    this.spin(w, dx, duration, easing);
    if (!arrive) return;
    run.finished
      .then(() => {
        this.onCouple();
        // толчок прокатывается по всему составу
        this.rake.animate(
          [
            { transform: 'none' },
            { transform: 'translateX(-4px)' },
            { transform: 'translateX(1px)' },
            { transform: 'none' },
          ],
          { duration: 260, easing: 'ease-out' },
        );
      })
      .catch(() => undefined);
  }

  private spin(w: Wagon, dx: number, duration: number, easing: string): void {
    const turns = dx / RADIUS;
    for (const wheel of w.wheels)
      wheel.animate([{ rotate: `${turns}rad` }, { rotate: '0rad' }], { duration, easing });
  }

  private uncouple(w: Wagon, still: boolean): void {
    if (still) return w.root.remove();
    // отцепленный вагон не держит место: остальные сразу подъезжают
    const { offsetLeft } = w.root;
    Object.assign(w.root.style, { position: 'absolute', left: `${offsetLeft}px`, pointerEvents: 'none' });
    w.root
      .animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(26px) rotate(4deg) scale(0.9)' }], {
        duration: 260,
        easing: 'ease-in',
        fill: 'forwards',
      })
      .finished.then(
        () => w.root.remove(),
        () => w.root.remove(),
      );
  }
}
