import type { Page } from '@playwright/test';

/**
 * iPad понарошку. Safari 17–26 не пускает к видеокарте страницу, которая ушла в фон: её работа
 * пропадает молча, без ошибки и без потери контекста. Здесь так же: пока видеокарта «молчит»,
 * команды рисования теряются, а картинки грузятся в неё пустыми. Кадров анимации в фоне тоже нет.
 */
interface Ipad {
  /** видеокарта молчит */
  mute: boolean;
  /** сколько команд ей послано и сколько из них пропало */
  sent: number;
  lost: number;
  /** номер команды, на которой она замолкает сама, — раньше, чем о фоне узнаёт страница */
  fall: number;
  /** уйти в фон и вернуться */
  away: (on: boolean) => void;
}
declare global {
  interface Window {
    __ipad: Ipad;
  }
}

export const likeIpad = (page: Page, o: { away?: boolean; fall?: number } = {}): Promise<unknown> =>
  page.addInitScript((opt) => {
    let hidden = false;
    const ipad: Ipad = {
      mute: false,
      sent: 0,
      lost: 0,
      fall: opt.fall ?? Infinity,
      away: (on) => {
        hidden = on;
        document.dispatchEvent(new Event('visibilitychange'));
        if (!on) [...late.splice(0)].forEach((f) => f());
      },
    };
    window.__ipad = ipad;
    const isLost = (): boolean => {
      if (++ipad.sent >= ipad.fall) {
        ipad.fall = Infinity;
        ipad.mute = true;
      }
      if (ipad.mute) ipad.lost++;
      return ipad.mute;
    };

    type Gl = Record<string, (this: unknown, ...a: unknown[]) => unknown>;
    for (const { prototype } of [WebGLRenderingContext, WebGL2RenderingContext]) {
      const gl = prototype as unknown as Gl;
      for (const name of [
        'clear',
        'drawArrays',
        'drawElements',
        'drawArraysInstanced',
        'drawElementsInstanced',
        'blitFramebuffer',
      ]) {
        const real = gl[name];
        if (real)
          gl[name] = function (...a) {
            return isLost() ? undefined : real.apply(this, a);
          };
      }
      const load = gl.texImage2D!;
      gl.texImage2D = function (...a) {
        const image = a.at(-1) as HTMLCanvasElement | null;
        if (!image || !isLost()) return load.apply(this, a);
        // текстура появится, но пустой
        if (a.length > 6) return load.call(this, ...a.slice(0, 8), null);
        const [target, level, inner, format, type] = a;
        return load.call(this, target, level, inner, image.width, image.height, 0, format, type, null);
      };
    }

    Object.defineProperty(Document.prototype, 'hidden', { get: () => hidden });
    Object.defineProperty(Document.prototype, 'visibilityState', {
      get: () => (hidden ? 'hidden' : 'visible'),
    });
    /** кадры, заказанные в фоне: придут, когда страница вернётся */
    const late: (() => void)[] = [];
    const next = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) =>
      next((t) => {
        if (hidden) late.push(() => window.requestAnimationFrame(f));
        else f(t);
      });
    if (opt.away) {
      ipad.away(true);
      ipad.mute = true;
    }
  }, o);

/** Отпечатки всего испечённого — по ним видно, что картинка та же самая, до последнего пикселя */
export interface Prints {
  /** картинки сцены, пятна света и доски интерфейса: ключ — отпечаток */
  all: Record<string, string>;
  /** листы, которых у видеокарты нет, хотя должны быть */
  missing: string[];
}
export const prints = (page: Page, scope = '.train'): Promise<Prints> =>
  page.evaluate((within) => {
    const { stage } = window.__train;
    const { game, engine, shop } = stage!;
    const hash = (bytes: ArrayLike<number>): string => {
      let h = 2166136261;
      let some = false;
      for (let i = 0; i < bytes.length; i++) {
        h = Math.imul(h ^ bytes[i]!, 16777619);
        some ||= bytes[i] !== 0;
      }
      return some ? (h >>> 0).toString(36) : 'пусто';
    };
    const of = (c: HTMLCanvasElement, x = 0, y = 0, w = c.width, h = c.height): string =>
      `${w}×${h} ${hash(c.getContext('2d')!.getImageData(x, y, w, h).data)}`;

    const all: Record<string, string> = {};
    for (const [key, { tile: t }] of shop.art['entries']) all[key] = of(t.page, t.x, t.y, t.w, t.h);
    // спрятанные доски ждут своего вопроса: их оденут, когда покажут
    document
      .querySelectorAll<HTMLCanvasElement>(`${within} canvas:is(.skin, .toy)`)
      .forEach((c, i) => c.offsetWidth && (all[`${i} ${c.className} ${c.dataset.of ?? ''}`] = of(c)));

    const point = (gl: WebGLRenderingContext, tex: WebGLTexture, w = 1, h = 1): Uint8Array => {
      const old = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, old);
      gl.deleteFramebuffer(fbo);
      return px;
    };
    // затенение в щелях паровоза видеокарта считает сама и держит у себя
    all['train'] = hash(point(engine.gl as unknown as WebGLRenderingContext, engine['aoTex']!, 512, 256));

    const missing: string[] = [];
    const { gl } = game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
    const { list } = game.textures as unknown as { list: Record<string, Phaser.Textures.Texture> };
    for (const [key, { source }] of Object.entries(list)) {
      const c = source[0]!.image as unknown as HTMLCanvasElement;
      if (key.startsWith('soft:')) all[key] = of(c);
      // нижний угол листа — маячок: он горит, если лист дошёл до видеокарты
      if (key.startsWith('toy-page') && point(gl, source[0]!.glTexture!.webGLTexture!)[3]! < 250)
        missing.push(key);
    }
    return { all, missing };
  }, scope);

/** Картинки, которые не такие, как были */
export const changed = (was: Prints, now: Prints): string[] =>
  Object.keys(was.all)
    .filter((key) => was.all[key] !== now.all[key])
    .map((key) => `${key}: ${was.all[key]} → ${now.all[key]}`);
/** Картинки, на которых ничего нет */
export const blank = (p: Prints): string[] => Object.keys(p.all).filter((key) => /пусто/.test(p.all[key]!));
