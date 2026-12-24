import { BRICKS_WAGON, HORN_WAGON, RUNNING, WAGON, liftOf } from '../art/recipes/topics';
import { ru } from '../i18n/ru';
import type { QuizConfig } from '../shared/questions/topics';
import type { UiArt } from './UiArt';
import { button, el, icon } from './dom';

export interface Load {
  /** что в вагоне: тема, порядок слов или аудирование */
  key: string;
  text: string;
  lang: 'de' | 'ru';
  kind: 'topic' | 'order' | 'audio';
}

/** Что выбрано — то и едет: по вагону на тему */
export const loadsOf = (c: QuizConfig): Load[] => [
  ...c.grammarTopics.map((t): Load => ({ key: t, text: t, lang: 'de', kind: 'topic' })),
  ...(c.wortstellung ? [{ key: 'order', text: ru.quiz.order, lang: 'ru', kind: 'order' } as const] : []),
  ...(c.listening ? [{ key: 'audio', text: ru.quiz.listening, lang: 'ru', kind: 'audio' } as const] : []),
];

interface Wheel {
  node: HTMLElement;
  /** радиус в единицах модели */
  r: number;
}
interface Wagon {
  root: HTMLElement;
  label: HTMLElement;
  wheels: Wheel[];
  paint: number;
}

/** Высота паровоза с трубой и самого высокого вагона — в единицах модели */
const TALL = 1.12;
const LOCO = 1.36;
/** Буквы на дощечке: от крупных к мелким, берутся первые, которые помещаются */
const LETTERS = [15, 14, 13, 12, 11, 10.5, 10, 9.5, 9, 8.5];
const ROLL = { shift: 420, arrive: 820, leave: 1900, jolt: 260, drop: 260 } as const;
const DEPART = 'cubic-bezier(0.7, 0, 0.9, 0.6)';
/** ход состава, который едет, пока готовятся задания: единиц модели в секунду */
const CRUISE = 0.62;
/** на сколько отрезков делится оборот дышла */
const STEPS = 16;

/**
 * Состав на фанерной диораме: каждая выбранная тема — вагон с дощечкой. На экране тем вагоны
 * подъезжают и отцепляются, а пока готовятся задания, состав едет мимо холмов. Движения играет
 * Web Animations: колёса крутятся ровно настолько, сколько проехали.
 */
export class TopicTrain {
  readonly root: HTMLElement;
  private readonly strip: HTMLElement;
  private readonly rake: HTMLElement;
  private readonly loco: HTMLElement;
  private readonly spare: HTMLElement;
  private readonly gear: Wheel[];
  private readonly rod: HTMLElement;
  private readonly wagons = new Map<string, Wagon>();
  private readonly scale: number;
  calm = false;
  /** вагон встал на место — лязгнула сцепка */
  onCouple: () => void = () => undefined;

  /**
   * `px` — CSS-пикселей в единице модели: испечено может быть и крупнее. Без `drop` вагоны просто
   * едут, нажать на них нельзя.
   */
  constructor(
    private readonly art: UiArt,
    private readonly px: number,
    private readonly drop: ((key: string) => void) | null = null,
  ) {
    this.scale = px / art.cssOf('topics:loco');
    const middle = (LOCO / 2) * px;
    const { drivers, driverR, pilot, pilotR, rod } = RUNNING;
    this.gear = [
      ...drivers.map(({ x, lift }) => this.wheel('driver', middle + x * px, lift, driverR)),
      this.wheel('pilot', middle + pilot.x * px, pilot.lift, pilotR),
    ];
    this.rod = el('i', { class: 'rake__wheel' }, this.picture('rod', rod.crank * px, 0));
    this.place(this.rod, middle + rod.x * px, rod.lift);
    const puffs = [0, 1, 2].map((i) => {
      const p = el('i', { class: 'rake__puff' });
      p.style.animationDelay = `${i * 0.9}s`;
      return p;
    });
    this.loco = el(
      'span',
      { class: 'rake__loco' },
      ...puffs,
      this.picture('loco', middle, TALL * px),
      ...this.gear.map((g) => g.node),
      this.rod,
    );
    this.spare = el('span', { class: 'rake__spare', text: ru.quiz.spare });
    this.rake = el('div', { class: 'rake' }, this.loco, this.spare);
    this.strip = el('div', { class: 'diorama__strip' }, this.rake);
    const far = [
      ['tree1', 0.09, 0.5],
      ['house', 0.36, 0.56],
      ['tree0', 0.46, 0.56],
      ['tree1', 0.74, 0.56],
      ['tree0', 0.93, 0.48],
    ] as const;
    this.root = el(
      'div',
      { class: 'diorama' },
      el(
        'div',
        { class: 'diorama__view' },
        el('div', { class: 'diorama__back', skin: 'meadow' }),
        ...far.map(([key, x, scale]) => {
          const spot = el('span', { class: 'diorama__far' }, this.picture(key, 0, 0, scale));
          spot.style.left = `${x * 100}%`;
          return spot;
        }),
        this.strip,
      ),
      el('div', { class: 'diorama__frame', skin: 'window' }),
    );
    for (const [name, units] of [
      ['--tall', TALL],
      ['--loco', LOCO],
      ['--long', WAGON.length],
    ] as const)
      this.root.style.setProperty(name, `${units * px}px`);
  }

