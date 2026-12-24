import {
  AO_FRAG,
  AO_RESOLVE_FRAG,
  AO_VERT,
  BAKE_DEPTH_VERT,
  BAKE_FRAG,
  BAKE_VERT,
  COPY_FRAG,
  EMPTY_FRAG,
  GROUND_FRAG,
  GROUND_VERT,
  LIVE_DEPTH_VERT,
  LIVE_FRAG,
  LIVE_GROUND_FRAG,
  LIVE_GROUND_VERT,
  LIVE_VERT,
  MAX_BONES,
  MAX_ITEMS,
  RESOLVE_FRAG,
  RESOLVE_SHADOW_FRAG,
  SCREEN_VERT,
} from './glsl';
import { BOUNCE, KEY_COLOR, KEY_DIR, WINDOW_DIR, irradianceSH, lightSample } from './lighting';
import { STRIDE, type MeshBuilder, type MeshData } from './mesh';
import { cross, dot, norm, type V3 } from './vec';

/** Ортокамера: куда на экране смотрят «вправо», «вверх» и «на зрителя» */
export interface Camera {
  right: V3;
  up: V3;
  fwd: V3;
}
const tilted = (elevation: number): Camera => {
  const s = Math.sin(elevation);
  const c = Math.cos(elevation);
  return { right: [1, 0, 0], up: [0, -s, c], fwd: [0, c, s] };
};
/**
 * Три четверти: клетка поля сжимается по вертикали до 0.866. Высота предметов — 0.68: это взгляд
 * под 52°, чуть растянутый по вертикали, — игрушки стоят прямее и показывают лица, а не макушки.
 */
export const FIELD_CAMERA: Camera = { right: [1, 0, 0], up: [0, -0.866, 0.677], fwd: [0, 0.6158, 0.7879] };
/** Доли клетки на экране: глубина поля и высота предметов */
export const GROUND_Y = 0.866;
export const HEIGHT_Y = 0.677;
/** Строго сверху — для табличек, досок и букв интерфейса */
export const TOP_CAMERA: Camera = { right: [1, 0, 0], up: [0, -1, 0], fwd: [0, 0, 1] };
/** Чуть спереди — для деревянных букв: видна толщина брусков */
export const WORD_CAMERA = tilted(1.02);
/** Почти спереди — для портретов и значков */
export const FRONT_CAMERA = tilted(0.42);
/** Сбоку, едва сверху: колёса остаются круглыми и могут крутиться */
export const SIDE_CAMERA = tilted(0.17);

export interface BakeItem {
  key: string;
  mesh: MeshBuilder | MeshData;
  /** пикселей текстуры на единицу (клетку) */
  ppu: number;
  camera?: Camera;
  /** запекать ли тень на земле: получится второй тайл с ключом `key:shadow` */
  shadow?: boolean;
  /** непрозрачность тени */
  shadowAlpha?: number;
  exposure?: number;
}

/** Готовый кусочек атласа: прямоугольник и положение начала координат предмета в нём */
export interface Tile {
  page: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
  ox: number;
  oy: number;
  ppu: number;
}

