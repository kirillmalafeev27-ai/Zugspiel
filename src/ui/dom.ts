type Child = Node | string | null | undefined | false;

interface Props {
  class?: string;
  text?: string;
  html?: never;
  skin?: string;
  /** запасные варианты доски: их показывают поверх основной */
  skinAlt?: string;
  attrs?: Record<string, string>;
  on?: { [K in keyof HTMLElementEventMap]?: (e: HTMLElementEventMap[K]) => void };
}

/** Маленький помощник для разметки: без шаблонов и без innerHTML */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  p: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (p.class) node.className = p.class;
  if (p.text !== undefined) node.textContent = p.text;
  if (p.skin) node.dataset.skin = p.skin;
  if (p.skinAlt) node.dataset.skinAlt = p.skinAlt;
  for (const [k, v] of Object.entries(p.attrs ?? {})) node.setAttribute(k, v);
  for (const [k, f] of Object.entries(p.on ?? {})) node.addEventListener(k, f as EventListener);
  for (const c of children) if (c) node.append(c);
  return node;
}

/** Кнопка: после клика мышью фокус снимается, чтобы Пробел и Enter остались игровыми клавишами */
export function button(
  p: Props & { onClick: () => void; label?: string },
  ...children: Child[]
): HTMLButtonElement {
  const b = el('button', p, ...children);
  b.type = 'button';
  if (p.label) b.setAttribute('aria-label', p.label);
  b.addEventListener('click', (e) => {
    if (e.detail > 0) b.blur();
    p.onClick();
  });
  return b;
}

const NS = 'http://www.w3.org/2000/svg';
/** Нарисованный кистью значок */
export function icon(name: IconName, className = 'icon'): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ICONS[name]) {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

const ICONS = {
  pause: [
    'M7.2 4.6h2.6a1 1 0 0 1 1 1v12.8a1 1 0 0 1-1 1H7.2a1 1 0 0 1-1-1V5.6a1 1 0 0 1 1-1z',
    'M14.2 4.6h2.6a1 1 0 0 1 1 1v12.8a1 1 0 0 1-1 1h-2.6a1 1 0 0 1-1-1V5.6a1 1 0 0 1 1-1z',
  ],
  play: ['M8 4.9c0-1 1-1.6 1.9-1.1l10 6.9c.8.5.8 1.9 0 2.4l-10 6.9c-.9.6-1.9 0-1.9-1.1z'],
  gear: [
    'M10.3 2.6h3.4l.6 2.6 1.9.8 2.3-1.4 2.4 2.4-1.4 2.3.8 1.9 2.6.6v3.4l-2.6.6-.8 1.9 1.4 2.3-2.4 2.4-2.3-1.4-1.9.8-.6 2.6h-3.4l-.6-2.6-1.9-.8-2.3 1.4-2.4-2.4 1.4-2.3-.8-1.9-2.6-.6v-3.4l2.6-.6.8-1.9L3.1 7l2.4-2.4L7.8 6l1.9-.8zM12 8.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2z',
  ],
  back: [
    'M10.7 5.3a1.3 1.3 0 0 1 0 1.9L7.2 10.7H19a1.3 1.3 0 0 1 0 2.6H7.2l3.5 3.5a1.3 1.3 0 1 1-1.9 1.9l-5.7-5.8a1.3 1.3 0 0 1 0-1.8l5.7-5.8a1.3 1.3 0 0 1 1.9 0z',
  ],
  steam: [
    'M4 6.3c0-.9 1-1.5 1.8-1L12 9.1V6.3c0-.9 1-1.5 1.8-1l8 5.7c.7.5.7 1.5 0 2l-8 5.7c-.8.5-1.8-.1-1.8-1v-2.8l-6.2 3.8c-.8.5-1.8-.1-1.8-1z',
  ],
  person: [
    'M12 2.5a4.2 4.2 0 1 1 0 8.4 4.2 4.2 0 0 1 0-8.4z',
    'M12 12c4 0 6.3 2.6 6.3 6.4V21a1 1 0 0 1-1 1H6.7a1 1 0 0 1-1-1v-2.6C5.7 14.6 8 12 12 12z',
  ],
  check: [
    'M9.6 18.7a1.6 1.6 0 0 1-1.2-.5l-4.6-4.8a1.6 1.6 0 0 1 2.3-2.2l3.4 3.5 8.2-8.8a1.6 1.6 0 1 1 2.3 2.2l-9.3 10.1c-.3.3-.7.5-1.1.5z',
  ],
  cross: [
    'M6.3 4.4 12 10l5.7-5.6a1.4 1.4 0 0 1 2 2L14 12l5.6 5.7a1.4 1.4 0 0 1-2 2L12 14l-5.7 5.6a1.4 1.4 0 0 1-2-2L10 12 4.4 6.3a1.4 1.4 0 0 1 1.9-1.9z',
  ],
  train: [
    'M4.6 3.5h6.8c.6 0 1 .4 1 1V9h3.1V5.9h-.7a.9.9 0 0 1 0-1.8h4.4a.9.9 0 0 1 0 1.8h-.7V9h.5c1.7 0 3 1.3 3 3v3.2c0 .4-.3.8-.8.8h-.4a3 3 0 0 0-5.8 0h-1.6a3 3 0 0 0-5.8 0H4.6c-.6 0-1-.4-1-1V4.5c0-.6.4-1 1-1zM6 5.7v3.4h4V5.7z',
    'M10.5 15a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8z',
    'M17.9 15a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8z',
  ],
  sound: [
    'M11.2 4.3c.8-.7 1.9-.1 1.9.9v13.6c0 1-1.1 1.6-1.9.9L6.9 16H4.4A1.4 1.4 0 0 1 3 14.6V9.4A1.4 1.4 0 0 1 4.4 8h2.5z',
    'M15.6 8.5a1.1 1.1 0 0 1 1.6 0 5 5 0 0 1 0 7 1.1 1.1 0 0 1-1.6-1.6 2.7 2.7 0 0 0 0-3.8 1.1 1.1 0 0 1 0-1.6z',
    'M18.3 5.8a1.1 1.1 0 0 1 1.6 0 8.8 8.8 0 0 1 0 12.4 1.1 1.1 0 1 1-1.6-1.6 6.5 6.5 0 0 0 0-9.2 1.1 1.1 0 0 1 0-1.6z',
  ],
  home: [
    'M10.9 3.5a1.7 1.7 0 0 1 2.2 0l7.3 6.3c.8.7.3 2-.7 2h-.9V19a1.6 1.6 0 0 1-1.6 1.6h-2.7a.8.8 0 0 1-.8-.8v-4.3h-3.4v4.3a.8.8 0 0 1-.8.8H6.8A1.6 1.6 0 0 1 5.2 19v-7.2h-.9c-1 0-1.5-1.3-.7-2z',
  ],
  again: [
    'M12 4.2c2.2 0 4.2.9 5.7 2.4l1.3-1.3c.6-.6 1.6-.2 1.6.7v5c0 .5-.4.9-.9.9h-5c-.9 0-1.3-1-.7-1.6l1.7-1.7A5.2 5.2 0 1 0 16.7 15a1.4 1.4 0 0 1 2.5 1.2A8 8 0 1 1 12 4.2z',
  ],
} as const;
export type IconName = keyof typeof ICONS;