  private picture(key: string, x: number, y: number, scale = 1): HTMLCanvasElement {
    return this.art.placed(`topics:${key}`, x, y, scale * this.scale, false);
  }
  /** Поставить деталь осью в точку: `lift` — на сколько единиц она выше полотна */
  private place(node: HTMLElement, x: number, lift: number): void {
    node.style.left = `${x}px`;
    node.style.top = `${(TALL - lift) * this.px}px`;
  }
  private wheel(key: string, x: number, lift: number, r: number): Wheel {
    const node = el('i', { class: 'rake__wheel' }, this.picture(key, 0, 0));
    this.place(node, x, lift);
    return { node, r };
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
    let last: HTMLElement = this.loco;
    for (const load of loads) {
      let w = this.wagons.get(load.key);
      if (!w) {
        w = this.build(load);
        this.wagons.set(load.key, w);
        fresh.push(w);
      }
      // порядок в составе — как в списке
      if (last.nextElementSibling !== w.root) last.after(w.root);
      last = w.root;
    }
    for (const w of fresh) fit(w.label);
    this.spare.hidden = loads.length > 0;
    if (still) return;
    for (const [key, w] of this.wagons) {
      const from = before.get(key);
      if (from !== undefined && from !== w.root.offsetLeft)
        this.roll(w, from - w.root.offsetLeft, ROLL.shift);
    }
    const newest = fresh.at(-1)?.root;
    if (!newest) return;
    const { strip } = this;
    const right = newest.offsetLeft + newest.offsetWidth + 14;
    if (right > strip.scrollLeft + strip.clientWidth || newest.offsetLeft < strip.scrollLeft)
      strip.scrollTo({ left: right - strip.clientWidth, behavior: 'smooth' });
    for (const w of fresh) this.roll(w, strip.clientWidth * 0.9 + 60, ROLL.arrive, true);
  }

  /** Поехали: состав трогается и уходит за раму */
  leave(): void {
    if (this.calm) return;
    const far = this.strip.clientWidth + this.rake.offsetWidth;
    const timing = { duration: ROLL.leave, easing: DEPART, fill: 'forwards' } as const;
    this.rake.animate([{ transform: 'none' }, { transform: `translateX(${-far}px)` }], timing);
    for (const w of [...this.gear, ...this.wheelsOfWagons]) turn(w.node, 0, -far / (w.r * this.px), timing);
    this.crank(far / (RUNNING.driverR * this.px), timing);
  }

  /** Состав проезжает диораму насквозь и появляется снова: ждать веселее, когда что-то едет */
  cruise(): void {
    if (this.calm) return;
    const { rake, px } = this;
    const from = this.strip.clientWidth;
    const far = from + rake.offsetWidth;
    const speed = CRUISE * px;
    rake.animate(
      [{ transform: `translateX(${from}px)` }, { transform: `translateX(${-rake.offsetWidth}px)` }],
      // начинает не из-за рамы, а сразу на виду
      { duration: (far / speed) * 1000, iterations: Infinity, iterationStart: (from - 12) / far },
    );
    const lap = (r: number): KeyframeAnimationOptions => ({
      duration: ((Math.PI * 2 * r) / CRUISE) * 1000,
      iterations: Infinity,
    });
    for (const w of [...this.gear, ...this.wheelsOfWagons]) turn(w.node, 0, -Math.PI * 2, lap(w.r));
    this.crank(Math.PI * 2, lap(RUNNING.driverR));
  }

