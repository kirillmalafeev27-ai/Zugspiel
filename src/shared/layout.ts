import { balance } from '../config/balance';

/** Раскладка экрана — общая для серии; эта игра надевает на неё тему «дерево» (план 11.1) */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export interface ScreenLayout {
  landscape: boolean;
  /** поле лежит на боку: девять клеток в ширину, семь в высоту */
  wide: boolean;
  /** тесный экран: шрифты и доски мельче */
  compact: boolean;
  gap: number;
  hud: Rect;
  field: Rect;
  question: Rect;
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** Сколько клеток занимает поле вместе с рамкой и запасом под высокие игрушки */
export interface FieldSpan {
  w: number;
  h: number;
}
export interface LayoutOptions {
  /** вопросы длинные, целыми предложениями: панель крупнее, поле уступает ей место */
  task?: boolean;
  /** раунд уже идёт: поле остаётся лежать, как лежало */
  wide?: boolean;
}

/** `span` — размеры стоящего (портрет) и лежащего (ландшафт) поля */
export function layoutFor(
  w: number,
  h: number,
  inset: Insets,
  span: { portrait: FieldSpan; landscape: FieldSpan },
  { task = false, wide }: LayoutOptions = {},
): ScreenLayout {
  const L = balance.layout;
  const landscape = w / h >= L.landscapeRatio;
  const gap = Math.min(w, h) < 480 ? L.gapMin : L.gapMax;
  const x0 = inset.left + gap;
  const y0 = inset.top + gap;
  const W = w - inset.left - inset.right - gap * 2;
  const H = h - inset.top - inset.bottom - gap * 2;

  if (landscape) {
    const compact = h < 520;
    const hudH = compact ? L.hudCompact : clamp(h * 0.105, L.hud, L.hudWide);
    const qw = task
      ? clamp(w * (compact ? L.taskWidthCompact : L.taskWidth), Math.min(340, w * 0.44), L.taskMaxWidth)
      : clamp(w * L.questionWidth, Math.min(340, w * 0.42), 480);
    const qh = Math.min(H, L.questionMaxHeight);
    const worldW = W - qw - gap;
    const field = { x: x0, y: y0 + hudH + gap * 0.5, w: worldW, h: H - hudH - gap * 0.5 };
    return {
      landscape,
      wide: true,
      compact,
      gap,
      hud: { x: x0, y: y0, w: worldW, h: hudH },
      field,
      question: { x: x0 + worldW + gap, y: y0 + (H - qh) / 2, w: qw, h: qh },
    };
  }

  const compact = h < L.compactHeight;
  const hudH = compact ? L.hudCompact : w >= 700 ? L.hudWide : L.hud;
  const rest = H - hudH - gap;
  const fieldW = w - inset.left - inset.right - 4;
  /** Поле во всю ширину; что осталось — вопросу, но не меньше нужного */
  const share = (lying: boolean): { lying: boolean; panel: number; cell: number } => {
    const f = lying ? span.landscape : span.portrait;
    const spare = rest - (W * f.h) / f.w - gap * 0.4;
    let panel: number;
    if (!task) {
      const least = compact ? clamp(h * 0.335, 206, 262) : clamp(h * 0.36, 300, 350);
      panel = clamp(spare, least, 420);
    } else {
      const least = clamp(h * L.taskHeight, 240, 470);
      panel = clamp(spare, least, L.taskMaxHeight);
      // стоящему полю — не меньше половины: клетки должны остаться под палец
      if (!lying) panel = Math.min(panel, rest * 0.5);
    }
    return { lying, panel, cell: Math.min(fieldW / f.w, (rest - panel - gap * 0.2) / f.h) };
  };
  // длинным заданиям на невысоком экране тесно: поле ложится на бок, если клетки от этого не мельче
  const standing = share(false);
  const lying = share(true);
  const pick = (wide ?? (task && lying.cell >= standing.cell)) ? lying : standing;
  const qh = pick.panel;
  const qw = Math.min(W, L.questionMaxWidth);
  return {
    landscape,
    wide: pick.lying,
    compact,
    gap,
    hud: { x: x0, y: y0, w: W, h: hudH },
    field: { x: inset.left + 2, y: y0 + hudH + gap * 0.4, w: fieldW, h: rest - qh - gap * 0.2 },
    question: {
      x: inset.left + (w - inset.left - inset.right - qw) / 2,
      y: h - inset.bottom - gap - qh,
      w: qw,
      h: qh,
    },
  };
}

/** Отступы выреза и полосы жестов */
export function readInsets(root: HTMLElement): Insets {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:absolute;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  root.append(probe);
  const s = getComputedStyle(probe);
  const px = (v: string): number => parseFloat(v) || 0;
  const out = {
    top: px(s.paddingTop),
    right: px(s.paddingRight),
    bottom: px(s.paddingBottom),
    left: px(s.paddingLeft),
  };
  probe.remove();
  return out;
}
