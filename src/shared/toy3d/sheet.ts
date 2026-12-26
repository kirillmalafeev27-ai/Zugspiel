/**
 * Листы с готовыми картинками — 2D-канвы в обычной памяти. Видеокарта может промолчать (см. awake.ts),
 * и лист выйдет пустым, недодержанным или прошлым, а игра об этом не узнает. Поэтому в нижнем углу
 * каждого листа стоит маячок из двух точек. Первая копит отметки — от чистого буфера и от каждого
 * прохода света — и загорается, только если дошли все. Вторая — печать: лист проявлен именно сейчас.
 */

/** Столько строк внизу листа занято маячком: он сам и просвет, чтобы не подсвечивать соседей */
export const BEACON_ROWS = 2;
/** Приватные вкладки Safari подмешивают в чтение шум в ±3 из 255 */
const LIT = 250;
const NOISE = 6;

/** Канва в обычной памяти: читать её дёшево, а рисовать на ней можно и в фоне */
export function paper(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  ink(c);
  return c;
}

/** Чем рисовать на такой канве. Где она живёт, решает первый же вызов — поэтому он всегда этот. */
export const ink = (c: HTMLCanvasElement): CanvasRenderingContext2D =>
  c.getContext('2d', { willReadFrequently: true })!;

/** Отдать память сразу: сборщик мусора в Safari приходит за канвами поздно */
export function shred(c: HTMLCanvasElement | null | undefined): void {
  if (c) c.width = c.height = 0;
}

type Rgba = readonly [number, number, number, number];
let probe: CanvasRenderingContext2D | null = null;

/** Точка канвы. Читается через канву в одну точку: приватный Safari перед чтением портит всю канву. */
function peek(c: HTMLCanvasElement, x: number, y: number): Rgba {
  if (x >= c.width || y < 0 || y >= c.height) return [0, 0, 0, 0];
  probe ??= ink(paper(1, 1));
  probe.clearRect(0, 0, 1, 1);
  probe.drawImage(c, x, y, 1, 1, 0, 0, 1, 1);
  const { data } = probe.getImageData(0, 0, 1, 1);
  return [data[0]!, data[1]!, data[2]!, data[3]!];
}

let honest: boolean | null = null;

/** Бывают браузеры, которые из приватности врут о точках канвы: проверять в них нечем, верим на слово */
function sees(): boolean {
  if (honest === null) {
    const c = paper(3, 1);
    // чёрная точка, белая и пустая
    ink(c).putImageData(new ImageData(new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1), 0, 0);
    const [black, white, none] = [peek(c, 0, 0), peek(c, 1, 0), peek(c, 2, 0)];
    honest = black[0] <= NOISE && black[3] >= LIT && white[0] >= LIT && white[3] >= LIT && none[3] <= NOISE;
  }
  return honest;
}

/** Все ли проходы света дошли до листа и не опустел ли он с тех пор */
export const isLit = (sheet: HTMLCanvasElement): boolean =>
  !sees() || peek(sheet, 0, sheet.height - 1)[3] >= LIT;
/** Целы ли листы, на которых лежат картинки */
export const areIntact = (tiles: Iterable<{ page: HTMLCanvasElement } | undefined>): boolean =>
  [...new Set([...tiles].flatMap((t) => (t ? [t.page] : [])))].every(isLit);

/** Цвет второй точки маячка, 0..255 */
export type Stamp = readonly [number, number, number];
/** Печати подряд непохожи: шестнадцать ступеней на канал */
export const stampOf = (n: number): Stamp => [(n & 15) * 17, ((n >> 4) & 15) * 17, ((n >> 8) & 15) * 17];

/** Эта ли печать стоит на листе */
export function isStamped(sheet: HTMLCanvasElement, stamp: Stamp): boolean {
  if (!sees()) return true;
  const c = peek(sheet, 1, sheet.height - 1);
  return c[3] >= LIT && stamp.every((v, i) => Math.abs(c[i]! - v) <= NOISE);
}

/** Отмечена ли точка таблицы как посчитанная: она проявилась, а зелёный в ней погашен */
export function isMarked(sheet: HTMLCanvasElement, x: number, y: number): boolean {
  if (!sees()) return true;
  const c = peek(sheet, x, y);
  return c[3] >= LIT && c[1] <= NOISE;
}