export interface BakeOptions {
  samples?: number;
  /** сколько миллисекунд можно потратить на весь список; проходов станет меньше, но не меньше minSamples */
  budgetMs?: number;
  minSamples?: number;
  onProgress?: (done: number) => void;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
interface Job {
  item: BakeItem;
  data: MeshData;
  camera: Camera;
  body: Box;
  shade: Box | null;
  center: V3;
  radius: number;
}
interface Placed {
  x: number;
  y: number;
  w: number;
  h: number;
}

const SHADOW_RES = 0.5;
export const SHADOW_TINT: [number, number, number] = [0.035, 0.05, 0.03];

const isData = (m: MeshBuilder | MeshData): m is MeshData => 'vertices' in m;

type Uniforms = Record<string, WebGLUniformLocation | null>;
interface Program {
  id: WebGLProgram;
  u: Uniforms;
}
interface Target {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  depth: WebGLRenderbuffer | null;
  w: number;
  h: number;
}

/** Базис источника света: два направления поперёк луча и сам луч */
const lightBasis = (z: V3): [V3, V3, V3] => {
  const x = norm(cross(Math.abs(z[2]) > 0.95 ? [0, 1, 0] : [0, 0, 1], z));
  return [x, cross(z, x), z];
};

/** Полочная упаковка прямоугольников в лист заданного размера */
class Shelf {
  private x = 0;
  private y = 0;
  private row = 0;
  usedW = 0;
  usedH = 0;
  constructor(
    private readonly w: number,
    private readonly h: number,
  ) {}
  put(w: number, h: number): Placed | null {
    if (w > this.w || h > this.h) return null;
    if (this.x + w > this.w) {
      this.x = 0;
      this.y += this.row;
      this.row = 0;
    }
    if (this.y + h > this.h) return null;
    const at = { x: this.x, y: this.y, w, h };
    this.x += w;
    this.row = Math.max(this.row, h);
    this.usedW = Math.max(this.usedW, this.x);
    this.usedH = Math.max(this.usedH, this.y + h);
    return at;
  }
}

export class ToyEngine {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  private readonly programs = new Map<string, Program>();
  private readonly targets = new Map<string, Target>();
  private readonly models: LiveModel[] = [];
  private aoTex: WebGLTexture | null = null;
  private aoUsed = 0;
  private readonly sh = new Float32Array(irradianceSH());

  static create(): ToyEngine | null {
    try {
      return new ToyEngine();
    } catch {
      return null;
    }
  }

