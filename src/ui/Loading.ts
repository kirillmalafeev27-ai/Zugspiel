import { palette } from '../config/palette';
import { ru } from '../i18n/ru';
import { tips } from '../i18n/tips.ru';
import { el } from './dom';

const NS = 'http://www.w3.org/2000/svg';
const P = palette.loco;

/** Паровозик загрузки — пока настоящие игрушки ещё вытачиваются */
function loco(): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 124 88');
  svg.setAttribute('class', 'loading__loco');
  svg.setAttribute('aria-hidden', 'true');
  const add = (name: string, attrs: Record<string, string | number>, parent: Element = svg): SVGElement => {
    const n = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    parent.append(n);
    return n;
  };
  add('rect', { x: 30, y: 34, width: 66, height: 30, rx: 13, fill: P.body });
  add('rect', { x: 34, y: 37, width: 58, height: 9, rx: 4.5, fill: palette.white, opacity: 0.22 });
  add('rect', { x: 52, y: 32, width: 5, height: 34, fill: P.brass });
  add('rect', { x: 10, y: 20, width: 32, height: 44, rx: 5, fill: P.body });
  add('rect', { x: 5, y: 13, width: 42, height: 10, rx: 5, fill: P.cab });
  add('rect', { x: 17, y: 28, width: 18, height: 15, rx: 4, fill: palette.house.window });
  add('path', { d: 'M76 36l-3-20h16l-3 20z', fill: P.chimney });
  add('rect', { x: 70, y: 10, width: 22, height: 8, rx: 4, fill: P.brass });
  add('circle', { cx: 65, cy: 33, r: 6, fill: P.brass });
  add('circle', { cx: 96, cy: 48, r: 5, fill: palette.ivory.lamp });
  add('path', { d: 'M94 62h14l8 13H90z', fill: P.brass });
  add('rect', { x: 8, y: 62, width: 92, height: 7, rx: 3, fill: P.cab });
  for (const [cx, r] of [
    [26, 14],
    [57, 11],
    [82, 11],
  ] as const) {
    const wheel = add('g', { class: 'loading__wheel', style: `transform-origin:${cx}px ${86 - r}px` });
    add('circle', { cx, cy: 86 - r, r, fill: P.wheels }, wheel);
    add('circle', { cx, cy: 86 - r, r: r * 0.62, fill: palette.metal.spoke }, wheel);
    for (let i = 0; i < 3; i++)
      add(
        'rect',
        {
          x: cx - r * 0.7,
          y: 86 - r - 1.4,
          width: r * 1.4,
          height: 2.8,
          fill: P.wheels,
          transform: `rotate(${i * 60} ${cx} ${86 - r})`,
        },
        wheel,
      );
    add('circle', { cx, cy: 86 - r, r: r * 0.24, fill: P.brass }, wheel);
  }
  return svg;
}

/** Паровозик с клубами пара: едет и по экрану загрузки, и пока готовятся задания */
export function steamEngine(): Element[] {
  const puffs = [0, 1, 2].map((i) => {
    const p = el('i', { class: 'loading__puff' });
    p.style.animationDelay = `${i * 0.5}s`;
    return p;
  });
  return [...puffs, loco()];
}

/** Экран загрузки с фактом (план 11.5.8): паровозик едет, пока вытачиваются игрушки */
export class Loading {
  readonly root: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly what: HTMLElement;
  private at = 0;

  constructor() {
    const tip = tips[Math.floor(Math.random() * tips.length)]!;
    const fact = el('p', { class: 'loading__tip' });
    for (const part of tip.parts)
      fact.append(typeof part === 'string' ? part : el('span', { text: part.de, attrs: { lang: 'de' } }));
    const engine = el('span', { class: 'loading__engine' }, ...steamEngine());
    this.bar = engine;
    this.what = el('p', { class: 'loading__what', text: ru.loading });
    this.root = el(
      'div',
      {
        class: 'loading',
        attrs: {
          role: 'progressbar',
          'aria-label': ru.loading,
          'aria-valuemin': '0',
          'aria-valuemax': '100',
        },
      },
      el('p', { class: 'loading__title', text: ru.title }),
      el('div', { class: 'loading__track' }, engine),
      el(
        'div',
        { class: 'loading__now' },
        el('p', { class: 'loading__sign', text: ru.loadingSign, attrs: { lang: 'de' } }),
        this.what,
      ),
      fact,
    );
    this.progress(0);
  }

  /** 0..1 — назад не едет */
  progress(u: number): void {
    this.at = Math.max(this.at, Math.min(1, u));
    this.bar.style.left = `${8 + this.at * 84}%`;
    this.root.setAttribute('aria-valuenow', String(Math.round(this.at * 100)));
  }

  /** Приехали не туда: вместо «расставляем игрушки» — что случилось */
  fail(text: string): void {
    this.root.classList.add('is-failed');
    this.what.textContent = text;
  }

  done(): void {
    this.root.classList.add('is-gone');
    setTimeout(() => this.root.remove(), 500);
  }
}
