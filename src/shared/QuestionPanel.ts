import { balance } from '../config/balance';
import { button, el, icon } from '../ui/dom';
import type { Question } from './questions/types';

export interface PanelStrings {
  label: string;
  option: (n: number, text: string) => string;
  correct: string;
  wrong: (right: string) => string;
  wait: string;
}

export interface Answer {
  id: string;
  index: number;
  correct: boolean;
  timeMs: number;
}

export type PanelTone = 'lay' | 'crate' | 'free' | 'ready' | 'closed';

const MAX = 4;
const clampTo = (v: number, lo: number, hi: number): number => Math.round(Math.max(lo, Math.min(hi, v)));
const LOOKS = ['bar--in', 'bar--good', 'bar--bad', 'bar--dim'];

/**
 * Панель вопроса — общая для серии (план 11.2). Сама решает только вид и часы: сколько игрок думал
 * с момента, когда вопрос стал активным. Что значит ответ, решает игра.
 */
export class QuestionPanel {
  readonly root: HTMLElement;
  private readonly plaque: HTMLElement;
  private readonly plaqueText: HTMLElement;
  private readonly plaqueIcon: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly promptText: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly bars: { root: HTMLButtonElement; text: HTMLElement; key: HTMLElement }[] = [];
  private readonly live: HTMLElement;
  /** место справа от шапки — для кнопки «Полный ход» */
  readonly aside: HTMLElement;
  private question: Question | null = null;
  private answered = true;
  private shownAt = 0;
  private thinking = 0;
  private since: number | null = null;
  private paused = false;
  private idle = false;
  /** после смены числа вариантов доски нужно примерить заново */
  onResize: () => void = () => undefined;

  constructor(
    private readonly strings: PanelStrings,
    private readonly onAnswer: (a: Answer) => void,
  ) {
    this.plaqueIcon = el('span', { class: 'question__icon' });
    this.plaqueText = el('span', { class: 'question__does' });
    this.plaque = el('div', { class: 'question__plaque', skin: 'plaque' }, this.plaqueIcon, this.plaqueText);
    this.aside = el('div', { class: 'question__aside' });
    this.promptText = el('p', { class: 'question__prompt' });
    this.prompt = el('div', { class: 'question__sign', skin: 'sign' }, this.promptText);
    this.grid = el('div', { class: 'question__options' });
    for (let i = 0; i < MAX; i++) {
      const text = el('span', { class: 'bar__text' });
      const key = el('kbd', { class: 'bar__key', text: String(i + 1) });
      const root = button(
        { class: 'bar', skin: 'bar', skinAlt: 'bar:good bar:bad', onClick: () => this.press(i) },
        key,
        text,
      );
      this.bars.push({ root, text, key });
      this.grid.append(root);
    }
    this.live = el('p', { class: 'sr-only', attrs: { 'aria-live': 'polite' } });
    const head = el('header', { class: 'question__head' }, this.plaque, this.aside);
    const body = el('div', { class: 'question__body' }, this.prompt, this.grid);
    this.root = el(
      'section',
      { class: 'question', skin: 'board', attrs: { role: 'group', 'aria-label': strings.label } },
      head,
      body,
      this.live,
    );
    this.wait();
  }

  /** Вместо вопроса — «Приготовься…» */
  wait(text = this.strings.wait): void {
    this.mark = '';
    this.question = null;
    this.answered = true;
    this.since = null;
    this.promptText.textContent = text;
    this.promptText.lang = 'ru';
    this.root.dataset.state = 'wait';
    for (const b of this.bars) {
      b.root.hidden = false;
      b.root.disabled = true;
      b.text.textContent = '';
      b.root.classList.remove(...LOOKS);
      b.root.removeAttribute('aria-label');
    }
    this.grid.dataset.count = '4';
    this.fit();
  }

  show(q: Question): void {
    this.question = q;
    this.answered = false;
    this.root.dataset.state = 'ask';
    this.promptText.textContent = q.prompt.replaceAll('___', '_____');
    this.promptText.lang = q.promptLang;
    const count = String(q.options.length);
    const short = q.options.every((o) => o.length <= 7);
    this.grid.dataset.count = count;
    this.grid.dataset.short = String(short);
    for (const b of this.bars) b.root.classList.remove(...LOOKS);
    // появление играется заново на каждом вопросе
    void this.grid.offsetWidth;
    this.bars.forEach((b, i) => {
      const option = q.options[i];
      b.root.hidden = option === undefined;
      b.root.classList.add('bar--in');
      b.root.disabled = false;
      if (option === undefined) return;
      b.text.textContent = option;
      b.text.lang = q.optionsLang;
      b.root.setAttribute('aria-label', this.strings.option(i + 1, option));
    });
    this.fit();
    this.onResize();
    this.shownAt = performance.now();
    this.thinking = 0;
    this.since = this.paused || this.idle ? null : this.shownAt;
    this.sync();
  }

  /**
   * Подогнать шрифт: длинные немецкие слова не должны ломать доску (план 11.2.2). Если тесно даже
   * мелкому, доска и бруски делятся высотой: место получает тот, кому нужнее.
   */
  fit(): void {
    const { classList } = this.root;
    classList.remove('is-wordy', 'is-chatty');
    const roomy = this.fitPrompt(16);
    if (!roomy) {
      classList.add('is-wordy');
      this.fitPrompt(12);
    }
    if (!this.fitBars() && roomy) {
      classList.add('is-chatty');
      this.fitBars();
      this.fitPrompt(12);
    }
  }