  private constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = 16;
    const gl = this.canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
      depth: true,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 недоступен');
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) {
      throw new Error('Нет текстур с плавающей точкой');
    }
    this.gl = gl;
  }

  get lost(): boolean {
    return this.gl.isContextLost();
  }

  // ─────────────────────────── запекание ───────────────────────────

  /** Запечь предметы в листы-канвы. Свет считается накоплением проходов: мягкие тени и сглаживание — честные. */
  async bake(items: readonly BakeItem[], opt: BakeOptions = {}): Promise<Map<string, Tile>> {
    const { samples = 48, budgetMs = Infinity, minSamples = 12, onProgress } = opt;
    const out = new Map<string, Tile>();
    const jobs = items.map(prepare).sort((a, b) => b.body.y1 - b.body.y0 - (a.body.y1 - a.body.y0));
    const biggest = jobs.reduce((m, j) => Math.max(m, width(j.body), height(j.body)), 0);
    const limit = Math.min(this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number, 4096);
    const side = Math.min(limit, Math.max(1024, Math.ceil(biggest / 256) * 256));

    const batches: {
      jobs: Job[];
      body: Placed[];
      shade: (Placed | null)[];
      W: number;
      H: number;
      sW: number;
      sH: number;
    }[] = [];
    let rest = jobs;
    while (rest.length) {
      const camera = rest[0]!.camera;
      const bodyShelf = new Shelf(side, side);
      const shadeShelf = new Shelf(side, side);
      const batch = {
        jobs: [] as Job[],
        body: [] as Placed[],
        shade: [] as (Placed | null)[],
        W: 0,
        H: 0,
        sW: 0,
        sH: 0,
      };
      const skipped: Job[] = [];
      for (const j of rest) {
        if (j.camera !== camera || batch.jobs.length >= MAX_ITEMS) {
          skipped.push(j);
          continue;
        }
        const b = bodyShelf.put(width(j.body), height(j.body));
        if (!b) {
          skipped.push(j);
          continue;
        }
        const s = j.shade ? shadeShelf.put(width(j.shade), height(j.shade)) : null;
        if (j.shade && !s) {
          skipped.push(j);
          continue;
        }
        batch.jobs.push(j);
        batch.body.push(b);
        batch.shade.push(s);
      }
      if (!batch.jobs.length) throw new Error(`Предмет ${rest[0]!.item.key} больше листа ${side}`);
      batch.W = bodyShelf.usedW;
      batch.H = bodyShelf.usedH;
      batch.sW = shadeShelf.usedW;
      batch.sH = shadeShelf.usedH;
      batches.push(batch);
      rest = skipped;
    }

    const work = batches.map((b) => b.W * b.H + b.sW * b.sH * 0.5 + 2e5);
    const total = work.reduce((a, b) => a + b, 0);
    const began = performance.now();
    let doneWork = 0;
    for (let i = 0; i < batches.length; i++) {
      const b = batches[i]!;
      const share = (budgetMs * (doneWork + work[i]!)) / total;
      this.bakeBatch(b, samples, minSamples, () => performance.now() - began > share, out);
      doneWork += work[i]!;
      onProgress?.(doneWork / total);
      await new Promise((r) => setTimeout(r));
      if (this.lost) throw new Error('Контекст WebGL потерян');
    }
    return out;
  }

  private bakeBatch(
    b: {
      jobs: Job[];
      body: Placed[];
      shade: (Placed | null)[];
      W: number;
      H: number;
      sW: number;
      sH: number;
    },
    samples: number,
    minSamples: number,
    late: () => boolean,
    out: Map<string, Tile>,
  ): void {
    const { gl } = this;
    const n = b.jobs.length;
    const camera = b.jobs[0]!.camera;
    const mesh = this.upload(b.jobs.map((j) => j.data));
    const grid = Math.ceil(Math.sqrt(n));
    const mapSize = n > 9 ? 2048 : n > 1 ? 1536 : 1024;

    const keyMap = this.depthTarget('key', mapSize);
    const domeMap = this.depthTarget('dome', Math.max(768, mapSize / 2));
    const tmp = this.target('tmp', b.W, b.H, true);
    const sum = this.target('sum', b.W, b.H, false);
    const hasShade = b.shade.some(Boolean);
    const sumShade = hasShade ? this.target('shade', b.sW, b.sH, false) : null;

    const item = new Float32Array(MAX_ITEMS * 4);
    const rect = new Float32Array(MAX_ITEMS * 4);
    const sItem = new Float32Array(MAX_ITEMS * 4);
    const sRect = new Float32Array(MAX_ITEMS * 4);
    const bound = new Float32Array(MAX_ITEMS * 4);
    b.jobs.forEach((j, i) => {
      const p = b.body[i]!;
      const { ppu } = j.item;
      item.set([p.x - j.body.x0, p.y - j.body.y0, ppu, 0], i * 4);
      rect.set([p.x, p.y, p.x + p.w, p.y + p.h], i * 4);
      bound.set([...j.center, j.radius], i * 4);
      const s = b.shade[i];
      if (s && j.shade) {
        sItem.set([s.x - j.shade.x0, s.y - j.shade.y0, ppu * SHADOW_RES, j.data.max[2]!], i * 4);
        sRect.set([s.x, s.y, s.x + s.w, s.y + s.h], i * 4);
      } else {
        // предмет без тени: прямоугольник нулевой площади
        sItem.set([0, 0, 1, 0], i * 4);
      }
    });

    const wipe = (t: Target): void => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.viewport(0, 0, t.w, t.h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    };
    wipe(sum);
    if (sumShade) wipe(sumShade);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);

    const depthPass = (t: Target, basis: [V3, V3, V3]): void => {
      const p = this.program('bakeDepth', BAKE_DEPTH_VERT, EMPTY_FRAG);
      gl.useProgram(p.id);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.viewport(0, 0, t.w, t.h);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniform4fv(p.u['uBound[0]']!, bound);
      gl.uniform1i(p.u.uGrid!, grid);
      gl.uniform3fv(p.u.uLx!, basis[0]);
      gl.uniform3fv(p.u.uLy!, basis[1]);
      gl.uniform3fv(p.u.uLz!, basis[2]);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.5, 3);
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    };

    let taken = 0;
    for (let i = 0; i < samples; i++) {
      if (i >= minSamples && i % 4 === 0) {
        this.sync();
        if (late()) break;
      }
      const s = lightSample(i);
      const kb = lightBasis(s.keyDir);
      const db = lightBasis(s.domeDir);
      depthPass(keyMap, kb);
      depthPass(domeMap, db);

      const setLight = (p: Program): void => {
        this.bindTex(0, keyMap.tex, p.u.uKeyMap);
        this.bindTex(1, domeMap.tex, p.u.uDomeMap);
        gl.uniform4fv(p.u['uBound[0]']!, bound);
        gl.uniform1i(p.u.uGrid!, grid);
        gl.uniform3fv(p.u.uKx!, kb[0]);
        gl.uniform3fv(p.u.uKy!, kb[1]);
        gl.uniform3fv(p.u.uKz!, kb[2]);
        gl.uniform3fv(p.u.uDx!, db[0]);
        gl.uniform3fv(p.u.uDy!, db[1]);
        gl.uniform3fv(p.u.uDz!, db[2]);
        gl.uniform3fv(p.u.uDomeColor!, s.domeColor);
        gl.uniform3fv(p.u.uKeyColor!, KEY_COLOR);
      };

      const p = this.program('bake', BAKE_VERT, BAKE_FRAG);
      gl.useProgram(p.id);
      gl.bindFramebuffer(gl.FRAMEBUFFER, tmp.fbo);
      gl.viewport(0, 0, b.W, b.H);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      setLight(p);
      this.setCamera(p, camera, b.W, b.H, s.jitter);
      this.setMaterials(p, camera);
      gl.uniform4fv(p.u['uItem[0]']!, item);
      gl.uniform4fv(p.u['uRect[0]']!, rect);
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);

      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      const c = this.program('copy', SCREEN_VERT, COPY_FRAG);
      gl.useProgram(c.id);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sum.fbo);
      gl.viewport(0, 0, b.W, b.H);
      this.bindTex(0, tmp.tex, c.u.uTex);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (sumShade) {
        const g = this.program('ground', GROUND_VERT, GROUND_FRAG);
        gl.useProgram(g.id);
        gl.bindFramebuffer(gl.FRAMEBUFFER, sumShade.fbo);
        gl.viewport(0, 0, b.sW, b.sH);
        setLight(g);
        this.setCamera(g, camera, b.sW, b.sH, s.jitter);
        gl.uniform4fv(g.u['uItem[0]']!, sItem);
        gl.uniform4fv(g.u['uRect[0]']!, sRect);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      }
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      taken++;
    }

    // проявка: из накопленного света — готовая картинка
    const page = this.develop(sum, b.W, b.H, (u) => {
      const r = this.program('resolve', SCREEN_VERT, RESOLVE_FRAG);
      gl.useProgram(r.id);
      gl.uniform1f(r.u.uExposure!, b.jobs[0]!.item.exposure ?? 1);
      gl.uniform1f(r.u.uSamples!, taken);
      u(r);
    });
    const shadePage =
      sumShade &&
      this.develop(sumShade, b.sW, b.sH, (u) => {
        const r = this.program('resolveShadow', GROUND_VERT, RESOLVE_SHADOW_FRAG);
        gl.useProgram(r.id);
        this.setCamera(r, camera, b.sW, b.sH, [0, 0]);
        gl.uniform4fv(r.u['uItem[0]']!, sItem);
        gl.uniform4fv(r.u['uRect[0]']!, sRect);
        gl.uniform4f(r.u.uShadowTint!, ...SHADOW_TINT, b.jobs[0]!.item.shadowAlpha ?? 1);
        u(r, n);
      });
    b.jobs.forEach((j, i) => {
      const p = b.body[i]!;
      out.set(j.item.key, { page, ...p, ox: -j.body.x0, oy: -j.body.y0, ppu: j.item.ppu });
      const s = b.shade[i];
      if (s && j.shade && shadePage) {
        out.set(`${j.item.key}:shadow`, {
          page: shadePage,
          ...s,
          ox: -j.shade.x0,
          oy: -j.shade.y0,
          ppu: j.item.ppu * SHADOW_RES,
        });
      }
    });
    this.release(mesh);
  }

  private develop(
    t: Target,
    w: number,
    h: number,
    /** `quads` — рисовать не весь лист, а прямоугольники предметов */
    draw: (use: (p: Program, quads?: number) => void) => void,
  ): HTMLCanvasElement {
    const { gl } = this;
    this.ensureCanvas(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // лист лежит в левом нижнем углу канвы: строки совпадают с буфером накопления
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindVertexArray(null);
    draw((p, quads) => {
      this.bindTex(0, t.tex, p.u.uTex);
      if (quads) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, quads);
      else gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    const page = document.createElement('canvas');
    page.width = w;
    page.height = h;
    page.getContext('2d')!.drawImage(this.canvas, 0, this.canvas.height - h, w, h, 0, 0, w, h);
    return page;
  }

  /** Освободить большие буферы запекания: до следующего раза они не нужны */
  freeBuffers(): void {
    const { gl } = this;
    for (const [name, t] of this.targets) {
      if (name === 'live') continue;
      gl.deleteFramebuffer(t.fbo);
      gl.deleteTexture(t.tex);
      if (t.depth) gl.deleteRenderbuffer(t.depth);
      this.targets.delete(name);
    }
  }

  // ─────────────────────────── живой рендер ───────────────────────────

  /** Модель с подвижными частями; затенение в щелях считается один раз в исходной позе */
  createModel(mesh: MeshBuilder, aoRays = 96): LiveModel {
    const { gl } = this;
    const data = mesh.build();
    const buf = this.upload([data], false);
    const center: V3 = [0, 1, 2].map((k) => (data.min[k]! + data.max[k]!) / 2) as V3;
    const radius = Math.hypot(...[0, 1, 2].map((k) => (data.max[k]! - data.min[k]!) / 2));
    const model: LiveModel = { ...buf, center, radius, aoBase: this.aoUsed, vertexCount: data.vertexCount };
    this.aoUsed += data.vertexCount;
    this.models.push(model);
    this.bakeVertexAo(model, aoRays);
    gl.bindVertexArray(null);
    return model;
  }

  private static readonly AO_W = 512;
  private static readonly AO_H = 256;

  private bakeVertexAo(model: LiveModel, rays: number): void {
    const { gl } = this;
    const W = ToyEngine.AO_W;
    const H = ToyEngine.AO_H;
    if (this.aoUsed > W * H) throw new Error('Слишком много вершин в живых моделях');
    if (!this.aoTex) {
      this.aoTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.aoTex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    }
    const map = this.depthTarget('dome', 768);
    const sum = this.target('ao', W, H, false);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sum.fbo);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const identity = new Float32Array(MAX_BONES * 12);
    for (let i = 0; i < MAX_BONES; i++) identity.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], i * 12);

    for (let i = 0; i < rays; i++) {
      const [lx, ly, lz] = lightBasis(lightSample(i).domeDir);
      const d = this.program('liveDepth', LIVE_DEPTH_VERT, EMPTY_FRAG);
      gl.useProgram(d.id);
      gl.bindFramebuffer(gl.FRAMEBUFFER, map.fbo);
      gl.viewport(0, 0, map.w, map.h);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniform4fv(d.u['uBones[0]']!, identity);
      gl.uniform4f(d.u.uFrame!, ...model.center, model.radius);
      gl.uniform3fv(d.u.uLx!, lx);
      gl.uniform3fv(d.u.uLy!, ly);
      gl.uniform3fv(d.u.uLz!, lz);
      gl.bindVertexArray(model.vao);
      gl.drawElements(gl.TRIANGLES, model.count, gl.UNSIGNED_INT, 0);

      const a = this.program('ao', AO_VERT, AO_FRAG);
      gl.useProgram(a.id);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sum.fbo);
      gl.viewport(0, 0, W, H);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.bindTex(0, map.tex, a.u.uKeyMap);
      gl.uniform4f(a.u.uFrame!, ...model.center, model.radius);
      gl.uniform3fv(a.u.uLx!, lx);
      gl.uniform3fv(a.u.uLy!, ly);
      gl.uniform3fv(a.u.uLz!, lz);
      gl.uniform1i(a.u.uAoWidth!, W);
      gl.uniform1i(a.u.uAoBase!, model.aoBase);
      gl.uniform2f(a.u.uAoSize!, W, H);
      gl.drawArrays(gl.POINTS, 0, model.vertexCount);
    }
    gl.disable(gl.BLEND);
    // сложить в постоянную текстуру — только строки этой модели
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.aoTex, 0);
    gl.viewport(0, 0, W, H);
    const r = this.program('aoResolve', SCREEN_VERT, AO_RESOLVE_FRAG);
    gl.useProgram(r.id);
    this.bindTex(0, sum.tex, r.u.uTex);
    gl.bindVertexArray(null);
    // чужие вершины не трогаем: в накоплении у них ноль лучей
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MIN);
    if (model.aoBase === 0) {
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.clearColor(0, 0, 0, 0);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    gl.deleteFramebuffer(fbo);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Размер канвы для живых предметов (пиксели); содержимое потом забирает Phaser */
  ensureCanvas(w: number, h: number): void {
    if (this.canvas.width < w) this.canvas.width = w;
    if (this.canvas.height < h) this.canvas.height = h;
  }
  setCanvasSize(w: number, h: number): void {
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  /** Нарисовать живые предметы: сначала их карты теней, потом тела и тени на земле — каждый в своём тайле */
  renderLive(entries: readonly LiveEntry[]): void {
    const { gl } = this;
    const [lx, ly, lz] = lightBasis(KEY_DIR);
    const cells = Math.max(2, Math.ceil(Math.sqrt(entries.length)));
    const map = this.depthTarget('live', 1024);
    const cell = Math.floor(map.w / cells);

    gl.bindFramebuffer(gl.FRAMEBUFFER, map.fbo);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const d = this.program('liveDepth', LIVE_DEPTH_VERT, EMPTY_FRAG);
    gl.useProgram(d.id);
    gl.uniform3fv(d.u.uLx!, lx);
    gl.uniform3fv(d.u.uLy!, ly);
    gl.uniform3fv(d.u.uLz!, lz);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 3);
    entries.forEach((e, i) => {
      gl.viewport((i % cells) * cell, Math.floor(i / cells) * cell, cell, cell);
      gl.uniform4fv(d.u['uBones[0]']!, e.bones);
      gl.uniform4f(d.u.uFrame!, ...e.center, e.radius);
      gl.bindVertexArray(e.model.vao);
      gl.drawElements(gl.TRIANGLES, e.model.count, gl.UNSIGNED_INT, 0);
    });
    gl.disable(gl.POLYGON_OFFSET_FILL);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const W = this.canvas.width;
    const H = this.canvas.height;
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);

    const common = (p: Program, e: LiveEntry, i: number): void => {
      this.bindTex(0, map.tex, p.u.uKeyMap);
      gl.uniform3fv(p.u.uLx!, lx);
      gl.uniform3fv(p.u.uLy!, ly);
      gl.uniform3fv(p.u.uLz!, lz);
      gl.uniform4f(p.u.uFrame!, ...e.center, e.radius);
      gl.uniform4f(
        p.u.uMapTile!,
        ((i % cells) * cell) / map.w,
        (Math.floor(i / cells) * cell) / map.h,
        cell / map.w,
        cell / map.h,
      );
      gl.uniform1f(p.u.uFade!, e.fade ?? 1);
    };

    const p = this.program('live', LIVE_VERT, LIVE_FRAG);
    gl.useProgram(p.id);
    gl.uniform3fv(p.u['uSH[0]']!, this.sh);
    gl.uniform1f(p.u.uExposure!, 1);
    gl.uniform3fv(p.u.uKeyColor!, KEY_COLOR);
    gl.uniform1i(p.u.uAoWidth!, ToyEngine.AO_W);
    this.bindTex(1, this.aoTex!, p.u.uAoMap);
    entries.forEach((e, i) => {
      const t = e.tile;
      gl.scissor(t.x, H - t.y - t.h, t.w, t.h);
      common(p, e, i);
      this.setCamera(p, e.camera ?? FIELD_CAMERA, W, H, [0, 0]);
      this.setMaterials(p, e.camera ?? FIELD_CAMERA);
      gl.uniform4fv(p.u['uBones[0]']!, e.bones);
      gl.uniform4f(p.u.uTile!, t.x + t.ox, t.y + t.oy, t.ppu, 0);
      gl.uniform1i(p.u.uAoBase!, e.model.aoBase);
      gl.bindVertexArray(e.model.vao);
      gl.drawElements(gl.TRIANGLES, e.model.count, gl.UNSIGNED_INT, 0);
    });

    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
    const g = this.program('liveGround', LIVE_GROUND_VERT, LIVE_GROUND_FRAG);
    gl.useProgram(g.id);
    entries.forEach((e, i) => {
      const t = e.shadowTile;
      if (!t) return;
      gl.scissor(t.x, H - t.y - t.h, t.w, t.h);
      common(g, e, i);
      this.setCamera(g, e.camera ?? FIELD_CAMERA, W, H, [0, 0]);
      gl.uniform4f(g.u.uTile!, t.x + t.ox, t.y + t.oy, t.ppu, 0);
      gl.uniform4f(g.u.uTileRect!, t.x, t.y, t.x + t.w, t.y + t.h);
      gl.uniform4f(g.u.uShadowTint!, ...SHADOW_TINT, 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    });
    gl.disable(gl.SCISSOR_TEST);
  }

  destroy(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.canvas.width = this.canvas.height = 1;
  }

  // ─────────────────────────── мелочи WebGL ───────────────────────────

  private setCamera(p: Program, c: Camera, w: number, h: number, jitter: [number, number]): void {
    const { gl } = this;
    gl.uniform2f(p.u.uSize!, w, h);
    gl.uniform2f(p.u.uJitter!, ...jitter);
    gl.uniform3fv(p.u.uRight!, c.right);
    gl.uniform3fv(p.u.uUp!, c.up);
    gl.uniform3fv(p.u.uFwd!, c.fwd);
  }

  private setMaterials(p: Program, c: Camera): void {
    const { gl } = this;
    gl.uniform3fv(p.u.uKeyAxis!, KEY_DIR);
    gl.uniform3fv(p.u.uWindow!, WINDOW_DIR);
    gl.uniform3fv(p.u.uBounce!, BOUNCE);
    gl.uniform3fv(p.u.uView!, c.fwd);
  }

  private bindTex(unit: number, tex: WebGLTexture, at: WebGLUniformLocation | null | undefined): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (at) gl.uniform1i(at, unit);
  }

  /** Дождаться видеокарты: иначе время проходов не измерить */
  private sync(): void {
    const px = new Uint8Array(4);
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  }

  private program(name: string, vert: string, frag: string): Program {
    const known = this.programs.get(name);
    if (known) return known;
    const { gl } = this;
    const compile = (type: number, src: string): WebGLShader => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const id = gl.createProgram();
    const v = compile(gl.VERTEX_SHADER, vert);
    const f = compile(gl.FRAGMENT_SHADER, frag);
    gl.attachShader(id, v);
    gl.attachShader(id, f);
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) {
      const log = [gl.getShaderInfoLog(v), gl.getShaderInfoLog(f), gl.getProgramInfoLog(id)].join('\n');
      throw new Error(`Шейдер ${name}: ${log}`);
    }
    const u: Uniforms = {};
    const count = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(id, i)!;
      u[info.name] = gl.getUniformLocation(id, info.name);
    }
    // обращения к выкинутым компилятором юниформам — не ошибка
    const safe = new Proxy(u, { get: (t, k: string) => t[k] ?? null });
    const p = { id, u: safe };
    this.programs.set(name, p);
    return p;
  }

  private target(name: string, w: number, h: number, depth: boolean): Target {
    const old = this.targets.get(name);
    if (old && old.w === w && old.h === h) return old;
    const { gl } = this;
    if (old) {
      gl.deleteFramebuffer(old.fbo);
      gl.deleteTexture(old.tex);
      if (old.depth) gl.deleteRenderbuffer(old.depth);
    }
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let rb: WebGLRenderbuffer | null = null;
    if (depth) {
      rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    }
    const t = { fbo, tex, depth: rb, w, h };
    this.targets.set(name, t);
    return t;
  }

  private depthTarget(name: string, size: number): Target {
    const old = this.targets.get(name);
    if (old && old.w === size) return old;
    const { gl } = this;
    if (old) {
      gl.deleteFramebuffer(old.fbo);
      gl.deleteTexture(old.tex);
    }
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const t = { fbo, tex, depth: null, w: size, h: size };
    this.targets.set(name, t);
    return t;
  }

  /** Склеить сетки в один буфер; номер предмета пишется вместо номера части */
  private upload(list: readonly MeshData[], tagItems = true): GpuMesh {
    const { gl } = this;
    const verts = list.reduce((a, m) => a + m.vertexCount, 0);
    const count = list.reduce((a, m) => a + m.indices.length, 0);
    const all = new Uint8Array(verts * STRIDE);
    const idx = new Uint32Array(count);
    let v = 0;
    let k = 0;
    list.forEach((m, item) => {
      all.set(new Uint8Array(m.vertices), v * STRIDE);
      if (tagItems) for (let i = 0; i < m.vertexCount; i++) all[(v + i) * STRIDE + 40] = item;
      for (let i = 0; i < m.indices.length; i++) idx[k++] = m.indices[i]! + v;
      v += m.vertexCount;
    });
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW);
    const ibo = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    const attr = (at: number, size: number, type: number, normalized: boolean, offset: number): void => {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, type, normalized, STRIDE, offset);
    };
    attr(0, 3, gl.FLOAT, false, 0);
    attr(1, 3, gl.FLOAT, false, 12);
    attr(2, 3, gl.SHORT, true, 24);
    attr(3, 4, gl.UNSIGNED_BYTE, true, 32);
    attr(4, 4, gl.UNSIGNED_BYTE, true, 36);
    attr(5, 1, gl.UNSIGNED_BYTE, false, 40);
    gl.bindVertexArray(null);
    return { vao, vbo, ibo, count };
  }

  private release(m: GpuMesh): void {
    const { gl } = this;
    gl.deleteVertexArray(m.vao);
    gl.deleteBuffer(m.vbo);
    gl.deleteBuffer(m.ibo);
  }
}