  private get wheelsOfWagons(): Wheel[] {
    return [...this.wagons.values()].flatMap((w) => w.wheels);
  }

  /** Дышло держится за пальцы колёс: само не вертится, а ходит по кругу */
  private crank(angle: number, timing: KeyframeAnimationOptions): void {
    const r = RUNNING.rod.crank * this.px;
    const n = Math.max(STEPS, Math.round((angle / (Math.PI * 2)) * STEPS));
    const frames = Array.from({ length: n + 1 }, (_, i): Keyframe => {
      // влево — против часовой стрелки; в покое палец смотрит вправо
      const a = (i / n) * angle;
      return { transform: `translate(${(Math.cos(a) - 1) * r}px, ${-Math.sin(a) * r}px)` };
    });
    this.rod.animate(frames, timing);
  }

  private build({ key, text, lang, kind }: Load): Wagon {
    const { px, drop } = this;
    const used = new Set([...this.wagons.values()].map((w) => w.paint));
    const paint =
      kind === 'order'
        ? BRICKS_WAGON
        : kind === 'audio'
          ? HORN_WAGON
          : [0, 1, 2, 3, 4].find((i) => !used.has(i))!;
    const { near, label: board, length, axles, railZ, wheelR } = WAGON;
    const middle = (length / 2) * px;
    const lift = liftOf(near.wheel, railZ + wheelR);
    const wheels = axles.map((x) => this.wheel('wheel', middle + x * px, lift, wheelR));
    // бумага с названием лежит на дощечке и чуть меньше неё: по краям видна краска вагона
    const label = el('span', { class: 'wagon__label', attrs: { lang } }, el('span', { text }));
    const w = board.w * px - 6;
    const h = board.h * px - 5;
    Object.assign(label.style, {
      left: `${middle - w / 2}px`,
      top: `${(TALL - liftOf(near.label, board.z)) * px - h / 2}px`,
      width: `${w}px`,
      height: `${h}px`,
    });
    const parts = [
      this.picture(`wagon${paint}`, middle, TALL * px),
      ...wheels.map((x) => x.node),
      label,
      drop && el('span', { class: 'wagon__drop' }, icon('cross')),
    ];
    const root = drop
      ? button({ class: 'wagon', onClick: () => drop(key), label: ru.quiz.uncouple(text) }, ...parts)
      : el('span', { class: 'wagon' }, ...parts);
    return { root, label, wheels, paint };
  }

  /** Вагон прокатывается от сдвига `dx` на своё место */
  private roll(w: Wagon, dx: number, duration: number, arrive = false): void {
    const easing = arrive ? 'cubic-bezier(0.15, 0.7, 0.3, 1)' : 'cubic-bezier(0.3, 0, 0.3, 1)';
    const timing = { duration, easing };
    const run = w.root.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], timing);
    for (const { node, r } of w.wheels) turn(node, dx / (r * this.px), 0, timing);
    if (!arrive) return;
    run.finished
      .then(() => {
        if (!w.root.isConnected) return;
        this.onCouple();
        // толчок прокатывается по всему составу
        this.rake.animate(
          [
            { transform: 'none' },
            { transform: 'translateX(-4px)' },
            { transform: 'translateX(1px)' },
            { transform: 'none' },
          ],
          { duration: ROLL.jolt, easing: 'ease-out' },
        );
      })
      .catch(() => undefined);
  }

  private uncouple(w: Wagon, still: boolean): void {
    if (still) return w.root.remove();
    // отцепленный вагон не держит место: остальные сразу подъезжают
    const { offsetLeft } = w.root;
    Object.assign(w.root.style, { position: 'absolute', left: `${offsetLeft}px`, pointerEvents: 'none' });
    const gone = (): void => w.root.remove();
    w.root
      .animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(26px) rotate(4deg) scale(0.9)' }], {
        duration: ROLL.drop,
        easing: 'ease-in',
        fill: 'forwards',
      })
      .finished.then(gone, gone);
  }
}

const turn = (node: HTMLElement, from: number, to: number, timing: KeyframeAnimationOptions): void =>
  void node.animate([{ rotate: `${from}rad` }, { rotate: `${to}rad` }], timing);

/** Подобрать буквы под дощечку: названия тем бывают в сорок букв */
function fit(label: HTMLElement): void {
  for (const size of LETTERS) {
    label.style.fontSize = `${size}px`;
    if (label.scrollWidth <= label.clientWidth && label.scrollHeight <= label.clientHeight) return;
  }
}
