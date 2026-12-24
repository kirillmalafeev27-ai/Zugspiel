import type { PieceKind } from '../core/pieces';
import { ru } from '../i18n/ru';
import { UI_PX, traySlots } from '../art/recipes/ui';
import { button, el, icon } from './dom';

export interface HudState {
  current: PieceKind;
  /** положение текущего куска: как ляжет, если клетка выбрана */
  rot: number;
  next: readonly PieceKind[];
  crate: boolean;
  /** клетка выбрана */
  aimed: boolean;
  /** секунд до выезда; null — уже в пути */
  depart: number | null;
  /** какие группы уже в вагонах, по порядку посадки */
  boarded: number;
}

export interface HudPictures {
  piece(kind: PieceKind, rot: number, scale?: number): HTMLCanvasElement;
  /** во сколько раз следующие куски мельче текущего */
  nextScale: number;
  person(slot: number): HTMLCanvasElement;
  /** ящик, поставленный серединой в точку (x, y) */
  crate(x: number, y: number): HTMLCanvasElement;
}

/** Полка над полем: лоток с кусками, ящик, места для пассажиров, часы и пауза (план 11.3) */
export class QueueWidget {
  readonly root: HTMLElement;
  private readonly tray: HTMLElement;
  private readonly slots: HTMLElement[];
  readonly current: HTMLButtonElement;
  readonly crate: HTMLButtonElement;
  private readonly crateArt: HTMLElement;
  private readonly pegs: HTMLElement;
  private readonly seats: HTMLElement[];
  private readonly clock: HTMLElement;
  private readonly clockText: HTMLElement;
  readonly pause: HTMLButtonElement;
  private pictures: HudPictures | null = null;
  private shown = '';
  private seated = -1;
  private second = -1;

  constructor(on: { clear: () => void; crate: () => void; pause: () => void }) {
    this.current = button({ class: 'tray__slot tray__slot--now', onClick: on.clear });
    this.slots = [this.current, el('div', { class: 'tray__slot' }), el('div', { class: 'tray__slot' })];
    this.tray = el(
      'div',
      { class: 'tray', skin: 'tray', attrs: { role: 'group', 'aria-label': ru.hud.label } },
      ...this.slots,
    );
    this.crateArt = el('span', { class: 'crate__art' });
    this.crate = button(
      { class: 'crate', onClick: on.crate, label: `${ru.hud.crate}. ${ru.hud.crateHint}` },
      this.crateArt,
      el('span', { class: 'crate__label', text: ru.hud.crate }),
    );
    this.seats = [0, 1].map(() => el('span', { class: 'pegs__seat' }, icon('person', 'pegs__empty')));
    this.pegs = el('div', { class: 'pegs', skin: 'pegs', attrs: { role: 'img' } }, ...this.seats);
    this.clockText = el('span', { class: 'clock__text' });
    this.clock = el('div', { class: 'clock', skin: 'clock', attrs: { role: 'timer' } }, this.clockText);
    this.pause = button(
      { class: 'round-button', skin: 'round:birch', onClick: on.pause, label: ru.hud.pause },
      icon('pause'),
    );
    this.root = el(
      'div',
      { class: 'hud' },
      this.tray,
      this.crate,
      el('span', { class: 'hud__space' }),
      this.pegs,
      this.clock,
      this.pause,
    );
  }

  setPictures(p: HudPictures): void {
    this.pictures = p;
    this.shown = '';
    this.seated = -1;
    const { offsetWidth: w, offsetHeight: h } = this.crateArt;
    this.crateArt.replaceChildren(p.crate(w / 2, h * 0.72));
  }

  /** Лоток меряется от высоты полки, но уступает место соседям: на узком экране полка в один ряд */
  layout(h: number, width: number): void {
    const others = (h < 60 ? 186 : 200) + 5 * 6;
    const w = Math.round(Math.min(h * 2.24, width - others));
    this.tray.style.width = `${w}px`;
    this.tray.style.height = `${h}px`;
    traySlots(w / UI_PX, h / UI_PX).forEach((s, i) => {
      const d = s.size * UI_PX;
      Object.assign(this.slots[i]!.style, {
        width: `${d}px`,
        height: `${d}px`,
        left: `${w / 2 + s.x * UI_PX - d / 2}px`,
        top: `${h / 2 + s.y * UI_PX - d / 2}px`,
      });
    });
    this.shown = '';
  }

  update(s: HudState): void {
    const key = `${s.current}${s.rot}|${s.next.join()}`;
    if (key !== this.shown && this.pictures) {
      const turned = this.shown.split('|')[1] === s.next.join() && this.shown !== '';
      this.shown = key;
      const list: [PieceKind, number][] = [
        [s.current, s.rot],
        ...s.next.map((k): [PieceKind, number] => [k, 0]),
      ];
      list.forEach(([kind, rot], i) => {
        const slot = this.slots[i];
        if (!slot) return;
        if (turned && i > 0) return;
        const art = this.pictures!.piece(kind, rot, i ? this.pictures!.nextScale : 1);
        art.classList.add('tray__piece', turned ? 'tray__piece--turn' : 'tray__piece--slide');
        slot.replaceChildren(art);
        if (i) slot.setAttribute('title', ru.hud.next(ru.piece[kind]));
      });
      this.current.setAttribute('aria-label', ru.hud.current(ru.piece[s.current]));
    }
    this.current.classList.toggle('is-aimed', s.aimed);
    this.crate.classList.toggle('is-on', s.crate);
    this.crate.setAttribute('aria-pressed', String(s.crate));

    if (s.boarded !== this.seated && this.pictures) {
      const from = Math.max(0, this.seated);
      this.seated = s.boarded;
      this.pegs.setAttribute('aria-label', ru.hud.passengers(s.boarded));
      this.seats.forEach((seat, i) => {
        if (i < s.boarded) {
          const art = this.pictures!.person(i);
          if (i >= from) art.classList.add('pegs__person--in');
          seat.replaceChildren(art);
        } else seat.replaceChildren(icon('person', 'pegs__empty'));
      });
    }

    const second = s.depart === null ? -1 : Math.max(0, Math.ceil(s.depart));
    if (second !== this.second) {
      this.second = second;
      this.clock.classList.toggle('is-gone', second < 0);
      if (second >= 0) {
        const long = second >= 100;
        this.clockText.textContent = long
          ? `${Math.floor(second / 60)}:${String(second % 60).padStart(2, '0')}`
          : String(second);
        this.clock.classList.toggle('is-long', long);
        this.clock.setAttribute('aria-label', ru.hud.clock(second));
        this.clock.classList.toggle('is-soon', second <= 10);
      }
    }
  }

  setPaused(on: boolean): void {
    this.root.classList.toggle('is-blurred', on);
  }

  /** Пассажиры сели: табличка подпрыгивает */
  cheer(): void {
    this.pegs.classList.remove('is-cheering');
    void this.pegs.offsetWidth;
    this.pegs.classList.add('is-cheering');
  }
  /** Кусок влетел в ящик */
  bump(): void {
    this.crate.classList.remove('is-bumped');
    void this.crate.offsetWidth;
    this.crate.classList.add('is-bumped');
  }
}
