import { balance } from '../config/balance';
import { button, el, icon } from '../ui/dom';
import type { Question } from './questions/types';
import { bricksOf, fillGaps, isLongOptions, promptLines } from './taskText';

export interface PanelStrings {
  label: string;
  option: (n: number, text: string) => string;
  correct: string;
  wrong: (right: string) => string;
  wait: string;
  /** аудирование: кнопка и что делать, если голоса нет */
  listen: string;
  read: string;
}

export interface Answer {
  question: Question;
  index: number;
  correct: boolean;
  timeMs: number;
}

export type PanelTone = 'lay' | 'crate' | 'free' | 'ready' | 'closed';

const MAX = 4;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const clampTo = (v: number, lo: number, hi: number): number => Math.round(clamp(v, lo, hi));
const LOOKS = ['bar--in', 'bar--good', 'bar--bad', 'bar--dim'];

/**
 * Раскладка заданий генератора: в каких пределах гуляет высота бруска, в долях листа. Из них берутся
 * три высоты, и каждое задание выбирает свою — доски под все три пекутся заранее.
 */
const CUTS = {
  stack: { rows: 4, least: 0.118, most: 0.2 },
  grid: { rows: 2, least: 0.155, most: 0.25 },
  /** брусок — под палец, доска — хотя бы под три строки */
  minBar: 34,
  minSign: 58,
} as const;
/** Удобный размер букв: материал и варианты сравниваются с ним, чтобы не ущемить ни тех, ни других */
const COZY = { sheet: 17, bars: 15, line: 14, body: 283 } as const;
/** Лишняя строка в коротком варианте окупается, если без неё буквы мельче этой доли */
const WORTH_A_LINE = 0.75;

/**
 * Панель вопроса — общая для серии (план 11.2). Сама решает только вид и часы: сколько игрок думал
 * с момента, когда вопрос стал активным. Что значит ответ, решает игра.
 */
export class QuestionPanel {
  readonly root: HTMLElement;
  private readonly plaque: HTMLElement;
  private readonly plaqueText: HTMLElement;
  private readonly plaqueIcon: HTMLElement;
  private readonly body: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly sheet: HTMLElement;
  /** что сделать: у заданий генератора своя инструкция */
  private readonly how: HTMLElement;
  private readonly promptText: HTMLElement;
  private readonly listen: HTMLButtonElement;
  private readonly horn: HTMLElement;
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
  /** раунд идёт на заданиях генератора: целые предложения и инструкция */
  private tasks = false;
  /** после смены числа вариантов доски нужно примерить заново */
  onResize: () => void = () => undefined;
  /** попросили произнести фразу ещё раз */
  onListen: () => void = () => undefined;

  constructor(
    private readonly strings: PanelStrings,
    private readonly onAnswer: (a: Answer) => void,
  ) {
    this.plaqueIcon = el('span', { class: 'question__icon' });
    this.plaqueText = el('span', { class: 'question__does' });
    this.plaque = el('div', { class: 'question__plaque', skin: 'plaque' }, this.plaqueIcon, this.plaqueText);
    this.aside = el('div', { class: 'question__aside' });
    this.how = el('p', { class: 'question__how', attrs: { hidden: '' } });
    this.promptText = el('p', { class: 'question__prompt' });
    this.horn = el('span', { class: 'question__horn' }, icon('sound'));
    this.listen = button(
      {
        class: 'btn btn--birch question__listen',
        skin: 'button:birch',
        onClick: () => this.onListen(),
        attrs: { hidden: '' },
      },
      this.horn,
      el('span', { text: strings.listen }),
    );
    this.sheet = el('div', { class: 'question__sheet' }, this.listen, this.how, this.promptText);
    this.prompt = el('div', { class: 'question__sign', skin: 'sign' }, this.sheet);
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
    this.body = el('div', { class: 'question__body' }, this.prompt, this.grid);
    this.root = el(
      'section',
      { class: 'question', skin: 'board', attrs: { role: 'group', 'aria-label': strings.label } },
      head,
      this.body,
      this.live,
    );
    this.wait();
  }

  /** Картинка на кнопке «Слушать» — вместо нарисованного значка */
  setHorn(picture: Node): void {
    this.horn.replaceChildren(picture);
  }