interface GpuMesh {
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  count: number;
}

export interface LiveModel extends GpuMesh {
  vertexCount: number;
  center: V3;
  radius: number;
  aoBase: number;
}

export interface LiveTile {
  x: number;
  y: number;
  w: number;
  h: number;
  /** начало координат предмета внутри тайла */
  ox: number;
  oy: number;
  ppu: number;
}

export interface LiveEntry {
  model: LiveModel;
  /** матрицы 3×4 построчно, MAX_BONES штук */
  bones: Float32Array;
  /** сфера вокруг предмета в текущей позе — границы карты теней */
  center: V3;
  radius: number;
  tile: LiveTile;
  shadowTile?: LiveTile;
  camera?: Camera;
  fade?: number;
}

const width = (b: Box): number => b.x1 - b.x0;
const height = (b: Box): number => b.y1 - b.y0;

/** Границы предмета и его тени в пикселях относительно начала координат */
function prepare(item: BakeItem): Job {
  const data = isData(item.mesh) ? item.mesh : item.mesh.build();
  const camera = item.camera ?? FIELD_CAMERA;
  const { ppu } = item;
  const f32 = new Float32Array(data.vertices);
  const body = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const shade = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const grow = (b: Box, x: number, y: number, m: number): void => {
    b.x0 = Math.min(b.x0, x - m);
    b.x1 = Math.max(b.x1, x + m);
    b.y0 = Math.min(b.y0, y - m);
    b.y1 = Math.max(b.y1, y + m);
  };
  const step = STRIDE / 4;
  for (let i = 0; i < data.vertexCount; i++) {
    const p: V3 = [f32[i * step]!, f32[i * step + 1]!, f32[i * step + 2]!];
    grow(body, dot(p, camera.right) * ppu, -dot(p, camera.up) * ppu, 0);
    if (item.shadow !== false) {
      const t = Math.max(0, p[2]) / KEY_DIR[2];
      const g: V3 = [p[0] - KEY_DIR[0] * t, p[1] - KEY_DIR[1] * t, 0];
      const m = 0.26 + Math.max(0, p[2]) * 0.34;
      grow(shade, dot(g, camera.right), -dot(g, camera.up), m);
      grow(shade, dot(p, camera.right), p[1] * -camera.up[1], 0.26 + Math.max(0, p[2]) * 0.3);
    }
  }
  const round = (b: Box, pad: number): Box => ({
    x0: Math.floor(b.x0) - pad,
    y0: Math.floor(b.y0) - pad,
    x1: Math.ceil(b.x1) + pad,
    y1: Math.ceil(b.y1) + pad,
  });
  const k = ppu * SHADOW_RES;
  const center: V3 = [0, 1, 2].map((a) => (data.min[a]! + data.max[a]!) / 2) as V3;
  const radius = Math.max(
    0.05,
    Math.hypot(...[0, 1, 2].map((a) => (data.max[a]! - data.min[a]!) / 2)) * 1.02,
  );
  return {
    item,
    data,
    camera,
    body: round(body, 2),
    shade:
      item.shadow === false
        ? null
        : round({ x0: shade.x0 * k, y0: shade.y0 * k, x1: shade.x1 * k, y1: shade.y1 * k }, 1),
    center,
    radius,
  };
}