  private fitPrompt(min: number): boolean {
    const max = clampTo(this.prompt.clientHeight * 0.25, Math.max(min, 18), 34);
    return shrink(this.promptText, this.prompt, max, min);
  }

  private fitBars(): boolean {
    const shown = this.bars.filter((b) => !b.root.hidden);
    const fitAll = (min: number): boolean =>
      shown
        .map((b) => {
          const max = clampTo(b.root.clientHeight * 0.36, 17, 24);
          // сначала — в одну строку: «der Schnee» лучше чуть мельче, чем с переносом
          b.text.style.whiteSpace = 'nowrap';
          if (shrink(b.text, b.root, max, Math.round(max * 0.8))) return true;
          b.text.style.whiteSpace = '';
          return shrink(b.text, b.root, max, min);
        })
        .every(Boolean);
    // варианты — ровня: мельчают вместе, но одно длинное слово не утянет за собой остальные
    const even = (): void => {
      const own = shown.map((b) => parseFloat(b.text.style.fontSize));
      const common = Math.max(Math.min(...own), Math.round(Math.max(...own) * 0.75));
      shown.forEach((b, i) => (b.text.style.fontSize = `${Math.min(own[i]!, common)}px`));
    };
    const { classList } = this.grid;
    classList.remove('is-tight');
    let ok = fitAll(13);
    if (!ok) {
      // словам нужнее место, чем подсказкам клавиш
      classList.add('is-tight');
      ok = fitAll(12);
    }
    even();
    return ok;
  }

  press(i: number): void {
    const q = this.question;
    if (!q || this.answered || this.paused || this.idle || i >= q.options.length) return;
    const now = performance.now();
    // защита от двойного тапа по только что появившемуся вопросу
    if (now - this.shownAt < balance.question.guardMs) return;
    this.answered = true;
    const timeMs = this.thinking + (this.since === null ? 0 : now - this.since);
    this.since = null;
    const correct = i === q.correctIndex;
    this.bars.forEach((b, k) => {
      b.root.disabled = true;
      b.root.classList.toggle('bar--good', k === q.correctIndex);
      b.root.classList.toggle('bar--bad', !correct && k === i);
      b.root.classList.toggle('bar--dim', k !== i && k !== q.correctIndex);
    });
    this.root.dataset.state = correct ? 'right' : 'wrong';
    this.live.textContent = correct ? this.strings.correct : this.strings.wrong(q.options[q.correctIndex]!);
    this.onAnswer({ id: q.id, index: i, correct, timeMs });
  }

  /** Шапка: что сделает верный ответ (план 2.3.4). `key` — чем картинка отличается от прошлой. */
  setHeader(tone: PanelTone, text: string, key = '', picture: (() => Node) | null = null): void {
    const mark = `${tone}|${text}|${key}`;
    if (this.mark === mark) return;
    this.mark = mark;
    this.plaque.dataset.tone = tone;
    this.plaqueText.textContent = text;
    this.plaqueIcon.replaceChildren(...(picture ? [picture()] : tone === 'closed' ? [icon('check')] : []));
  }
  private mark = '';

  /** Слово-звук над панелью при ошибке */
  oops(word: HTMLElement): void {
    word.classList.add('question__oops');
    this.root.append(word);
    setTimeout(() => word.remove(), balance.question.wrongFeedbackMs);
  }

  /** Все раскладки брусков по очереди — чтобы доски под них испеклись заранее */
  variants(): (() => void)[] {
    const set = (count: number, short: boolean) => () => {
      this.grid.dataset.count = String(count);
      this.grid.dataset.short = String(short);
      this.bars.forEach((b, i) => (b.root.hidden = i >= count));
    };
    return [set(2, true), set(3, true), set(3, false), set(4, true)];
  }

  /** Готовое действие: бруски бледнеют и ждут клетку (план 11.2.7) */
  setIdle(on: boolean): void {
    if (this.idle === on) return;
    this.idle = on;
    this.tickClock();
    this.sync();
  }

  /** На паузе содержимое размыто и часы стоят */
  setPaused(on: boolean): void {
    if (this.paused === on) return;
    this.paused = on;
    this.tickClock();
    this.sync();
  }

  private tickClock(): void {
    const now = performance.now();
    const stop = this.paused || this.idle;
    if (stop && this.since !== null) {
      this.thinking += now - this.since;
      this.since = null;
    } else if (!stop && this.since === null && this.question && !this.answered) this.since = now;
  }

  private sync(): void {
    this.root.classList.toggle('is-idle', this.idle);
    this.root.classList.toggle('is-blurred', this.paused);
    const off = this.idle || this.paused || this.answered;
    for (const b of this.bars) b.root.disabled = off;
  }

  get current(): Question | null {
    return this.question;
  }
  get isAnswered(): boolean {
    return this.answered;
  }
}

/** Ужать шрифт, пока текст не поместится в доску. Вернёт false, если не помог и самый мелкий. */
export function shrink(text: HTMLElement, box: HTMLElement, max: number, min: number): boolean {
  const style = getComputedStyle(box);
  const w = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const h = box.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  if (w <= 0 || h <= 0) return true;
  for (let size = max; size >= min; size--) {
    text.style.fontSize = `${size}px`;
    if (text.scrollWidth <= w + 1 && text.offsetHeight <= h + 1) return true;
  }
  return false;
}
