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
  /** тесный экран: шрифты и доски мельче */
  compact: boolean;
  gap: number;
  hud: Rect;
  field: Rect;
  question: Rect;
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** `fieldAspect` — высота поля к ширине при полном заполнении, отдельно для портрета и ландшафта */
export function layoutFor(
  w: number,
  h: number,
  inset: Insets,
  fieldAspect: { portrait: number; landscape: number },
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
    const qw = clamp(w * L.questionWidth, Math.min(340, w * 0.42), 480);
    const qh = Math.min(H, L.questionMaxHeight);
    const worldW = W - qw - gap;
    const field = { x: x0, y: y0 + hudH + gap * 0.5, w: worldW, h: H - hudH - gap * 0.5 };
    return {
      landscape,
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
  const least = compact ? clamp(h * 0.335, 206, 262) : clamp(h * 0.38, 300, 420);
  // поле во всю ширину; что осталось — вопросу, но не меньше нужного и не больше 420
  const qh = clamp(rest - W * fieldAspect.portrait - gap * 0.4, least, 420);
  const qw = Math.min(W, L.questionMaxWidth);
  return {
    landscape,
    compact,
    gap,
    hud: { x: x0, y: y0, w: W, h: hudH },
    field: {
      x: inset.left + 2,
      y: y0 + hudH + gap * 0.4,
      w: w - inset.left - inset.right - 4,
      h: rest - qh - gap * 0.2,
    },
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