  /** Раскладка раунда: короткие вопросы банка или задания с предложениями */
  setTasks(on: boolean): void {
    if (this.tasks === on) return;
    this.tasks = on;
    this.root.classList.toggle('is-task', on);
    this.root.classList.remove('is-wordy', 'is-chatty');
    this.grid.style.removeProperty('--bar');
    delete this.grid.dataset.shape;
    // размеры, подобранные для прошлой раскладки
    for (const text of [this.promptText, ...this.bars.map((b) => b.text)])
      text.style.fontSize = text.style.whiteSpace = text.style.overflowWrap = '';
  }

  /** Вместо вопроса — «Приготовься…» */
  wait(text = this.strings.wait): void {
    this.mark = '';
    this.question = null;
    this.answered = true;
    this.since = null;
    this.write(text, 'ru');
    this.how.hidden = this.listen.hidden = true;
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
    // бруски могли сменить размер — доски под них
    this.onResize();
  }

  show(q: Question): void {
    this.question = q;
    this.answered = false;
    this.root.dataset.state = 'ask';
    this.how.textContent = q.instruction ?? '';
    this.how.hidden = !q.instruction;
    this.listen.hidden = !q.audioText;
    // фразу для аудирования не показываем, пока её можно услышать
    this.write(q.audioText ? '' : q.prompt, q.promptLang, q.format);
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

  /** Материал: реплики — каждая со своей строки, пропуск — прорезь, части предложения — кубики */
  private write(text: string, lang: string, format?: string, answer?: string): void {
    const box = this.promptText;
    const filled = answer === undefined ? null : fillGaps(text, answer);
    const bricks = format === 'wortstellung' && !answer ? bricksOf(text) : null;
    let parts: { text: string; filled: boolean }[][];
    if (filled) parts = [filled];
    else parts = promptLines(text).map((line) => [{ text: line, filled: false }]);
    if (bricks) {
      box.replaceChildren(
        ...(bricks.lead ? [el('span', { class: 'question__line', text: bricks.lead })] : []),
        ...bricks.list.map((b) => el('span', { class: 'brick', text: b })),
      );
    } else
      box.replaceChildren(
        ...parts.map((line) =>
          el(
            'span',
            { class: 'question__line' },
            ...line.flatMap((p) =>
              p.filled
                ? [el('mark', { class: 'gap gap--filled', text: p.text })]
                : p.text
                    .split(/(_{2,})/)
                    .map((t) => (/^_{2,}$/.test(t) ? el('span', { class: 'gap', text: '_____' }) : t)),
            ),
          ),
        ),
      );
    box.lang = lang;
    box.hidden = text === '';
    box.classList.toggle('is-lines', !bricks && parts.length > 1);
    box.classList.toggle('is-bricks', bricks !== null);
  }

  /** Показать фразу текстом: ответ дан или услышать её нельзя. `mute` — голоса не будет совсем */
  reveal(mute = false): void {
    const q = this.question;
    if (!q?.audioText) return;
    if (!this.answered) this.how.textContent = this.strings.read;
    this.listen.hidden = mute || this.answered;
    this.how.hidden = this.answered;
    this.write(q.audioText, 'de');
    this.fitSheet();
  }

  /** Фраза звучит: от трубы идут волны */
  setSpeaking(on: boolean): void {
    this.listen.classList.toggle('is-speaking', on);
  }
  /** Браузер ждёт тапа, чтобы заговорить: кнопка зовёт */
  callToListen(): void {
    this.listen.classList.remove('is-calling');
    void this.listen.offsetWidth;
    this.listen.classList.add('is-calling');
  }

  /**
   * Подогнать шрифт: длинные немецкие слова не должны ломать доску (план 11.2.2). Если тесно даже
   * мелкому, доска и бруски делятся высотой: место получает тот, кому нужнее.
   */
  fit(): void {
    if (this.tasks) return this.fitTask();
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
    const shown = this.shown;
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

  private get shown(): { root: HTMLButtonElement; text: HTMLElement }[] {
    return this.bars.filter((b) => !b.root.hidden);
  }

  // ─────────────────────────── задания генератора ───────────────────────────

  /**
   * Место между материалом и вариантами каждое задание делит по-своему. Примеряются все высоты
   * брусков и выбирается та, где мельче всего написанное — крупнее всего.
   */
  private fitTask(): void {
    const { classList } = this.grid;
    const options = this.question?.options ?? [];
    const stack = options.length !== MAX || isLongOptions(options);
    // на большой панели удобный размер букв больше
    const unit = clamp(this.body.clientHeight / COZY.body, 1, 1.35);
    const wear = (tight: boolean, bar: number): number => {
      classList.toggle('is-tight', tight);
      this.cut(stack, bar);
      return Math.min(this.fitSheet() / COZY.sheet, this.fitOptions(stack) / COZY.bars, unit * 1.1) / unit;
    };
    const best = { tight: false, bar: 0, score: 0 };
    const bars = this.cutsFor(stack);
    for (const tight of [false, true]) {
      for (const bar of bars) {
        const score = wear(tight, bar);
        if (score >= best.score - 0.001) Object.assign(best, { tight, bar, score });
      }
      // подсказки клавиш уступают место, только если словам правда тесно
      if (best.score >= 0.86) break;
    }
    wear(best.tight, best.bar);
  }

  private cut(stack: boolean, bar: number): void {
    this.grid.dataset.shape = stack ? 'stack' : 'grid';
    this.grid.style.setProperty('--bar', `${bar}px`);
  }

  private cutsFor(stack: boolean): number[] {
    const { rows, least, most } = CUTS[stack ? 'stack' : 'grid'];
    const body = this.body.clientHeight;
    const gapOf = (box: HTMLElement): number => parseFloat(getComputedStyle(box).rowGap) || 0;
    const free = body - gapOf(this.body) - gapOf(this.grid) * (rows - 1) - CUTS.minSign;
    const from = Math.max(CUTS.minBar, Math.round(body * least));
    const to = Math.max(from, Math.floor(Math.min(free / rows, body * most)));
    return to - from < 5 ? [from] : [from, Math.round((from + to) / 2), to];
  }

  /** Самые крупные буквы, с которыми материал помещается целиком. Не помещается — листается. */
  private fitSheet(): number {
    const { sheet, prompt } = this;
    if (!this.tasks) return this.fitPrompt(12) ? COZY.sheet : 0;
    const room = innerSize(prompt);
    if (room.w <= 0 || room.h <= 0) return COZY.sheet;
    const alone = this.how.hidden;
    const max = clampTo(this.body.clientHeight * (alone ? 0.09 : 0.066), 18, alone ? 34 : 26);
    const size = largest(12, max, (s) => {
      sheet.style.setProperty('--sheet', `${s}px`);
      return sheet.scrollHeight <= room.h + 1 && sheet.scrollWidth <= room.w + 1;
    });
    sheet.classList.toggle('is-long', sheet.scrollHeight > room.h + 1);
    sheet.scrollTop = 0;
    return sheet.scrollHeight > room.h + 1 ? size * (room.h / sheet.scrollHeight) : size;
  }

  /** Варианты — ровня: размер один на всех, чтобы он не подсказывал ответ */
  private fitOptions(stack: boolean): number {
    const { shown } = this;
    if (!shown.length || !this.question) return COZY.bars;
    const room = innerSize(shown[0]!.root);
    const max = clampTo(shown[0]!.root.clientHeight * (stack ? 0.42 : 0.36), 15, stack ? 20 : 23);
    /** Надеть этот размер и посмотреть, влезло ли — и не заняло ли больше `lines` строк */
    const wear = (size: number, lines: number, wrap: string): boolean => {
      const white = lines === 1 ? 'nowrap' : '';
      for (const { text } of shown)
        Object.assign(text.style, { whiteSpace: white, overflowWrap: wrap, fontSize: `${size}px` });
      const h = Math.min(room.h + 1, size * (lines + 0.5));
      return shown.every(({ text }) => text.scrollWidth <= room.w + 1 && text.offsetHeight <= h);
    };
    const fit = (min: number, lines = Infinity, wrap = 'normal'): number =>
      largest(min, max, (s) => wear(s, lines, wrap));
    if (stack) {
      // фразы, которые отличаются одной деталью, проще сравнить, когда каждая — в одну строку
      const line = fit(COZY.line - 1, 1);
      if (line >= COZY.line) return line;
    }
    // длинное слово лучше чуть мельче, но целиком; рвётся оно, только если иначе никак
    let size = fit(11);
    if (shown.some(({ text }) => text.scrollWidth > room.w + 1)) size = fit(11, Infinity, '');
    else if (!stack) {
      // коротким вариантам хватает и высоты: строк — как можно меньше, но не ценой мелких букв
      const enough = Math.max(Math.ceil(size * WORTH_A_LINE), Math.min(size, COZY.line));
      for (const lines of [1, 2]) {
        const fewer = fit(enough - 1, lines);
        if (fewer >= enough) return fewer;
      }
      wear(size, Infinity, 'normal');
    }
    // не влезли и самые мелкие буквы — такая раскладка хуже любой, где влезли
    const over = Math.max(
      ...shown.map(({ text }) => Math.max(text.offsetHeight / room.h, text.scrollWidth / room.w)),
    );
    return over > 1.04 ? size / over / 2 : size;
  }

  // ─────────────────────────── ответ ───────────────────────────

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
    const right = q.options[q.correctIndex]!;
    this.bars.forEach((b, k) => {
      b.root.disabled = true;
      b.root.classList.toggle('bar--good', k === q.correctIndex);
      b.root.classList.toggle('bar--bad', !correct && k === i);
      b.root.classList.toggle('bar--dim', k !== i && k !== q.correctIndex);
    });
    this.root.dataset.state = correct ? 'right' : 'wrong';
    this.live.textContent = correct ? this.strings.correct : this.strings.wrong(right);
    // ответ виден на своём месте: фраза — прозвучавшая или с заполненным пропуском
    if (q.audioText) this.reveal();
    else if (q.instruction && fillGaps(q.prompt, right)) {
      this.write(q.prompt, q.promptLang, q.format, right);
      this.fitSheet();
    }
    this.onAnswer({ question: q, index: i, correct, timeMs });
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
  /** Картинка в шапке пропала: следующая `setHeader` нарисует её заново */
  forget(): void {
    this.mark = '';
  }

  /** Слово-звук над панелью при ошибке */
  oops(word: HTMLElement): void {
    word.classList.add('question__oops');
    this.root.append(word);
    setTimeout(() => word.remove(), balance.question.wrongFeedbackMs);
  }

  /** Все раскладки брусков по очереди — чтобы доски под них испеклись заранее */
  variants(): (() => void)[] {
    const some = (count: number) => (): void => {
      this.grid.dataset.count = String(count);
      this.bars.forEach((b, i) => (b.root.hidden = i >= count));
    };
    if (this.tasks)
      return [true, false].flatMap((stack) =>
        this.cutsFor(stack).map((bar) => () => {
          some(MAX)();
          this.cut(stack, bar);
        }),
      );
    const set = (count: number, short: boolean) => () => {
      some(count)();
      this.grid.dataset.short = String(short);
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
    this.listen.disabled = this.idle || this.paused;
  }

  get current(): Question | null {
    return this.question;
  }
  get isAnswered(): boolean {
    return this.answered;
  }
}

/** Место внутри доски — без отступов */
function innerSize(box: HTMLElement): { w: number; h: number } {
  const s = getComputedStyle(box);
  return {
    w: box.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight),
    h: box.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom),
  };
}

/** Наибольший размер, который подходит; примеряет его последним. Не подходит ни один — наименьший. */
function largest(min: number, max: number, fits: (size: number) => boolean): number {
  let lo = min;
  let hi = max;
  if (fits(max)) return max;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  fits(lo);
  return lo;
}

/** Ужать шрифт, пока текст не поместится в доску. Вернёт false, если не помог и самый мелкий. */
export function shrink(text: HTMLElement, box: HTMLElement, max: number, min: number): boolean {
  const { w, h } = innerSize(box);
  if (w <= 0 || h <= 0) return true;
  for (let size = max; size >= min; size--) {
    text.style.fontSize = `${size}px`;
    if (text.scrollWidth <= w + 1 && text.offsetHeight <= h + 1) return true;
  }
  return false;
}
