import { balance } from '../../config/balance';
import type { Skins } from '../Skins';

/** Экран поверх живой сцены (план 11.5) */
export interface Screen {
  root: HTMLElement;
  /** первый фокус — на главном действии */
  focus?: HTMLElement | null;
  /** Esc */
  back?: () => void;
  /** элемент уже в документе, размеры известны, но доски ещё пекутся */
  shown?: () => void;
  /** экран одет и показан: можно начинать представление */
  visible?: () => void;
  closed?: () => void;
  /** затемнить и размыть мир под экраном */
  dim?: boolean;
  blur?: boolean;
}

/** Показывает один экран за раз, одевает его в дерево и держит фокус внутри */
export class ScreenHost {
  readonly root: HTMLElement;
  /** последним был нажат не палец, а клавиша: тогда фокус сразу виден на главном действии */
  byKeyboard = false;
  private now: Screen | null = null;
  /** элемент вырос или сжался (появилась подпись, сменился текст) — доска печётся заново по мерке */
  private readonly sizes = new ResizeObserver(() => {
    if (this.now) void this.skins()?.dress(this.now.root);
  });
  onChange: (s: Screen | null) => void = () => undefined;

  constructor(
    root: HTMLElement,
    private readonly skins: () => Skins | null,
  ) {
    this.root = root;
  }

  get current(): Screen | null {
    return this.now;
  }
  /** в фокусе кнопка или ползунок экрана, а не сам экран */
  get holdsFocus(): boolean {
    const a = document.activeElement;
    return !!this.now && a !== this.now.root && this.now.root.contains(a);
  }

  async show(s: Screen): Promise<void> {
    this.close();
    this.now = s;
    s.root.style.visibility = 'hidden';
    this.root.append(s.root);
    this.onChange(s);
    s.shown?.();
    await this.skins()?.dress(s.root);
    if (this.now !== s) return;
    s.root.style.visibility = '';
    for (const n of s.root.querySelectorAll('[data-skin]')) this.sizes.observe(n);
    // анимации появления начинаются вместе с экраном, а не пока доски пекутся
    restart(s.root);
    s.visible?.();
    s.root.tabIndex = -1;
    if (this.busyElsewhere) return;
    // главное действие может быть ещё недоступно: тогда фокус получает сам экран
    const main = this.byKeyboard && !s.focus?.matches(':disabled') ? s.focus : null;
    (main ?? s.root).focus({ preventScroll: true });
  }

  /** Игрок печатает в другом месте чужой страницы: фокус у него не отбираем */
  private get busyElsewhere(): boolean {
    const a = document.activeElement;
    return !!a && a !== document.body && !this.root.parentElement?.contains(a);
  }

  close(): void {
    const old = this.now;
    if (!old) return;
    this.now = null;
    this.sizes.disconnect();
    old.closed?.();
    old.root.classList.add('is-leaving');
    old.root.inert = true;
    setTimeout(() => old.root.remove(), balance.ui.screenOutMs);
    this.onChange(null);
  }

  /** В окошке Tab ходит по кругу; из меню он выпускает дальше по странице */
  trap(e: KeyboardEvent): void {
    if (e.key !== 'Tab' || !this.now?.root.matches('[role$="dialog"]')) return;
    const list = [
      ...this.now.root.querySelectorAll<HTMLElement>('button:not(:disabled), input, a[href]'),
    ].filter((n) => n.offsetParent !== null && !n.closest('[inert]'));
    if (!list.length) return;
    const i = list.indexOf(document.activeElement as HTMLElement);
    const j = e.shiftKey ? (i <= 0 ? list.length - 1 : i - 1) : i < 0 || i === list.length - 1 ? 0 : i + 1;
    e.preventDefault();
    list[j]!.focus();
  }
}

function restart(root: HTMLElement): void {
  for (const n of [root, ...root.querySelectorAll<HTMLElement>('*')])
    for (const a of n.getAnimations?.() ?? []) {
      a.cancel();
      a.play();
    }
}
