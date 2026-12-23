import { el } from './dom';

/** Место, где может блеснуть: доли ширины и высоты элемента */
interface Spot {
  target: HTMLElement;
  /** среднее время между бликами, мс */
  every: number;
  size: number;
  next: number;
}

/**
 * Искорки на лаке и латуни в интерфейсе. Элемент помечается `data-twinkle="мс"`, и на нём время
 * от времени вспыхивает звёздочка — чаще по верхней кромке, куда светит лампа.
 */
export class Twinkle {
  private spots: Spot[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  calm = false;

  /** Найти всё, что умеет блестеть, внутри экрана */
  watch(root: HTMLElement): void {
    this.spots = [...root.querySelectorAll<HTMLElement>('[data-twinkle]')].map((target) => {
      const every = Number(target.dataset.twinkle) || 1500;
      return {
        target,
        every,
        size: Number(target.dataset.twinkleSize) || 26,
        next: performance.now() + 500 + Math.random() * every * 0.6,
      };
    });
    if (this.spots.length && !this.timer) this.timer = setInterval(() => this.tick(), 120);
    if (!this.spots.length) this.stop();
  }

  private tick(): void {
    const now = performance.now();
    this.spots = this.spots.filter((s) => s.target.isConnected);
    if (!this.spots.length) return this.stop();
    if (this.calm || document.hidden) return;
    for (const s of this.spots)
      if (now >= s.next) {
        s.next = now + s.every * (0.45 + Math.random() * 1.1);
        this.flash(s.target, s.size);
      }
  }

  /** Одна вспышка; координаты — доли элемента */
  flash(
    target: HTMLElement,
    size: number,
    x = 0.06 + Math.random() * 0.88,
    y = 0.12 + Math.random() ** 1.7 * 0.6,
  ): void {
    if (this.calm) return;
    const star = el('i', { class: 'twinkle', attrs: { 'aria-hidden': 'true' } });
    const d = size * (0.7 + Math.random() * 0.6);
    Object.assign(star.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${d}px`, height: `${d}px` });
    star.addEventListener('animationend', () => star.remove());
    target.append(star);
    // если анимации выключены, событие может не прийти
    setTimeout(() => star.remove(), 1400);
  }

  /** Сноп искр: звезда зажглась, открылся уровень */
  burst(target: HTMLElement, n = 7, size = 22): void {
    if (this.calm) return;
    for (let i = 0; i < n; i++)
      setTimeout(
        () => {
          const a = (i / n) * Math.PI * 2 + Math.random();
          this.flash(target, size, 0.5 + Math.cos(a) * 0.62, 0.5 + Math.sin(a) * 0.62);
        },
        40 * i + Math.random() * 60,
      );
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
